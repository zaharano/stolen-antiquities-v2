import { calculateDistance } from "./scoring"

// World zones used to balance the daily selection (see daily-schedule.ts).
// Pipeline-only: the seed pipeline tags each pool object with its zone.

export const ZONES = [
  "western-europe", // Western, Northern and Central Europe
  "southern-eastern-europe", // Southern, Southeast and Eastern Europe
  "middle-east-north-africa", // Western Asia and Northern Africa
  "sub-saharan-africa",
  "south-central-asia", // Southern and Central Asia
  "east-southeast-asia",
  "americas",
  "oceania",
] as const

export type Zone = (typeof ZONES)[number]

/** UN geoscheme subregion (as in the world-countries dataset) → game zone */
const SUBREGION_ZONES: Record<string, Zone> = {
  "Western Europe": "western-europe",
  "Northern Europe": "western-europe",
  "Central Europe": "western-europe",
  "Southern Europe": "southern-eastern-europe",
  "Southeast Europe": "southern-eastern-europe",
  "Eastern Europe": "southern-eastern-europe",
  "Western Asia": "middle-east-north-africa",
  "Northern Africa": "middle-east-north-africa",
  "Western Africa": "sub-saharan-africa",
  "Middle Africa": "sub-saharan-africa",
  "Eastern Africa": "sub-saharan-africa",
  "Southern Africa": "sub-saharan-africa",
  "Southern Asia": "south-central-asia",
  "Central Asia": "south-central-asia",
  "Eastern Asia": "east-southeast-asia",
  "South-Eastern Asia": "east-southeast-asia",
  "North America": "americas",
  "Central America": "americas",
  "Caribbean": "americas",
  "South America": "americas",
  "Australia and New Zealand": "oceania",
  "Melanesia": "oceania",
  "Micronesia": "oceania",
  "Polynesia": "oceania",
}

export interface CountryCentre {
  lat: number
  lng: number
  subregion: string
}

/**
 * The zone of the country whose centre is nearest. Near a border this can pick
 * the neighbour, but neighbours almost always share a zone.
 */
export function zoneFor(lat: number, lng: number, centres: readonly CountryCentre[]): Zone {
  let best: CountryCentre | null = null
  let bestKm = Infinity
  for (const c of centres) {
    if (!(c.subregion in SUBREGION_ZONES)) continue
    const km = calculateDistance(lat, lng, c.lat, c.lng)
    if (km < bestKm) {
      bestKm = km
      best = c
    }
  }
  if (!best) throw new Error("zoneFor: no country centres with a known subregion")
  return SUBREGION_ZONES[best.subregion]
}
