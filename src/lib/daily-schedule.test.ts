import { describe, expect, it } from "vitest"
import poolJson from "../../scripts/pool-v2.json"
import { DEFAULT_RULES, orderForPlay, planDays, type PoolObject } from "./daily-schedule"
import { calculateDistance } from "./scoring"

const pool = poolJson as PoolObject[]
const byId = new Map(pool.map((o) => [o.objectID, o]))

function dates(start: string, n: number): string[] {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(`${start}T00:00:00Z`)
    d.setUTCDate(d.getUTCDate() + i)
    return d.toISOString().split("T")[0]
  })
}

describe("planDays on the real pool", () => {
  const plan = planDays(pool, [], dates("2027-01-01", 90))

  it("gives every day 10 different objects", () => {
    for (const day of plan) {
      expect(day.ids).toHaveLength(10)
      expect(new Set(day.ids).size).toBe(10)
    }
  })

  it("keeps answers apart and limits any one country", () => {
    for (const day of plan) {
      const objs = day.ids.map((id) => byId.get(id)!)
      objs.forEach((a, i) =>
        objs.slice(i + 1).forEach((b) => {
          expect(calculateDistance(a.lat, a.lng, b.lat, b.lng), day.date).toBeGreaterThanOrEqual(DEFAULT_RULES.minSpacingKm)
        })
      )
      const perCountry = new Map<string, number>()
      for (const o of objs) perCountry.set(o.country, (perCountry.get(o.country) ?? 0) + 1)
      expect(Math.max(...perCountry.values()), day.date).toBeLessThanOrEqual(DEFAULT_RULES.maxPerCountry)
    }
  })

  it("doesn't repeat an object within the cooldown", () => {
    const last = new Map<number, number>()
    plan.forEach((day, i) =>
      day.ids.forEach((id) => {
        if (last.has(id)) expect(i - last.get(id)!).toBeGreaterThan(DEFAULT_RULES.cooldownDays)
        last.set(id, i)
      })
    )
  })

  it("spreads each day across the world", () => {
    for (const day of plan) {
      const zones = new Set(day.ids.map((id) => byId.get(id)!.zone))
      expect(zones.size, day.date).toBeGreaterThanOrEqual(5)
      const european = day.ids.filter((id) => byId.get(id)!.zone.endsWith("europe")).length
      expect(european, day.date).toBeLessThanOrEqual(4)
    }
  })

  it("is deterministic", () => {
    expect(planDays(pool, [], dates("2027-01-01", 90))).toEqual(plan)
  })

  it("respects cooldowns across already-published days", () => {
    const history = plan.slice(0, 10)
    const next = planDays(pool, history, dates("2027-01-11", 5))
    const recent = new Set(history.slice(-DEFAULT_RULES.cooldownDays).flatMap((d) => d.ids))
    for (const id of next[0].ids) expect(recent.has(id)).toBe(false)
  })
})

describe("planDays with too few objects", () => {
  const cramped: PoolObject[] = Array.from({ length: 12 }, (_, i) => ({
    objectID: i + 1,
    lat: 25.74,
    lng: 32.6,
    difficulty: "medium",
    scaleKm: 1000,
    zone: "middle-east-north-africa",
    country: "egypt",
  }))

  it("relaxes the rules rather than leaving a day short", () => {
    const [day] = planDays(cramped, [], ["2027-01-01"])
    expect(new Set(day.ids).size).toBe(10)
  })

  it("refuses a pool smaller than a day", () => {
    expect(() => planDays(cramped.slice(0, 9), [], ["2027-01-01"])).toThrow()
  })
})

describe("orderForPlay", () => {
  const objs = pool.slice(0, 10)
  const ordered = orderForPlay(objs)

  it("keeps the same objects", () => {
    expect([...ordered].sort((a, b) => a.objectID - b.objectID)).toEqual([...objs].sort((a, b) => a.objectID - b.objectID))
  })

  it("opens with an easy object when there is one", () => {
    if (objs.some((o) => o.difficulty === "easy")) expect(ordered[0].difficulty).toBe("easy")
  })
})
