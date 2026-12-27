// What some starters come with besides pages: a survey, a listening party and a
// draft of the emails after joining. They live in tables of their own, so until
// the funnel is made (src/app/new/actions.ts) the pages point at stand-in ids.
//
// The same rules as starters.ts: nothing that might not be true for the artist.
// What only they can say is a gap in curly brackets, which has to be filled in
// before anything goes out.

import type { Funnel } from "@/lib/types";
import { blankParty, type Party } from "../lib/events/event.ts";
import { blankEmail, type SequenceEmail } from "../lib/mail/sequence.ts";
import { application, blankQuestion, type Survey } from "../lib/surveys/survey.ts";
import type { StarterDetails, StarterKind } from "./starters";

export const SURVEY_ID = "00000000-0000-4000-8000-0000000000a1";
export const PARTY_ID = "00000000-0000-4000-8000-0000000000b1";
// Stand-in addresses, for the buttons in the emails.
export const PAGE_LINK = "https://funnel.invalid/page/"; // + the page's address
export const SURVEY_LINK = `https://funnel.invalid/survey/${SURVEY_ID}`;

const FEEDBACK = "Song feedback";

export type Extras = { survey?: Survey; party?: Party; emails?: SequenceEmail[] };
export type Kit = { funnel: Funnel; extras: Extras };

export function buildExtras(kind: StarterKind): Extras {
  switch (kind) {
    case "backstage":
      return backstage();
    case "feedback":
      return {
        survey: {
          title: FEEDBACK,
          intro: "",
          questions: [blankQuestion({ text: "What did you think?", options: ["Love it", "Not for me"], must: true })],
          thanks: "Thanks for the feedback.",
          link_label: "",
          link_url: "",
        },
      };
    case "party":
      return { party: { ...blankParty(), about: "We'll listen together, and I'll tell you where it came from." } };
    case "customsong":
      return { survey: application("song") };
    case "privateshow":
      return { survey: application("show") };
    default:
      return {};
  }
}

// The artist's own words, in the gaps they fill.
export function fillExtras(x: Extras, d: StarterDetails, zone?: string): Extras {
  const by = d.artist?.trim();
  return {
    ...(x.survey && { survey: x.survey.purpose === "application" ? { ...x.survey, price: d.price?.trim() ?? "" } : x.survey.title === FEEDBACK && d.title?.trim() ? { ...x.survey, title: `Feedback: ${d.title.trim()}`.slice(0, 100) } : x.survey }),
    ...(x.party && { party: { ...x.party, title: d.title?.trim() || "Listening party", starts_at: d.date || null, zone: zone ?? x.party.zone } }),
    ...(x.emails && { emails: by ? x.emails.map((e) => ({ ...e, body: e.body.replaceAll("{Your name}", () => by) })) : x.emails }),
  };
}

// Join, three easy questions and a big one, then backstage. What they answer
// decides which of the emails they get.
function backstage(): Extras {
  const kind = blankQuestion({ text: "Are you a music lover, or do you make music too?", options: ["I love listening", "I make music", "Both"], must: true });
  const more = blankQuestion({ kind: "many", text: "What would you like more of?", options: ["The stories behind the songs", "How the music gets made", "Shows near me", "New music before anyone else"] });
  const city = blankQuestion({ kind: "city", text: "Which city are you in?", options: [] });
  const spot = blankQuestion({ kind: "yesno", text: "Want me to save you a spot if I play near you?", options: [] });
  const said = (q: string, any: string[], rest = false) => ({ survey: SURVEY_ID, q, any, rest });
  const by = "\n\n{Your name}";
  return {
    survey: {
      title: "Before you go in",
      intro: "Four quick questions, so I know who's here.",
      questions: [kind, more, city, spot],
      thanks: "Thank you. It's good to know who's listening.",
      link_label: "",
      link_url: "",
    },
    emails: [
      blankEmail({
        wait: 0,
        subject: "Your backstage pass",
        body: `Hi {name},\n\nYou're in. Your pass is below, and it's yours to keep.\n\nBackstage you'll find where all this started, and three songs with the story behind each one. Take your time with it.${by}`,
        button_label: "Go backstage",
        button_url: `${PAGE_LINK}backstage`,
      }),
      blankEmail({
        wait: 1,
        subject: "Can I ask you something?",
        body: `Hi {name},\n\nI'd love to know who I'm writing to.\n\nIt's four quick questions, and what you say changes what I send you.${by}`,
        button_label: "Answer the questions",
        button_url: SURVEY_LINK,
      }),
      blankEmail({
        wait: 2,
        subject: "The story behind {Your first song}",
        body: `Hi {name},\n\nThere's a bit more to {Your first song} than I put on the page.\n\n{What was going on when you wrote it?}\n\nHave another listen with that in mind.${by}`,
        button_label: "Listen backstage",
        button_url: `${PAGE_LINK}backstage`,
      }),
      blankEmail({
        wait: 3,
        subject: "Something to listen for",
        body: `Hi {name},\n\nNext time you play {Your second song}, listen for this.\n\n{A moment in the song that people miss, and why it's there}${by}`,
        who: said(kind.id, ["I love listening"], true),
      }),
      blankEmail({
        wait: 3,
        subject: "How I made {Your second song}",
        body: `Hi {name},\n\nYou said you make music too, so this one is for you.\n\n{How you wrote or recorded it: what you started with, what went wrong, what you'd do differently}\n\nWhat are you working on? Just reply to this email. It comes to me.${by}`,
        who: said(kind.id, ["I make music", "Both"]),
      }),
      blankEmail({
        wait: 3,
        subject: "Your spot at a show",
        body: `Hi {name},\n\nYou asked me to save you a spot if I play near you. I haven't forgotten.\n\n{Where you'd like to play next, or a show you've already booked}\n\nWhich venue near you should I play? Just reply and tell me.${by}`,
        who: said(spot.id, ["Yes"]),
      }),
      blankEmail({
        wait: 4,
        subject: "{Your invitation}",
        body: `Hi {name},\n\nYou know where the songs come from now. This is how you can be part of what's next.\n\n{One thing they can buy, book or come to, and why you made it}\n\nNo pressure either way. I'm glad you're here.${by}`,
        button_label: "Have a look",
      }),
    ],
  };
}

// Swaps every stand-in for the real thing.
export function pointAt<T>(value: T, real: { survey?: string; party?: string; surveyUrl?: string; pages?: string }): T {
  let json = JSON.stringify(value);
  if (real.surveyUrl) json = json.replaceAll(SURVEY_LINK, real.surveyUrl);
  if (real.survey) json = json.replaceAll(SURVEY_ID, real.survey);
  if (real.party) json = json.replaceAll(PARTY_ID, real.party);
  if (real.pages) json = json.replaceAll(PAGE_LINK, `${real.pages}/`);
  return JSON.parse(json) as T;
}
