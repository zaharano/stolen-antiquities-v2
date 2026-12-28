/**
 * build-daily-schedule.ts
 *
 * Extends public/data/daily-v2.json, the schedule daily selection v2 reads,
 * with newly planned days from scripts/pool-v2.json. Days already in the file
 * are published history: they are kept exactly as they are and only inform
 * the new days (cooldowns). Objects they use stay in the file even if they
 * leave the pool.
 *
 * Run: npx tsx scripts/build-daily-schedule.ts [--through YYYY-MM-DD]
 *      (default: 31 December next year)
 */

import { existsSync, readFileSync, writeFileSync } from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { planDays, type PoolObject } from "../src/lib/daily-schedule";
import { SELECTION_V2_START, type DailySchedule } from "../src/lib/daily-selection";
import type { SeedObject } from "../src/types";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const POOL_PATH = path.join(__dirname, "pool-v2.json");
const SCHEDULE_PATH = path.resolve(__dirname, "..", "public", "data", "daily-v2.json");

function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().split("T")[0];
}

const throughArg = process.argv.indexOf("--through");
const through =
  throughArg > 0 ? process.argv[throughArg + 1] : `${new Date().getUTCFullYear() + 1}-12-31`;
if (!/^\d{4}-\d{2}-\d{2}$/.test(through)) throw new Error(`Bad --through date: ${through}`);

const pool: PoolObject[] = JSON.parse(readFileSync(POOL_PATH, "utf-8"));
const existing: DailySchedule = existsSync(SCHEDULE_PATH)
  ? JSON.parse(readFileSync(SCHEDULE_PATH, "utf-8"))
  : { version: 2, objects: {}, days: {} };

const history = Object.keys(existing.days)
  .sort()
  .map((date) => ({ date, ids: existing.days[date] }));
const firstNew = history.length ? addDays(history[history.length - 1].date, 1) : SELECTION_V2_START;

const dates: string[] = [];
for (let d = firstNew; d <= through; d = addDays(d, 1)) dates.push(d);

const planned = planDays(pool, history, dates);

// The runtime only needs SeedObject fields
const toSeed = ({ objectID, lat, lng, difficulty, notes, scaleKm }: PoolObject): SeedObject => ({
  objectID,
  lat,
  lng,
  difficulty,
  notes,
  scaleKm,
});
const poolById = new Map(pool.map((o) => [o.objectID, o]));
const days: Record<string, number[]> = { ...existing.days };
for (const day of planned) days[day.date] = day.ids;
const objects: Record<string, SeedObject> = {};
for (const ids of Object.values(days)) {
  for (const id of ids) {
    const fromPool = poolById.get(id);
    objects[id] = fromPool ? toSeed(fromPool) : existing.objects[id];
    if (!objects[id]) throw new Error(`Object ${id} is scheduled but in neither the pool nor the old file`);
  }
}

// One object / one day per line, so diffs show exactly what changed
const lines = [
  "{",
  `  "version": 2,`,
  `  "objects": {`,
  Object.keys(objects)
    .sort((a, b) => Number(a) - Number(b))
    .map((id) => `    "${id}": ${JSON.stringify(objects[id])}`)
    .join(",\n"),
  `  },`,
  `  "days": {`,
  Object.keys(days)
    .sort()
    .map((date) => `    "${date}": ${JSON.stringify(days[date])}`)
    .join(",\n"),
  `  }`,
  "}",
];
writeFileSync(SCHEDULE_PATH, lines.join("\n") + "\n", "utf-8");

console.log(
  `Kept ${history.length} published days, planned ${planned.length} (${dates[0] ?? "none"} → ${dates[dates.length - 1] ?? "none"}).`
);
console.log(`${Object.keys(objects).length} objects, ${Object.keys(days).length} days → ${SCHEDULE_PATH}`);
