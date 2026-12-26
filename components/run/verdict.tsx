"use client";

import { VERDICT_WORDS, verdictHeadline } from "@/lib/headline";
import type { Evaluation, Extraction } from "@/lib/schema";
import { DISCLAIMER, Headline, Label, Stat } from "@/components/ui";
import { PageChip } from "./context";

export function VerdictBlock({ evaluation }: { evaluation: Evaluation }) {
  const { score } = evaluation;
  const closing = evaluation.deadlines.find((item) => /clos|end|submission|last/i.test(item.label) && item.at) ?? evaluation.deadlines.find((item) => item.at);
  return (
    <section aria-label="Verdict">
      <p className="mb-3 flex flex-wrap gap-x-3" aria-live="polite"><Label>Verdict</Label><span className="text-[13px] font-semibold">{VERDICT_WORDS[evaluation.verdict]}</span></p>
      <Headline as="h2" {...verdictHeadline(evaluation)} key={JSON.stringify(verdictHeadline(evaluation))} />
      {evaluation.verdict !== "no_criteria_found" && !evaluation.needsLot && (
        <div className="mt-8 grid max-w-lg grid-cols-3 gap-4">
          <Stat value={`${score.met} / ${score.mandatory}`} label="rules met" />
          <Stat value={score.blockers.length} label={score.blockers.length === 1 ? "blocker" : "blockers"} />
          {closing && <Stat value={closing.closed ? "Closed" : closing.daysLeft} label={closing.closed ? new Date(closing.at!).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }) : closing.daysLeft === 1 ? "day to closing" : "days to closing"} />}
        </div>
      )}
      <p className="mt-5 text-[13px] text-ink-2">{DISCLAIMER}</p>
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
