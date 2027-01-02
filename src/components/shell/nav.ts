// The artist's menu, in one place: the left menu, the phone tabs and the search
// all read this. One plain word a row, and the smaller pages fold under Extras,
// the way Artist OS does it (sosa-portal docs/DESIGN.md).

import { ChartColumn, ClipboardList, Gift, Headphones, Heart, LockOpen, Mail, MessageCircle, MicVocal, PanelsTopLeft, Settings, ShieldCheck, Workflow, type LucideIcon } from "lucide-react";

export type NavItem = { href: string; label: string; icon: LucideIcon; about: string };

// What they open most days.
export const MAIN: NavItem[] = [
  { href: "/", label: "Funnels", icon: PanelsTopLeft, about: "Your pages" },
  { href: "/inbox", label: "Inbox", icon: MessageCircle, about: "What fans write back" },
  { href: "/fans", label: "Fans", icon: Heart, about: "Everyone who joined" },
  { href: "/emails", label: "Emails", icon: Mail, about: "Write to your fans" },
  { href: "/offers", label: "Offers", icon: Gift, about: "What you give away or sell" },
  { href: "/analytics", label: "Stats", icon: ChartColumn, about: "Visits and sign-ups" },
  { href: "/side-stage", label: "Side Stage", icon: MicVocal, about: "Your room for fans" },
];

// What goes on a page: made here once, then used in any funnel.
export const EXTRAS: NavItem[] = [
  { href: "/emails/sequences", label: "Email sequences", icon: Workflow, about: "What new fans get, day by day" },
  { href: "/surveys", label: "Surveys", icon: ClipboardList, about: "Ask your fans" },
  { href: "/parties", label: "Listening parties", icon: Headphones, about: "Play it live together" },
  { href: "/unlocks", label: "Unlock pages", icon: LockOpen, about: "Listen first, then join" },
];

// The same pages as they're called under Funnels in Artist OS's menu. The words
// match FUNNEL_PAGES in sosa-portal src/lib/nav.ts. Side Stage has a row of its own there.
const ALL = [...MAIN, ...EXTRAS];
const at = (href: string, label: string): NavItem => ({ ...ALL.find((i) => i.href === href)!, label });
export const FUNNEL_ROWS: NavItem[] = [
  at("/", "Pages"),
  at("/fans", "Email list"),
  at("/inbox", "Inbox"),
  at("/emails", "Emails"),
  at("/emails/sequences", "Email sequences"),
  at("/analytics", "Stats"),
  at("/offers", "Downloads and offers"),
  at("/surveys", "Surveys"),
  at("/parties", "Listening parties"),
  at("/unlocks", "Unlock pages"),
];

export const SETTINGS: NavItem = { href: "/settings", label: "Settings", icon: Settings, about: "Links, emails and payments" };
export const ADMIN: NavItem = { href: "/admin", label: "Admin", icon: ShieldCheck, about: "Every artist's emails" };

export function isHere(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname === "/setup" || pathname.startsWith("/new") || pathname.startsWith("/edit");
  if (href === "/emails" && pathname.startsWith("/emails/sequences")) return false; // a row of its own
  return pathname === href || pathname.startsWith(`${href}/`);
}
