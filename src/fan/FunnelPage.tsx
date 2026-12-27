import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { findTest, holdScript, pickVersion } from "@/lib/abtest";
import { loadPage } from "@/lib/funnels";
import { shareMetadata } from "@/lib/share";
import { funnelUrl, pageRoot, SITE_URL, type Address, type Where } from "@/lib/site";
import { AT_ROOT } from "./at";
import { PublicFunnel } from "./PublicFunnel";

// A live funnel at any of its addresses (docs/ADDRESSES.md): the first artist's
// site (/f), a link name (/a) or an artist's own web address (/d). Reads only the
// published snapshot, never the draft.

type Search = Record<string, string | string[] | undefined>;

export async function funnelMetadata(at: Where, path: string[] = []): Promise<Metadata> {
  const found = await loadPage(at, path[0] ?? null);
  const funnel = found?.funnel;
  if (!funnel) return { title: "Not found" };
  const page = funnel.steps.find((s) => s.slug === path[1]) ?? funnel.steps[0];
  return shareMetadata(funnel, funnelUrl(pageRoot(found.address), funnel.slug), page && page !== funnel.steps[0] ? page.name : undefined);
}

const queryOf = (search: Search) => {
  const q = new URLSearchParams(Object.entries(search).flatMap(([k, v]) => [v ?? []].flat().map((x) => [k, x]))).toString();
  return q && `?${q}`;
};

// What goes in front of a funnel's address where this visitor is now.
async function rootHere(at: Where): Promise<string> {
  const atRoot = (await headers()).has(AT_ROOT);
  if (at.host) return atRoot ? "" : notFound(); // only ever at the address itself
  if (at.handle) return atRoot ? `/${at.handle}` : `/a/${at.handle}`;
  return SITE_URL ? "" : "/f";
}

// Their pages have moved: they've connected a web address, or changed their link
// name. Old links carry on to the new place. The first artist's site stays put.
function movedTo(at: Where, address: Address): string | null {
  if (at.host || !at.handle) return null;
  return address.host || address.handle !== at.handle ? pageRoot({ ...address, site: false }) : null;
}

export async function FunnelPage({ at, path = [], search }: { at: Where; path?: string[]; search: Search }) {
  if (path.length > 2) notFound();
  const [root, found] = await Promise.all([rootHere(at), loadPage(at, path[0] ?? null)]);
  const funnel = found?.funnel;
  if (!funnel) notFound();
  const moved = movedTo(at, found.address);
  // The address on its own opens their newest funnel.
  if (moved !== null || !path[0]) redirect(`${moved ?? root}/${[funnel.slug, ...path.slice(1)].join("/")}${queryOf(search)}`);

  const page = path[1] ? funnel.steps.find((s) => s.slug === path[1]) : funnel.steps[0];
  if (!page) notFound();
  const version = pickVersion();
  const test = findTest(funnel)?.block.test;
  return (
    <>
      {test && <script dangerouslySetInnerHTML={{ __html: holdScript(test.id, version) }} />}
      <PublicFunnel
        funnel={funnel}
        stepId={page.id}
        version={version}
        base={`${root}/${funnel.slug}`}
        link={funnelUrl(pageRoot(found.address), funnel.slug)}
        privacy={at.handle || at.host || SITE_URL ? `${root}/privacy` : `/a/${found.address.handle}/privacy`}
      />
    </>
  );
}
