import { io } from "next/cache";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { artistIn, loadPage } from "@/lib/funnels";
import { inboxDomain } from "@/lib/mail/run";
import { seenAs } from "@/lib/mail/seen";
import type { Where } from "@/lib/site";
import { createAdminClient } from "@/lib/supabase/admin";

// What an artist's pages keep about a fan, linked at the bottom of each one. It
// has to stay true: when the builder starts keeping or sending something new
// (migrations 0003, 0006, 0012, 0016, 0018, 0025), say so here.

type Card = { name: string | null; inbox: string | null };

// Who helps run the pages, and what for.
const HELPERS = "Netlify (showing the pages), Supabase (storing the list), Resend (sending email), Stripe (payments), Telegram (telling the artist when someone joins) and, for artists who keep their list there too, Kit";

export async function PrivacyPage({ at }: { at: Where }) {
  await io();
  const admin = createAdminClient();
  const { data, error } = admin ? await admin.rpc("artist_card", { p_handle: at.handle ?? null, p_host: at.host ?? null }) : { data: null, error: { code: "no key" } };
  if (error) throw new Error(`privacy: ${error.code}`);
  if (!data) notFound();
  const { inbox, ...card } = data as Card;
  // They may not have set the name on their emails yet: use the one on their page.
  const newest = card.name ? null : await loadPage(at, null);
  const name = card.name || (newest?.funnel && artistIn([newest.funnel])) || null;
  const domain = inboxDomain();
  const email = domain && inbox ? seenAs(`${inbox}@${domain}`) : null;
  const runs = (process.env.PRIVACY_EMAIL ?? "").trim();
  const who = name ?? "this artist";
  const write = email ? (
    <>
      email <Mail to={email} />
    </>
  ) : (
    <>reply to any email you&apos;ve had from {who}</>
  );

  return (
    <main className="min-h-dvh bg-zinc-100 px-4 py-10 font-sans text-zinc-900">
      <article className="mx-auto max-w-xl space-y-7 rounded-xl border border-zinc-200 bg-white p-6 text-[15px] leading-relaxed shadow-sm sm:p-8">
        <header>
          <h1 className="text-2xl font-semibold">Your privacy</h1>
          <p className="mt-2 text-zinc-600">What {who} keeps when you use these pages, and how to have it removed.</p>
        </header>

        <Part title="What's kept">
          <ul className="list-disc space-y-1.5 pl-5">
            <li>What you type in: your email, and your name, mobile, city or answers if you give them.</li>
            <li>When you joined, and the words you said yes to.</li>
            <li>Which pages you open, for how long, what you press or play, and what sort of link brought you. Your browser gets a random number for this. It doesn&apos;t say who you are.</li>
            <li>If you buy something: what it was and what you paid. Stripe takes the payment. Your card number is never kept here.</li>
            <li>If you come into {name ? `${name}'s` : "the artist's"} fan room: the name you pick, your town if you put it on the map, what you write, vote for or love, and when you were last there.</li>
            <li>A scrambled code made from your internet address, to stop spam. The address itself isn&apos;t kept.</li>
          </ul>
        </Part>

        <Part title="What it's for">
          <p>To send you what you asked for, to stay in touch about {name ? `${name}'s` : "the artist's"} music, and to see which pages work. It isn&apos;t sold.</p>
        </Part>

        <Part title="Who sees it">
          <p>
            {name ?? "The artist"}, and the services that run these pages: {HELPERS}. Some of them store it outside Australia.
          </p>
          <p className="mt-2">In a fan room, the other fans see the name you picked, your town if you added it, and what you write. They never see your email.</p>
          <p className="mt-2">Players from Spotify, YouTube and others follow their own privacy rules. Some pages also tell Meta (Facebook and Instagram) they were opened, to see if an ad worked.</p>
        </Part>

        <Part title="How to stop">
          <p>Every email has an unsubscribe link at the bottom. It works straight away, and closes the fan room to you too.</p>
          <p className="mt-2">In a fan room you can take down anything you wrote, or leave and have all of it deleted.</p>
        </Part>

        <Part title="See it, fix it or delete it">
          <p>
            Ask any time: {write}.{runs && <> You can also write to the people who run these pages: <Mail to={runs} />.</>}
          </p>
          <p className="mt-2">
            Not happy with the answer? In Australia you can go to the privacy regulator at{" "}
            <a href="https://www.oaic.gov.au" target="_blank" rel="noopener" className="text-blue-700 hover:underline">
              oaic.gov.au
            </a>
            .
          </p>
        </Part>
      </article>
    </main>
  );
}

const Mail = ({ to }: { to: string }) => (
  <a href={`mailto:${to}`} className="break-all text-blue-700 hover:underline">
    {to}
  </a>
);

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-semibold">{title}</h2>
      {children}
    </section>
  );
}
