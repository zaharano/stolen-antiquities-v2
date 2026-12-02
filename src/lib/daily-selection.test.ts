import { describe, expect, it } from "vitest"
import seedList from "../../public/data/seed-objects.json"
import scheduleJson from "../../public/data/daily-v2.json"
import {
  SELECTION_V2_START,
  getDailyObjects,
  getPracticeObjects,
  getScheduledObjects,
  selectionVersionFor,
  type DailySchedule,
} from "./daily-selection"
import type { SeedObject } from "../types"

const seeds = seedList as SeedObject[]
const ids = (date: string) => getDailyObjects(date, seeds).map((s) => s.objectID)

describe("getDailyObjects", () => {
  // Golden outputs. Every player must get the same objects for a given date,
  // so these must only change deliberately: a change to the algorithm or to
  // seed-objects.json changes everyone's game. Version such changes with a
  // cutover date (see AGENTS.md, "Daily determinism").
  it("matches the golden selection for known dates", () => {
    expect(ids("2026-03-01")).toEqual([
      312290, 544319, 503673, 544228, 632, 504210, 544060, 715005, 310652, 503677,
    ])
    expect(ids("2026-10-28")).toEqual([
      503396, 454011, 454015, 543937, 447071, 469959, 451042, 544077, 469858, 544319,
    ])
  })

  it("returns 10 distinct objects", () => {
    const picked = ids("2026-06-15")
    expect(picked).toHaveLength(10)
    expect(new Set(picked).size).toBe(10)
  })

  it("is deterministic and differs between days", () => {
    expect(ids("2026-06-15")).toEqual(ids("2026-06-15"))
    expect(ids("2026-06-15")).not.toEqual(ids("2026-06-16"))
  })

  it("does not mutate the seed list", () => {
    const copy = seeds.map((s) => s.objectID)
    getDailyObjects("2026-06-15", seeds)
    expect(seeds.map((s) => s.objectID)).toEqual(copy)
  })
})

describe("selection v2: the published schedule", () => {
  const schedule = scheduleJson as DailySchedule
  const days = Object.keys(schedule.days).sort()

  it("switches on the game date", () => {
    expect(selectionVersionFor("2026-12-14")).toBe(1)
    expect(selectionVersionFor(SELECTION_V2_START)).toBe(2)
  })

  it("starts at SELECTION_V2_START and has no gaps", () => {
    expect(days[0]).toBe(SELECTION_V2_START)
    days.forEach((date, i) => {
      if (i === 0) return
      const prev = new Date(`${days[i - 1]}T00:00:00Z`)
      prev.setUTCDate(prev.getUTCDate() + 1)
      expect(date).toBe(prev.toISOString().split("T")[0])
    })
  })

  it("resolves every day to 10 distinct known objects", () => {
    for (const date of days) {
      const objs = getScheduledObjects(date, schedule)!
      expect(objs).toHaveLength(10)
      expect(new Set(objs.map((o) => o.objectID)).size).toBe(10)
      for (const o of objs) expect(o.scaleKm).toBeGreaterThan(0)
    }
  })

  // Fails as a reminder ~a month before the schedule runs out:
  // run `npx tsx scripts/build-daily-schedule.ts` and commit the result
  it("reaches at least 30 days past today", () => {
    const soon = new Date()
    soon.setUTCDate(soon.getUTCDate() + 30)
    expect(days[days.length - 1] >= soon.toISOString().split("T")[0]).toBe(true)
  })

  it("returns null past the end of the schedule", () => {
    expect(getScheduledObjects("2999-01-01", schedule)).toBeNull()
  })
})

describe("getPracticeObjects", () => {
  const daily = getDailyObjects("2026-06-15", seeds)

  it("picks 10 different objects that aren't in today's game", () => {
    const practice = getPracticeObjects(seeds, daily, () => 0.42)
    expect(new Set(practice.map((s) => s.objectID)).size).toBe(10)
    const today = new Set(daily.map((s) => s.objectID))
    for (const s of practice) expect(today.has(s.objectID)).toBe(false)
  })

  it("differs between plays", () => {
    const a = getPracticeObjects(seeds, daily, () => 0.1).map((s) => s.objectID)
    const b = getPracticeObjects(seeds, daily, () => 0.9).map((s) => s.objectID)
    expect(a).not.toEqual(b)
  })
})
