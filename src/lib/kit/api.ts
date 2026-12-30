// Talks to an artist's own Kit account (https://developers.kit.com/api-reference,
// API v4). No imports from the app, so it can be tested alone.

const local = (url: string | undefined) => /^http:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url ?? "");

// With a database on this computer, only ever the pretend Kit (KIT_API_URL), so
// testing can't touch a real list. Null = syncing with Kit is off.
export function kitApi(env: Record<string, string | undefined>): string | null {
  if (local(env.NEXT_PUBLIC_SUPABASE_URL)) return local(env.KIT_API_URL) ? env.KIT_API_URL!.replace(/\/+$/, "") : null;
  return "https://api.kit.com/v4";
}

// key: Kit doesn't know it. access: it isn't allowed to do this. limit: too many
// requests in a minute. refused: Kit won't take this one person. missing: that form
// or person isn't in Kit any more. down: no answer.
export type Problem = "key" | "access" | "limit" | "refused" | "missing" | "down";
export class KitError extends Error {
  problem: Problem;
  constructor(problem: Problem, what: string) {
    super(what); // never a key, an email or a full address
    this.problem = problem;
  }
}

export type KitPerson = { id: number; email_address: string; first_name: string | null; state: string; created_at: string; added_at?: string; canceled_at?: string | null };
export type KitForm = { id: number; name: string; archived: boolean };
export type Page = { people: KitPerson[]; next: string | null };

export function kit(api: string, key: string, fetchFn: typeof fetch = fetch) {
  async function call<T>(method: "GET" | "POST", path: string, query: Record<string, string> = {}, body?: unknown): Promise<T> {
    const q = new URLSearchParams(query).toString();
    let res: Response;
    try {
      res = await fetchFn(`${api}${path}${q ? `?${q}` : ""}`, {
        method,
        headers: { "X-Kit-Api-Key": key, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
    } catch (e) {
      throw new KitError("down", (e as Error).name);
    }
    if (res.ok) return (res.status === 204 ? null : await res.json().catch(() => null)) as T;
    const problem: Problem = res.status === 401 ? "key" : res.status === 403 ? "access" : res.status === 429 ? "limit" : res.status === 422 ? "refused" : res.status === 404 ? "missing" : "down";
    throw new KitError(problem, `${method} ${path.replace(/\d+/g, "#")} ${res.status}`);
  }

  // Without a list to read, an answer isn't an answer: nobody should look gone.
  async function page(path: string, query: Record<string, string>, after?: string | null): Promise<Page> {
    const r = await call<{ subscribers?: KitPerson[]; pagination?: { has_next_page?: boolean; end_cursor?: string | null } } | null>("GET", path, { per_page: "1000", slim: "true", ...query, ...(after ? { after } : {}) });
    if (!Array.isArray(r?.subscribers)) throw new KitError("down", "no list");
    return { people: r.subscribers, next: r.pagination?.has_next_page ? (r.pagination.end_cursor ?? null) : null };
  }

  return {
    async accountName(): Promise<string> {
      const r = await call<{ account?: { name?: string } } | null>("GET", "/account");
      return (r?.account?.name ?? "").slice(0, 120);
    },
    async forms(): Promise<KitForm[]> {
      const r = await call<{ forms?: KitForm[] } | null>("GET", "/forms", { per_page: "1000" });
      if (!Array.isArray(r?.forms)) throw new KitError("down", "no forms");
      return r.forms.map((f) => ({ id: f.id, name: f.name, archived: !!f.archived }));
    },
    formPeople: (form: number, since: string | null, after?: string | null) => page(`/forms/${form}/subscribers`, { status: "active", ...(since ? { added_after: since } : {}) }, after),
    everyone: (since: string | null, after?: string | null) => page("/subscribers", { status: "active", ...(since ? { created_after: since } : {}) }, after),
    // Newest first, so a quick look can stop at the ones it has seen.
    cancelled: (after?: string | null) => page("/subscribers", { status: "cancelled", include: "canceled_at", sort_field: "cancelled_at", sort_order: "desc" }, after),
    complained: (after?: string | null) => page("/subscribers", { status: "complained" }, after),
    async find(email: string): Promise<KitPerson | null> {
      const r = await page("/subscribers", { status: "all", email_address: email });
      return r.people.find((p) => p.email_address.toLowerCase() === email) ?? null;
    },
    // Adds them, or fills in their name if Kit has them already.
    save: (email: string, name: string | null) => call<unknown>("POST", "/subscribers", {}, { email_address: email, ...(name ? { first_name: name } : {}) }),
    unsubscribe: (id: number) => call<unknown>("POST", `/subscribers/${id}/unsubscribe`, {}, {}),
  };
}
export type Kit = ReturnType<typeof kit>;
