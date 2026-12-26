"use client";

import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { ruleKey } from "@/lib/facts";
import type { Assessment, Extraction, Requirement } from "@/lib/schema";
import { Label, StatusMark, type RowStatus } from "@/components/ui";
import { PageChip } from "./context";

type Row = { requirement: Requirement; assessment: Assessment; status: RowStatus };
const FILTERS: [string, (status: RowStatus) => boolean][] = [
  ["All", () => true], ["Not met", (s) => s === "not_met"], ["Missing", (s) => s === "missing_info"], ["Unclear", (s) => s === "unclear"],
  ["Exempt", (s) => s === "met_by_exemption"], ["Met", (s) => s === "met"], ["Check it", (s) => s === "needs_checking"],
];
const DECIDED = { code: "Checked in code", model: "Similarity judged by the model", user: "Based on your answer" };

type Props = { extraction: Extraction; assessments: Assessment[]; confirmed: string[]; onConfirm: (key: string) => void };

export function RulesTable({ extraction, assessments, confirmed, onConfirm }: Props) {
  const [filter, setFilter] = useState(0);
  const byId = new Map(extraction.requirements.map((item) => [item.id, item]));
  const rows = assessments.map((assessment): Row => {
    const requirement = byId.get(assessment.requirementId)!;
    const unchecked = requirement.citation === "unverified" && !confirmed.includes(ruleKey(extraction.fileHash, requirement.id));
    return { requirement, assessment, status: unchecked ? "needs_checking" : assessment.status };
  });
  const shown = rows.filter((row) => FILTERS[filter][1](row.status));
  const isRoutine = (row: Row) => (row.requirement.standard || row.requirement.rule.kind === "document") && row.status !== "not_met" && row.status !== "needs_checking";
  const main = shown.filter((row) => !isRoutine(row));
  const routine = shown.filter(isRoutine);
  const list = (items: Row[]) => <ul>{items.map((row) => <RuleRow key={row.requirement.id} row={row} hash={extraction.fileHash} onConfirm={onConfirm} />)}</ul>;

  return (
    <section aria-label="Rules">
      <div>
        <Label>Rules</Label>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-2 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0" role="group" aria-label="Filter rules">
          {FILTERS.map(([name, test], i) => {
            const count = rows.filter((row) => test(row.status)).length;
            return (i === 0 || count > 0) && <button key={name} type="button" aria-pressed={filter === i} onClick={() => setFilter(i)} className={`tap shrink-0 border px-3 py-1 text-sm ${filter === i ? "border-ink bg-ink text-bg" : "text-ink-2"}`}>{name} {count}</button>;
          })}
        </div>
      </div>
      <div className="mt-2 border-t">
        {list(main)}
        {routine.length > 0 && <details open={main.length === 0}><summary className="flex min-h-12 items-center border-b text-ink-2">{routine.length} routine papers and declarations</summary>{list(routine)}</details>}
        {!shown.length && <p className="py-4 text-ink-2">No rules here.</p>}
      </div>
    </section>
  );
}

function RuleRow({ row: { requirement, assessment, status }, hash, onConfirm }: { row: Row; hash: string; onConfirm: (key: string) => void }) {
  const exemption = assessment.status === "met_by_exemption" || assessment.exemptionPending ? requirement.exemptions[assessment.exemptionIndex ?? 0] : undefined;
  const page = (exemption && assessment.status === "met_by_exemption" ? exemption.pages : requirement.pages)[0];
  const quote = exemption && assessment.status === "met_by_exemption" ? exemption.quote : requirement.quote;
  return (
    <li className="relative border-b" style={{ animation: "flash 0.6s" }}>
      <details className="group">
        <summary className="grid min-h-12 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 py-2.5 sm:grid-cols-[1fr_116px] sm:pr-20">
          <span className="line-clamp-2 group-open:line-clamp-none">{requirement.summary}{!requirement.mandatory && <span className="text-ink-2"> (optional)</span>}</span>
          <span className="flex items-center justify-between gap-2"><StatusMark status={status} /><ChevronDown aria-hidden className="size-4 text-ink-2 transition-transform group-open:rotate-180" /></span>
        </summary>
        <div className="grid gap-3 pb-4 text-sm">
          <p>{assessment.reason} {assessment.evidence && <span className="text-ink-2">{assessment.evidence}</span>}</p>
          {assessment.fix && <p><span className="text-ink-2">Next step: </span>{assessment.fix}</p>}
          <Clause name="The tender says" quote={requirement.quote} pages={requirement.pages} />
          {requirement.resolvedFrom && <Clause name={`Followed “${requirement.resolvedFrom.reference}”`} quote={requirement.resolvedFrom.quote} pages={requirement.resolvedFrom.pages} />}
          {requirement.conflict && <Clause name="It also says" quote={requirement.conflict.quote} pages={requirement.conflict.pages} />}
          {requirement.exemptions.map((item, i) => <Clause key={i} name={`Exemption for ${item.who === "mse" ? "micro and small enterprises" : item.who === "startup" ? "startups" : "some bidders"}`} quote={item.quote} pages={item.pages} />)}
          {status === "needs_checking" ? (
            <div className="border p-3"><p>We couldn&apos;t find this quote on any page, so it doesn&apos;t count yet. Is it in the PDF?</p><button type="button" className="btn mt-2" onClick={() => onConfirm(ruleKey(hash, requirement.id))}>Yes, count it</button></div>
          ) : <p className="text-ink-2">{DECIDED[assessment.decidedBy]}{requirement.citation === "scanned" ? ". The page is a scan, so check the wording yourself." : "."}</p>}
        </div>
      </details>
      {page && <span className="absolute right-0 top-3 hidden sm:block"><PageChip page={page} quote={quote} label={requirement.summary} /></span>}
    </li>
  );
}

const Clause = ({ name, quote, pages }: { name: string; quote: string; pages: number[] }) => (
  <figure>
    <figcaption className="text-ink-2">{name}{pages.map((page) => <PageChip key={page} page={page} quote={quote} label={name} />)}</figcaption>
    <blockquote className="quote mt-1">“{quote}”</blockquote>
  </figure>
);
