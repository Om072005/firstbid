"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { postJson } from "@/lib/client/api";
import { useRun } from "@/lib/client/use-run";
import { rememberTender } from "@/lib/client/recent";
import { useLayers } from "@/lib/client/use-layers";
import { useStored } from "@/lib/client/use-stored";
import { isWide, useWide } from "@/lib/client/use-wide";
import { describeFact } from "@/lib/fact-text";
import { applyAnswer, EMPTY_FACTS } from "@/lib/facts";
import { judgementKey } from "@/lib/rules/evaluate";
import { VERDICT_WORDS, verdictHeadline } from "@/lib/headline";
import { closingTime } from "@/lib/rules/deadlines";
import { evaluate } from "@/lib/rules/evaluation";
import type { Sample } from "@/lib/sample-list";
import { BusinessFactsSchema, type Evaluation, type Extraction, type Judgements, JudgementsSchema, type Question, type Warning } from "@/lib/schema";
import { Crosshair, Label, ThemeToggle } from "@/components/ui";
import { AgentLog } from "./agent-log";
import { ChatDrawer } from "./chat-drawer";
import { PageChip, ProofContext, type Proof } from "./context";
import { NextStep } from "./next-step";
import { ProofPanel } from "./proof-panel";
import { ProofSheet } from "./proof-sheet";
import { type LastAnswer, LotPicker, QuestionCards } from "./question-cards";
import { Report } from "./report";
import { RulesTable } from "./rules-table";
import { DetailTabs } from "./tabs";
import { Timeline } from "./timeline";
import { Blockers, Reminder, Score, VerdictBlock } from "./verdict";

const LotSchema = z.string();
const NO_JUDGEMENTS: Judgements = {};

export function RunView({ hash, sample }: { hash: string; sample?: Sample }) {
  const run = useRun(hash);
  const wide = useWide();
  const { layers, open, close } = useLayers();
  const [proof, setProof] = useState<Proof>();
  const [seen, setSeen] = useState(false);
  const showPage = useCallback(() => {
    if (isWide()) return;
    setSeen(true);
    open("document");
  }, [open]);
  const show = useCallback((next: Proof) => {
    setProof(next);
    showPage();
  }, [showPage]);
  const context = useMemo(() => ({ proof, show, pageLabels: run.meta?.pageLabels ?? {} }), [proof, show, run.meta]);
  // Facts for a sample's made-up seller are kept apart from the user's own.
  const factsKey = sample ? `sample-facts:${sample.slug}` : "facts";
  const reading = run.phase !== "ready" && run.phase !== "error";

  return (
    <ProofContext.Provider value={context}>
      <header className="gutter sticky top-0 z-30 flex min-h-14 items-center justify-between gap-4 border-b bg-bg">
        <div className="flex min-w-0 items-center gap-4"><Link href="/" className="tap inline-flex shrink-0 items-center font-display text-lg font-semibold tracking-tight">FirstBid</Link><span className="truncate text-sm text-ink-2">{sample?.title ?? run.meta?.title ?? "Reading your tender"}</span></div>
        <nav className="no-print flex shrink-0 items-center gap-4 text-sm" aria-label="Main">
          {!sample && <Link className="link tap hidden items-center sm:inline-flex" href="/facts">Your facts</Link>}
          {run.extraction && <button type="button" className="btn hidden lg:inline-flex" onClick={() => open("chat")}>Ask a question</button>}
          <ThemeToggle />
        </nav>
      </header>
      <main className="relative mx-auto grid max-w-[1600px] lg:grid-cols-2">
        <Crosshair className="left-1/2 top-24 z-10 hidden lg:block" />
        <div className="min-w-0 pb-[calc(72px+env(safe-area-inset-bottom))] lg:border-r lg:pb-0">
          <div className="gutter border-b py-3"><Timeline run={run} /></div>
          <div className="gutter grid grid-cols-[minmax(0,1fr)] gap-8 pb-10 pt-6">
            {run.phase === "error" && <ErrorCard message={run.error!.message} onRetry={run.error!.retryable ? run.retry : undefined} />}
            {run.extraction ? <Results extraction={run.extraction} factsKey={factsKey} sample={sample} chat={layers.includes("chat")} onCloseChat={close} /> : reading && <><AgentLog run={run} /><Streaming run={run} /></>}
          </div>
        </div>
        <ProofSheet open={layers.includes("document")} wide={wide} onClose={close}>
          {(wide || seen) && <ProofPanel hash={hash} sampleUrl={sample && `/samples/${sample.slug}.pdf`} pageCount={run.meta?.pageCount} reading={reading} onClose={wide ? undefined : close} />}
        </ProofSheet>
      </main>
      <nav aria-label="Actions" className="no-print fixed inset-x-0 bottom-0 z-30 border-t bg-bg pb-[env(safe-area-inset-bottom)] lg:hidden">
        <div className="gutter mx-auto flex max-w-2xl gap-2 py-2">
          <button type="button" className="btn flex-1" onClick={showPage}>See the tender</button>
          <button type="button" className="btn flex-1" disabled={!run.extraction} onClick={() => open("chat")}>Ask a question</button>
        </div>
      </nav>
    </ProofContext.Provider>
  );
}

