// Where an artist's fans are, from the city box on their forms. Pure.

// "sydney ", "Sydney, NSW" and "SYDNEY" are one place.
export const cityKey = (city: string | null) => (city ?? "").split(",")[0].trim().replace(/\s+/g, " ").toLowerCase();

const tidy = (key: string) => key.replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());

// Subscribed fans per city, most first.
export function topCities(fans: { city: string | null; unsubscribedAt: string | null }[]): { key: string; name: string; fans: number }[] {
  const count = new Map<string, number>();
  for (const f of fans) {
    const key = cityKey(f.city);
    if (key && !f.unsubscribedAt) count.set(key, (count.get(key) ?? 0) + 1);
  }
  return [...count].map(([key, n]) => ({ key, name: tidy(key), fans: n })).sort((a, b) => b.fans - a.fans || a.name.localeCompare(b.name));
}
