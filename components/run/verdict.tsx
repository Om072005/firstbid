"use client";

import { CalendarClock } from "lucide-react";
import { useState } from "react";
import CountUp from "@/components/reactbits/CountUp";
import { VERDICT_WORDS, verdictHeadline } from "@/lib/headline";
import { saveCalendar } from "@/lib/client/save-calendar";
import { verdictReason } from "@/lib/rules/verdict-reason";
import type { Evaluation, Extraction } from "@/lib/schema";
import { DISCLAIMER, Headline, Label, Stat } from "@/components/ui";
import { PageChip } from "./context";

const TONE: Record<Evaluation["verdict"], string> = { eligible: "bg-ok", eligible_with_gaps: "bg-ok", not_eligible: "bg-bad", cannot_determine: "bg-warn", no_criteria_found: "bg-ink-3" };
const day = (at: string) => new Date(at).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });
/** Stops "2022-23" from breaking across two lines. */
export const keepYears = (text: string) => text.replace(/(\d{4})-(\d{2})\b/g, "$1\u2011$2");
const closingOf = (evaluation: Evaluation) => evaluation.deadlines.find((item) => item.kind === "bid_closing" && item.at);

export function VerdictBlock({ extraction, evaluation }: { extraction: Extraction; evaluation: Evaluation }) {
  const closing = closingOf(evaluation);
  const words = verdictHeadline(evaluation);
  const why = verdictReason(extraction.requirements, evaluation);
  return (
    <section aria-label="Verdict">
      <div className="mb-3 flex flex-wrap items-center gap-x-3 text-sm">
        <span aria-live="polite" className="inline-flex items-center gap-2 font-semibold"><span aria-hidden className={`size-2.5 ${TONE[evaluation.verdict]}`} />{VERDICT_WORDS[evaluation.verdict]}</span>
        {closing && <span className={closing.closed ? "text-bad" : "text-ink-2"}>{closing.closed ? "Closed" : "Closes"} {day(closing.at!)}</span>}
      </div>
      <Headline as="h2" {...words} key={JSON.stringify(words)} />
      {why && <p className="mt-4 max-w-prose text-base">{keepYears(why.text)} {why.page && <PageChip page={why.page} quote={why.quote} label="Why this verdict" />}</p>}
    </section>
  );
}

/** Shown while the bid is still open. */
export function Reminder({ extraction, evaluation }: { extraction: Extraction; evaluation: Evaluation }) {
  const [saved, setSaved] = useState(false);
  const closing = closingOf(evaluation);
  if (!closing || closing.closed) return null;
  const left = closing.daysLeft === undefined || closing.daysLeft < 1 ? "Closes today" : `${closing.daysLeft} ${closing.daysLeft === 1 ? "day" : "days"} left to bid`;
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-y py-2">
      <span className="inline-flex items-center gap-2 font-medium"><CalendarClock aria-hidden className="size-5" />{left}</span>
      <button type="button" className="btn" onClick={() => { saveCalendar(extraction.meta.title, extraction.fileHash, [closing]); setSaved(true); }}>Remind me</button>
      <span role="status" className="w-full text-sm text-ink-2 empty:hidden">{saved && "Open the file to add it to your calendar. It reminds you a day before and three hours before."}</span>
    </div>
  );
}

const Count = ({ to }: { to: number }) => <CountUp to={to} duration={0.5} trigger="load" />;

export function Score({ evaluation }: { evaluation: Evaluation }) {
  const { score } = evaluation;
  const closing = closingOf(evaluation);
  return (
    <section aria-label="Score">
      {evaluation.verdict !== "no_criteria_found" && !evaluation.needsLot && (
        <div className="grid max-w-lg grid-cols-3 gap-4">
          <Stat value={<><Count to={score.met} /> / {score.deciding}</>} label="deciding rules met" note={score.routine ? `+${score.routine} routine` : undefined} />
          <Stat value={<Count to={score.blockers.length} />} label={score.blockers.length === 1 ? "hard blocker" : "hard blockers"} note={score.shortOnPaper ? `${score.shortOnPaper} ${score.shortOnPaper === 1 ? "rule" : "rules"} short on paper` : undefined} />
          {closing && <Stat value={closing.closed ? "Closed" : <Count to={closing.daysLeft ?? 0} />} label={closing.closed ? day(closing.at!) : closing.daysLeft === 1 ? "day to closing" : "days to closing"} />}
        </div>
      )}
      <p className="mt-4 text-sm text-ink-2">{DISCLAIMER}</p>
    </section>
  );
}

/** One card per blocker: what the tender says, what you have, what would fix it. */
export function Blockers({ extraction, evaluation }: { extraction: Extraction; evaluation: Evaluation }) {
  if (!evaluation.score.blockers.length) return null;
  return (
    <section aria-label="Blockers">
      <Label>What blocks you</Label>
      <div className="mt-2 grid gap-px border bg-rule">
        {evaluation.score.blockers.map((id) => {
          const requirement = extraction.requirements.find((item) => item.id === id)!;
          const assessment = evaluation.assessments.find((item) => item.requirementId === id)!;
          return (
            <article key={id} className="bg-surface p-4">
              <h3 className="flex items-start justify-between gap-3 font-semibold"><span className="flex gap-2"><span aria-hidden className="mt-1.5 size-2 shrink-0 bg-bad" />{requirement.summary}</span>{requirement.pages[0] && <PageChip page={requirement.pages[0]} quote={requirement.quote} label={requirement.summary} />}</h3>
              <p className="mt-1">{assessment.reason}</p>
              {assessment.fix && <p className="mt-1 text-ink-2">{assessment.fix}</p>}
              {requirement.exemptions.length > 0 && <p className="mt-1 text-ink-2">Only {requirement.exemptions.map((item) => (item.who === "mse" ? "micro and small enterprises" : "startups")).join(" and ")} are exempt here.</p>}
            </article>
          );
        })}
      </div>
    </section>
  );
}
