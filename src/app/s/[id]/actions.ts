"use server";

import { builderBase } from "@/app/connections/origin";
import { takeAnswers } from "@/lib/surveys/answer";
import type { Sent } from "@/lib/surveys/survey";

// A fan's answers, sent from the page their email opened.
export async function answerSurvey(survey: string, message: string, given: Record<string, string[]>): Promise<Sent> {
  return takeAnswers(survey, message, given, await builderBase());
}