function Streaming({ run }: { run: ReturnType<typeof useRun> }) {
  return (
    <section aria-label="Rules found so far">
      <Label>{run.requirements.length ? `${run.requirements.length} rules so far` : "Rules appear here as the agent finds them"}</Label>
      <ul className="mt-2 border-t">
        {run.requirements.map((item) => <li key={item.id} className="flex min-h-11 items-center justify-between gap-4 border-b py-2" style={{ animation: "arrive 0.3s ease-out" }}><span>{item.summary}</span>{item.pages[0] && <PageChip page={item.pages[0]} quote={item.quote} label={item.summary} />}</li>)}
        {[72, 58, 66].map((width) => <li key={width} className="flex h-10 items-center border-b"><span className="skeleton skeleton-scan h-3" style={{ width: `${width}%` }} /></li>)}
      </ul>
    </section>
  );
}

const ErrorCard = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <div role="alert" className="on-black flex flex-wrap items-center justify-between gap-4 bg-panel p-4 text-on-panel">
    <p>{message}</p>{onRetry ? <button type="button" className="btn" onClick={onRetry}>Try again</button> : <Link className="btn" href="/">Start again ↗</Link>}
  </div>
);

type ResultsProps = { extraction: Extraction; factsKey: string; sample?: Sample; chat: boolean; onCloseChat: () => void };

