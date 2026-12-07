// The editor tells open preview tabs about every edit, so a preview follows
// changes before autosave has run. Same browser only; nothing leaves it.
export function draftChannel(funnelId: string): BroadcastChannel | null {
  if (typeof BroadcastChannel === "undefined") return null;
  return new BroadcastChannel(`fb:draft:${funnelId}`);
}
