"use client";

import { useState } from "react";
import SpringCheck from "@/components/reactbits/SpringCheck";
import { draftCoverLetter, findPlaceholders } from "@/lib/cover-letter";
import { buildCalendar } from "@/lib/ics";
import type { BusinessFacts, ChecklistItem, Evaluation, Extraction, TraceStep } from "@/lib/schema";
import { PageChip } from "./context";

const TABS = ["Checklist", "Deadlines", "Cover letter", "Agent trace"] as const;
type Props = { extraction: Extraction; evaluation: Evaluation; facts: BusinessFacts; onAnswer: (field: string, value: unknown) => void };

export function DetailTabs(props: Props) {
  const [tab, setTab] = useState(0);
  const move = (event: React.KeyboardEvent) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = (tab + step + TABS.length) % TABS.length;
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <section id="details" aria-label="Details">
      <div role="tablist" aria-label="Details" className="no-print -mx-4 flex overflow-x-auto border-b px-4 [scrollbar-width:none] sm:mx-0 sm:px-0" onKeyDown={move}>
        {TABS.map((name, i) => <button key={name} id={`tab-${i}`} role="tab" type="button" aria-selected={tab === i} aria-controls="tab-panel" tabIndex={tab === i ? 0 : -1} onClick={() => setTab(i)} className={`tap whitespace-nowrap border-b-2 px-3 py-2 text-sm ${tab === i ? "border-ink font-semibold" : "border-transparent text-ink-2"}`}>{name}</button>)}
      </div>
      <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="pt-4">
        {tab === 0 && <Checklist {...props} />}
        {tab === 1 && <Deadlines {...props} />}
        {tab === 2 && <CoverLetter {...props} />}
        {tab === 3 && <Trace steps={props.extraction.trace} model={props.extraction.model} />}
      </div>
    </section>
  );
}

const STATE: Record<ChecklistItem["state"], string> = { have: "Ready", missing: "Don't have it", unknown: "To collect", expired: "Expired", expires_before_bid: "Expires too soon" };

function Checklist({ evaluation, onAnswer }: Props) {
  const { checklist } = evaluation;
  if (!checklist.length) return <p className="text-ink-2">Answer the questions above and the papers you need will appear here.</p>;
  return (
    <>
      <p className="text-ink-2">{checklist.filter((item) => item.state === "have").length} of {checklist.length} ready. Tick what you have.</p>
      <ul className="mt-2 border-t">
        {checklist.map((item) => {
          const have = item.state === "have";
          return (
            <li key={item.field} className="border-b">
              <div className="flex items-center justify-between gap-4 py-1">
                <SpringCheck label={item.doc} checked={have} onChange={() => onAnswer(item.field, !have)} strike="none" color="var(--ink)" fillColor="var(--ink)" checkColor="var(--bg)" boxSize={22} boxRadius={3} fontSize={16} className="min-w-0 flex-1 !tracking-normal !font-normal" />
                <span className="shrink-0 text-right text-sm text-ink-2 max-sm:max-w-28">{item.note ?? STATE[item.state]}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" className="btn no-print mt-4" onClick={() => window.print()}>Print or save as PDF</button>
    </>
  );
}

const when = (at: string) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });

function Deadlines({ evaluation, extraction }: Props) {
  const { deadlines } = evaluation;
  if (!deadlines.length) return <p className="text-ink-2">We found no dates in this tender. Check the portal for the closing time.</p>;
  const download = () => {
    const url = URL.createObjectURL(new Blob([buildCalendar(extraction.meta.title, extraction.fileHash, deadlines)], { type: "text/calendar" }));
    Object.assign(document.createElement("a"), { href: url, download: "tender-deadlines.ics" }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <>
      <ul className="border-t">
        {deadlines.map((item, i) => (
          <li key={i} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 border-b py-2">
            <span>{item.label} {item.page && <PageChip page={item.page} quote={item.raw} label={item.label} />}</span>
            <span>{item.at ? `${when(item.at)} IST` : item.raw} <span className="text-ink-2">{item.closed ? "· passed" : item.daysLeft !== undefined ? `· ${item.daysLeft} days` : ""}</span></span>
          </li>
        ))}
      </ul>
      {deadlines.some((item) => item.at && !item.closed) && <button type="button" className="btn no-print mt-4" onClick={download}>Add to calendar (.ics)</button>}
    </>
  );
}

function CoverLetter({ extraction, evaluation, facts }: Props) {
  const [text, setText] = useState(() => draftCoverLetter(extraction, evaluation, facts));
  const [copied, setCopied] = useState(false);
  const blanks = [...new Set(findPlaceholders(text))];
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <>
      <p className="text-ink-2">{blanks.length ? `${blanks.length} blank${blanks.length > 1 ? "s" : ""} to fill before you can copy: ${blanks.slice(0, 3).join(", ")}${blanks.length > 3 ? "…" : ""}` : "Ready to copy."}</p>
      <textarea value={text} onChange={(event) => { setText(event.target.value); setCopied(false); }} aria-label="Cover letter" rows={18} className="mt-2 w-full border bg-surface p-4 text-base leading-relaxed" />
      <button type="button" className="btn btn-primary mt-2" disabled={blanks.length > 0} onClick={() => void copy()}>{copied ? "Copied" : "Copy letter"}</button>
    </>
  );
}

function Trace({ steps, model }: { steps: TraceStep[]; model: string }) {
  return (
    <>
      <p className="text-ink-2">Every step behind this result, and who decided it. Read by {model}.</p>
      <ol className="mt-2 border-t">
        {steps.map((step) => (
          <li key={step.id} className="mono grid gap-1 border-b py-3">
            <div className="flex flex-wrap justify-between gap-x-4">
              <span><span className={step.decidedBy === "agent" ? "bg-ink px-1 text-bg" : "border px-1"}>{step.decidedBy}</span> {step.tool}</span>
              <span className="text-ink-2">{step.status !== "ok" && `${step.status} · `}{step.ms < 1000 ? `${step.ms} ms` : `${(step.ms / 1000).toFixed(1)} s`}{step.tokens ? ` · ${step.tokens.toLocaleString("en-IN")} tokens` : ""}</span>
            </div>
            {step.why && <div>{step.why}</div>}
            <div className="text-ink-2">{step.input} → {step.output}</div>
          </li>
        ))}
      </ol>
    </>
  );
}