/** The verdict is computed here, in the browser, on every answer. The server is asked only about similar work. */
function Results({ extraction, factsKey, sample, chat, onCloseChat }: ResultsProps) {
  const hash = extraction.fileHash;
  const [facts, setFacts] = useStored(factsKey, BusinessFactsSchema, sample?.facts ?? EMPTY_FACTS);
  const [lotId, setLotId] = useStored(`lot:${hash}`, LotSchema, "");
  const [judgements, setJudgements] = useStored(`judgements:${hash}`, JudgementsSchema, NO_JUDGEMENTS);
  const evaluation = useMemo(() => evaluate({ extraction, facts, lotId, judgements }), [extraction, facts, lotId, judgements]);
  const onAnswer = useCallback((field: string, value: unknown) => setFacts(applyAnswer(facts, field, value)), [facts, setFacts]);

  const [last, setLast] = useState<LastAnswer>();
  const onQuestion = (question: Question, value: unknown) => {
    const next = applyAnswer(facts, question.field, value);
    setFacts(next);
    setLast({ prompt: question.prompt, said: describeFact(question.field, next), undo: () => { setFacts(facts); setLast(undefined); } });
  };

  // Samples aren't the seller's own tenders, so they stay out of the list on the home page.
  const verdictWords = VERDICT_WORDS[evaluation.verdict];
  const isSample = sample !== undefined;
  useEffect(() => {
    if (!isSample) rememberTender({ hash, title: extraction.meta.title, verdict: verdictWords, closesAt: closingTime(extraction.meta) });
  }, [hash, isSample, extraction.meta, verdictWords]);

  const asked = useRef("");
  useEffect(() => {
    const open = extraction.requirements.flatMap(({ rule }) => (rule.kind === "similar_works" ? (facts.pastWorks ?? []).map((work) => judgementKey(rule.similarDefinition, work.title)) : [])).filter((key) => !judgements[key]);
    const signature = open.sort().join();
    if (!open.length || asked.current === signature) return;
    asked.current = signature;
    postJson("/api/recheck", { hash, facts: { pastWorks: facts.pastWorks, answeredAt: {} }, judgements })
      .then((response) => response.json() as Promise<{ judgements: Judgements }>)
      .then((body) => { if (Object.keys(body.judgements).length > Object.keys(judgements).length) setJudgements(body.judgements); })
      .catch((error: Error) => console.warn("similar work not judged", error.message));
  }, [extraction, facts.pastWorks, hash, judgements, setJudgements]);

  const { lots } = extraction.meta;
  return (
    <>
      {sample && (
        <div className="-mb-2 flex items-center justify-between gap-4 text-sm">
          <span><span className="text-ink-2">You are:</span> {sample.seller}</span>
          <button type="button" className="link tap shrink-0 self-start text-right" onClick={() => { setFacts(sample.facts); setLast(undefined); }}>Start over</button>
        </div>
      )}
      <VerdictBlock extraction={extraction} evaluation={evaluation} />
      {lots.length > 1 && <LotPicker lots={lots} value={evaluation.lotId} onPick={setLotId} />}
      {(evaluation.questions.length > 0 || last) && <div className="no-print"><QuestionCards questions={evaluation.questions} facts={facts} last={last} onAnswer={onQuestion} /></div>}
      {evaluation.questions.length === 0 && !evaluation.needsLot && <NextStep evaluation={evaluation} title={extraction.meta.title} />}
      <Reminder extraction={extraction} evaluation={evaluation} />
      <Score evaluation={evaluation} />
      <Notices warnings={extraction.warnings} />
      <Blockers extraction={extraction} evaluation={evaluation} />
      {evaluation.verdict === "no_criteria_found"
        ? <p>We couldn&apos;t find eligibility criteria in this file. They may be in a separate annexure or on the portal page.</p>
        : <RulesTable extraction={extraction} assessments={evaluation.assessments} confirmed={facts.confirmed ?? []} onConfirm={(key) => setFacts({ ...facts, confirmed: [...(facts.confirmed ?? []), key] })} />}
      <DetailTabs extraction={extraction} evaluation={evaluation} facts={facts} onAnswer={onAnswer} />
      <Report extraction={extraction} evaluation={evaluation} facts={facts} seller={sample?.seller} />
      {chat && <ChatDrawer hash={hash} facts={facts} lotId={evaluation.lotId} headline={headline(evaluation)} onAnswer={(field, value) => { onAnswer(field, value); setLast(undefined); }} onClose={onCloseChat} />}
    </>
  );
}

function headline(evaluation: Evaluation): string {
  const { lead, punch } = verdictHeadline(evaluation);
  return `${lead} ${punch}`;
}

function Notices({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  const [first, ...rest] = warnings;
  const row = (item: Warning) => <li key={item.code} className="flex gap-2"><span aria-hidden className="mt-1.5 size-2 shrink-0 bg-warn" /><span>{item.message}</span></li>;
  return (
    <section aria-label="Notices" className="border-l-2 border-warn pl-3 text-sm">
      <ul>{row(first)}</ul>
      {rest.length > 0 && <details className="mt-1"><summary className="py-2 text-ink-2">{rest.length} more to know</summary><ul className="mt-1 grid gap-1">{rest.map(row)}</ul></details>}
    </section>
  );
}
