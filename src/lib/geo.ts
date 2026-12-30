// The country a request came from, as Netlify works it out from the connection.
// Only a first guess for the mobile number's country. Nothing is saved. "" when unknown.
export function countryFrom(headers: Headers): string {
  const two = (v: unknown) => (typeof v === "string" && /^[a-z]{2}$/i.test(v) ? v.toUpperCase() : "");
  try {
    const geo = JSON.parse(Buffer.from(headers.get("x-nf-geo") ?? "", "base64").toString("utf8")) as { country?: { code?: string } };
    if (two(geo.country?.code)) return two(geo.country?.code);
  } catch {
    // not there
  }
  return two(headers.get("x-country"));
}
