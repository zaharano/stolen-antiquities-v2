import { describe, expect, it } from "vitest"
import countries from "world-countries"
import { zoneFor } from "./zones"

const centres = countries.filter((c) => c.unMember).map((c) => ({ lat: c.latlng[0], lng: c.latlng[1], subregion: c.subregion }))
const zone = (lat: number, lng: number) => zoneFor(lat, lng, centres)

describe("zoneFor", () => {
  it("places well-known answer sites", () => {
    expect(zone(48.8566, 2.3522)).toBe("western-europe") // Paris
    expect(zone(41.9028, 12.4964)).toBe("southern-eastern-europe") // Rome
    expect(zone(25.7402, 32.6014)).toBe("middle-east-north-africa") // Thebes
    expect(zone(32.6546, 51.668)).toBe("south-central-asia") // Isfahan (UN: Southern Asia)
    expect(zone(6.335, 5.6037)).toBe("sub-saharan-africa") // Benin City
    expect(zone(39.9042, 116.4074)).toBe("east-southeast-asia") // Beijing
    expect(zone(-7, -79)).toBe("americas") // North coast of Peru
    expect(zone(-9, 158)).toBe("oceania") // Solomon Islands
  })
})
