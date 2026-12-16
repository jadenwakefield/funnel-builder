// One JSON line per event, so Netlify's function logs can be searched for
// "scope":"unlock". Ids only: never emails, addresses or card details.
export function log(event: string, data: Record<string, unknown> = {}, level: "info" | "error" = "info"): void {
  const line = JSON.stringify({ scope: "unlock", event, ...data });
  if (level === "error") console.error(line);
  else console.log(line);
}

export function errorText(e: unknown): string {
  return (e instanceof Error ? e.message : String(e)).slice(0, 500);
}
