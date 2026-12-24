import { promises as dns } from "node:dns";

// Can this web address (the part after the @) get email at all? Only a clear no
// counts: if the lookup fails or is slow, it gets the benefit of the doubt.
type Resolver = Pick<dns.Resolver, "resolveMx" | "resolve4">;
const code = (e: unknown) => (e as NodeJS.ErrnoException).code;

export async function takesEmail(domain: string, resolver: Resolver = dns): Promise<boolean> {
  const look = async () => {
    try {
      const mx = await resolver.resolveMx(domain);
      return mx.some((m) => m.exchange && m.exchange !== "."); // "." means: no email here
    } catch (e) {
      if (code(e) === "ENOTFOUND") return false;
      if (code(e) !== "ENODATA") return true;
      // No mail server listed: email then goes to the address itself, if there is one.
      return resolver.resolve4(domain).then(() => true, (x) => code(x) !== "ENODATA" && code(x) !== "ENOTFOUND");
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const slow = new Promise<boolean>((r) => (timer = setTimeout(() => r(true), 4000)));
  return Promise.race([look(), slow]).finally(() => clearTimeout(timer));
}
