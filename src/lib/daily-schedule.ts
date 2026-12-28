import type { SeedObject } from "../types"
import { calculateDistance } from "./scoring"
import { ZONES, type Zone } from "./zones"

// Daily selection v2: planning which objects appear on which day.
// Pipeline-only: scripts/build-daily-schedule.ts runs this to extend
// public/data/daily-v2.json, which the game reads at runtime. Days already in
// that file are history and never re-planned.

export interface PoolObject extends SeedObject {
  scaleKm: number
  zone: Zone
  /** Normalised modern country, e.g. "egypt" */
  country: string
}

export interface PlanRules {
  perDay: number
  /** An object can't reappear until this many days have passed */
  cooldownDays: number
  /** No two answers on the same day closer than this */
  minSpacingKm: number
  maxPerCountry: number
  /**
   * Zone share ∝ (objects in zone)^exponent. 1 = proportional to the pool;
   * 0 = every zone equal. In between gives small zones a fairer share
   * without repeating their few objects every few days.
   */
  zoneWeightExponent: number
}

export const DEFAULT_RULES: PlanRules = {
  perDay: 10,
  cooldownDays: 14,
  minSpacingKm: 250,
  maxPerCountry: 2,
  zoneWeightExponent: 0.5,
}

export interface ScheduledDay {
  date: string
  ids: number[]
}

/** Stable 32-bit hash, used to break ties without Math.random */
function hash(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/**
 * Plan `dates` (in order) after the already-published `history`. Pure and
 * deterministic: the same pool, history, dates and rules give the same plan.
 */
export function planDays(
  pool: readonly PoolObject[],
  history: readonly ScheduledDay[],
  dates: readonly string[],
  rules: PlanRules = DEFAULT_RULES
): ScheduledDay[] {
  if (pool.length < rules.perDay) throw new Error(`Pool has ${pool.length} objects; need ${rules.perDay}`)

  // Day index of each object's most recent appearance
  const lastUsed = new Map<number, number>()
  history.forEach((day, i) => day.ids.forEach((id) => lastUsed.set(id, i)))

  const zoneSizes = new Map<Zone, number>()
  for (const obj of pool) zoneSizes.set(obj.zone, (zoneSizes.get(obj.zone) ?? 0) + 1)
  const zones = ZONES.filter((z) => zoneSizes.has(z))
  const weights = zones.map((z) => Math.pow(zoneSizes.get(z)!, rules.zoneWeightExponent))
  const totalWeight = weights.reduce((a, b) => a + b, 0)
  const share = new Map(zones.map((z, i) => [z, weights[i] / totalWeight]))

  // Smooth weighted round robin across days: each zone earns credit at its
  // share and spends one per object. Capped so a zone that sat out (its
  // objects all cooling down) doesn't flood the next day.
  const credit = new Map(zones.map((z) => [z, 0]))
  const MAX_CREDIT = 2

  const plan: ScheduledDay[] = []
  dates.forEach((date, offset) => {
    const dayIndex = history.length + offset
    for (const z of zones) credit.set(z, Math.min(MAX_CREDIT, credit.get(z)! + share.get(z)! * rules.perDay))

    const chosen: PoolObject[] = []
    const isFree = (obj: PoolObject) => !chosen.includes(obj)
    const cooledDown = (obj: PoolObject) =>
      !lastUsed.has(obj.objectID) || dayIndex - lastUsed.get(obj.objectID)! > rules.cooldownDays
    const countryOk = (obj: PoolObject) =>
      chosen.filter((c) => c.country === obj.country).length < rules.maxPerCountry
    const spacedOut = (obj: PoolObject) =>
      chosen.every((c) => calculateDistance(c.lat, c.lng, obj.lat, obj.lng) >= rules.minSpacingKm)

    // Least recently used first (never used beats everything), then a stable
    // per-day shuffle
    const rank = (obj: PoolObject) => [lastUsed.get(obj.objectID) ?? -Infinity, hash(`${date}:${obj.objectID}`)]
    const pickFrom = (candidates: PoolObject[]) =>
      candidates.sort((a, b) => {
        const [ua, ha] = rank(a)
        const [ub, hb] = rank(b)
        return ua - ub || ha - hb
      })[0]

    // Strict rules first; if a day can't be filled, relax them one at a time
    const ruleSets = [
      [isFree, cooledDown, countryOk, spacedOut],
      [isFree, countryOk, spacedOut],
      [isFree, countryOk],
      [isFree],
    ]
    for (const ruleSet of ruleSets) {
      while (chosen.length < rules.perDay) {
        const ok = (obj: PoolObject) => ruleSet.every((rule) => rule(obj))
        // Zones in order of credit (ties by fixed zone order)
        const byCredit = [...zones].sort((a, b) => credit.get(b)! - credit.get(a)!)
        let picked: PoolObject | undefined
        for (const zone of byCredit) {
          picked = pickFrom(pool.filter((obj) => obj.zone === zone && ok(obj)))
          if (picked) break
        }
        if (!picked) break // nothing passes this rule set; relax
        chosen.push(picked)
        credit.set(picked.zone, credit.get(picked.zone)! - 1)
      }
    }

    for (const obj of chosen) lastUsed.set(obj.objectID, dayIndex)
    plan.push({ date, ids: orderForPlay(chosen).map((obj) => obj.objectID) })
  })
  return plan
}

/**
 * Round order: open with an easy object, then always jump to the remaining
 * answer farthest from the last one, so consecutive rounds rarely share a region.
 */
export function orderForPlay(objects: readonly PoolObject[]): PoolObject[] {
  const remaining = [...objects]
  const first = remaining.find((o) => o.difficulty === "easy") ?? remaining[0]
  const ordered = [first]
  remaining.splice(remaining.indexOf(first), 1)
  while (remaining.length > 0) {
    const last = ordered[ordered.length - 1]
    let farthest = 0
    for (let i = 1; i < remaining.length; i++) {
      const d = calculateDistance(last.lat, last.lng, remaining[i].lat, remaining[i].lng)
      const best = calculateDistance(last.lat, last.lng, remaining[farthest].lat, remaining[farthest].lng)
      if (d > best) farthest = i
    }
    ordered.push(remaining.splice(farthest, 1)[0])
  }
  return ordered
}
