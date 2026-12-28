import type { SeedObject } from "../types"

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hashDateString(dateString: string): number {
  return Array.from(dateString).reduce(
    (h, c) => (Math.imul(31, h) + c.charCodeAt(0)) | 0,
    0
  )
}

export function getDailyObjects(
  dateString: string,
  seedList: SeedObject[]
): SeedObject[] {
  const seed = hashDateString(dateString)
  const rand = mulberry32(seed)

  // Fisher-Yates shuffle on a copy
  const shuffled = [...seedList]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
  }

  return shuffled.slice(0, 10)
}

// ─── Selection v2: a published schedule ──────────────────────────────────────
//
// From SELECTION_V2_START, each day's objects come from public/data/daily-v2.json,
// written by scripts/build-daily-schedule.ts (see daily-schedule.ts for how days
// are planned). Days in that file are never changed once published, so the pool
// can grow without rewriting anyone's past games. Earlier dates keep v1 above,
// from the frozen seed-objects.json.

export type SelectionVersion = 1 | 2

/** First UTC game date that uses the schedule. */
export const SELECTION_V2_START = "2026-12-15"

export function selectionVersionFor(date: string): SelectionVersion {
  return date >= SELECTION_V2_START ? 2 : 1
}

/** public/data/daily-v2.json */
export interface DailySchedule {
  version: 2
  /** Every object any scheduled day uses, keyed by objectID */
  objects: Record<string, SeedObject>
  /** "YYYY-MM-DD" → objectIDs in play order */
  days: Record<string, number[]>
}

/**
 * The scheduled objects for `date`, or null if the schedule doesn't reach that
 * far (extend it with scripts/build-daily-schedule.ts).
 */
export function getScheduledObjects(date: string, schedule: DailySchedule): SeedObject[] | null {
  const ids = schedule.days[date]
  if (!ids) return null
  return ids.map((id) => {
    const obj = schedule.objects[id]
    if (!obj) throw new Error(`daily-v2.json: day ${date} uses unknown object ${id}`)
    return obj
  })
}

/** 10 random objects for practice, avoiding the ones in `exclude` (today's game). */
export function getPracticeObjects(pool: SeedObject[], exclude: SeedObject[], random: () => number = Math.random): SeedObject[] {
  const excluded = new Set(exclude.map((s) => s.objectID))
  const available = pool.filter((s) => !excluded.has(s.objectID))
  const source = available.length >= 10 ? available : pool
  return getDailyObjects(`practice-${Math.floor(random() * 2 ** 32)}`, source)
}
