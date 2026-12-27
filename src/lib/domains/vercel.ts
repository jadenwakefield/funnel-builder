import type { DnsRecord, Hosting } from "./domain.ts";

// Connecting artists' web addresses on Vercel, which makes the padlock
// (certificate) for each one itself. Server only: the token can change the project.
// https://vercel.com/docs/platforms/multi-tenant-platforms/configuring-domains

type Env = Record<string, string | undefined>;
type Fetch = typeof fetch;
type Domain = { verified?: boolean; verification?: { type: string; domain: string; value: string }[] };

export function vercelHosting(env: Env, get: Fetch = fetch, log: (event: string, status?: number) => void = () => {}): Hosting | null {
  const token = (env.VERCEL_DOMAINS_TOKEN ?? "").trim();
  const project = (env.VERCEL_DOMAINS_PROJECT ?? "").trim();
  const team = (env.VERCEL_DOMAINS_TEAM ?? "").trim();
  if (!token || !project) return null;

  const call = async (method: string, path: string, body?: object) => {
    const url = new URL(`https://api.vercel.com${path}`);
    if (team) url.searchParams.set("teamId", team);
    const res = await get(url, {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body && { "content-type": "application/json" }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    return { status: res.status, ok: res.ok, json: (await res.json().catch(() => null)) as unknown };
  };
  const at = `/projects/${encodeURIComponent(project)}/domains`;
  const extraOf = (d: Domain | null): DnsRecord | null => {
    const v = d?.verified === false ? d.verification?.find((x) => x.type === "TXT") : undefined;
    return v ? { type: "TXT", name: v.domain, value: v.value } : null;
  };

  return {
    async add(host) {
      try {
        const one = `${at}/${encodeURIComponent(host)}`;
        // Already there from an earlier try? Then see if it's been verified since.
        let got = await call("GET", `/v9${one}`);
        if (got.status === 404) got = await call("POST", `/v10${at}`, { name: host });
        else if (got.ok && (got.json as Domain | null)?.verified === false) {
          const again = await call("POST", `/v9${one}/verify`);
          if (again.ok) got = again;
        }
        if (!got.ok) log("add_failed", got.status);
        const extra = got.ok ? extraOf(got.json as Domain | null) : null;
        return { ok: got.ok && (got.json as Domain | null)?.verified !== false, extra };
      } catch {
        log("add_failed");
        return { ok: false, extra: null };
      }
    },
    async ready(host) {
      try {
        const config = await call("GET", `/v6/domains/${encodeURIComponent(host)}/config`);
        if (!config.ok || (config.json as { misconfigured?: boolean } | null)?.misconfigured !== false) return false;
        // Any answer at all over https means the padlock is there.
        await get(`https://${host}/privacy`, { method: "HEAD", redirect: "manual", signal: AbortSignal.timeout(10_000) });
        return true;
      } catch {
        return false;
      }
    },
    async remove(host) {
      try {
        const gone = await call("DELETE", `/v9${at}/${encodeURIComponent(host)}`);
        if (!gone.ok && gone.status !== 404) log("remove_failed", gone.status);
        return gone.ok || gone.status === 404;
      } catch {
        log("remove_failed");
        return false;
      }
    },
  };
}
