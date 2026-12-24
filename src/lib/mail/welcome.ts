import type { Props } from "../types";

// The email a fan gets the moment they join a funnel. Pure: the form's settings
// show these words, and the join route sends them. Forms made before this
// existed have none of these settings, so they send the plain words below.

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export const WELCOME = {
  subject: "Here's your download",
  body: "Hi {name},\n\nThanks for joining. Here's your download, so you'll always have it.\n\nYou'll be the first to hear when there's something new.",
};
export const WELCOME_PLAIN = {
  subject: "You're in",
  body: "Hi {name},\n\nThanks for joining. You'll be the first to hear when there's something new.",
};

export function welcomeFor(p: Props, gift: string | null): { subject: string; body: string; buttonLabel: string; buttonUrl: string } | null {
  if (p.welcome === false) return null;
  const usual = gift ? WELCOME : WELCOME_PLAIN;
  return {
    subject: (str(p.welcomeSubject) || usual.subject).slice(0, 150),
    body: (str(p.welcomeBody) || usual.body).slice(0, 20000),
    buttonLabel: gift ? "Get your download" : "",
    buttonUrl: gift ?? "",
  };
}
