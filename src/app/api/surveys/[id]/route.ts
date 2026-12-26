import { csvResponse } from "@/lib/csv";
import { createClient } from "@/lib/supabase/server";
import { mySurvey, surveyAnswers } from "@/lib/surveys/store";
import { tally } from "@/lib/surveys/survey";

// A survey's answers as a spreadsheet: a row for each fan, a column for each
// question. For the signed-in artist. RLS: their own only.
export async function GET(_request: Request, { params }: RouteContext<"/api/surveys/[id]">) {
  const {
    data: { user },
  } = await (await createClient()).auth.getUser();
  if (!user) return new Response("Sign in first.", { status: 401 });
  const { id } = await params;
  const found = await Promise.all([mySurvey(id), surveyAnswers(id)]).catch(() => null);
  if (!found) return new Response("Couldn't load the answers. Try again in a minute.", { status: 503 });
  const [survey, rows] = found;
  if (!survey) return new Response("That survey isn't here any more.", { status: 404 });
  const columns = tally(survey.questions, rows.map((r) => ({ fan: "", answers: r.answers })));
  return csvResponse(
    [
      ["Email", "First name", "City", "Answered", ...columns.map((c) => c.text)],
      ...rows.map((r) => [r.email, r.name, r.city, r.at, ...columns.map((c) => r.answers.find((a) => a.id === c.id)?.a.join(", "))]),
    ],
    "survey",
  );
}
