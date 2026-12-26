"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { postJson } from "@/lib/client/api";
import { useRun } from "@/lib/client/use-run";
import { useStored } from "@/lib/client/use-stored";
import { applyAnswer, EMPTY_FACTS } from "@/lib/facts";
import { judgementKey } from "@/lib/rules/evaluate";
import { evaluate } from "@/lib/rules/evaluation";
import type { Sample } from "@/lib/sample-list";
import { BusinessFactsSchema, type Extraction, type Judgements, JudgementsSchema, type Warning } from "@/lib/schema";
import { Crosshair, Label, ThemeToggle } from "@/components/ui";
import { ChatDrawer } from "./chat-drawer";
import { PageChip, ProofContext, type Proof } from "./context";
import { ProofPanel } from "./proof-panel";
import { LotPicker, QuestionCards } from "./question-cards";
import { RulesTable } from "./rules-table";
import { DetailTabs } from "./tabs";
import { Timeline } from "./timeline";
import { Blockers, VerdictBlock } from "./verdict";

const LotSchema = z.string();
const NO_JUDGEMENTS: Judgements = {};
type View = "results" | "document";

export function RunView({ hash, sample }: { hash: string; sample?: Sample }) {
  const run = useRun(hash);
  const [proof, setProof] = useState<Proof>();
  const [view, setView] = useState<View>("results");
  const [chat, setChat] = useState(false);
  const show = useCallback((next: Proof) => {
    setProof(next);
    if (next.quote || !window.matchMedia("(min-width: 1024px)").matches) setView("document");
  }, []);
  const context = useMemo(() => ({ proof, show, pageLabels: run.meta?.pageLabels ?? {} }), [proof, show, run.meta]);
  // Facts for a sample's made-up seller are kept apart from the user's own.
  const factsKey = sample ? `sample-facts:${sample.slug}` : "facts";
  const reading = run.phase !== "ready" && run.phase !== "error";

  return (
    <ProofContext.Provider value={context}>
      <header className="sticky top-0 z-30 flex min-h-12 items-center justify-between gap-4 border-b bg-bg px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4"><Link href="/" className="font-display font-semibold tracking-tight">TenderLens</Link><span className="truncate text-[13px] text-ink-2">{run.meta?.title ?? sample?.title ?? "Reading your tender"}</span></div>
        <nav className="no-print flex shrink-0 items-center gap-3 text-[13px]" aria-label="Main">
          {!sample && <Link className="link" href="/facts">Facts</Link>}
          {run.extraction && <button type="button" className="link" onClick={() => setChat(true)}>Chat ↗</button>}
          <ThemeToggle />
        </nav>
      </header>
      <div className="no-print sticky top-12 z-20 grid grid-cols-2 border-b bg-bg lg:hidden" role="group" aria-label="View">
        {(["results", "document"] as const).map((name) => <button key={name} type="button" aria-pressed={view === name} onClick={() => setView(name)} className={`min-h-11 capitalize ${view === name ? "bg-ink text-bg" : ""}`}>{name}</button>)}
      </div>
      <main className="relative mx-auto grid max-w-[1600px] lg:grid-cols-2">
        <Crosshair className="left-1/2 top-24 z-10 hidden lg:block" />
        <div className={`min-w-0 lg:block lg:border-r ${view === "document" ? "hidden" : ""}`}>
          <div className="border-b p-4 sm:px-6"><Timeline run={run} /></div>
          <div className="grid gap-10 p-4 sm:p-6">
            {run.phase === "error" && <ErrorCard message={run.error!.message} onRetry={run.error!.retryable ? run.retry : undefined} />}
            {run.extraction ? <Results extraction={run.extraction} factsKey={factsKey} sample={sample} chat={chat} onCloseChat={() => setChat(false)} /> : reading && <Streaming run={run} />}
          </div>
        </div>
        <div className={`no-print lg:block ${view === "results" ? "hidden" : ""}`}>
          <div className="sticky top-12 h-[calc(100dvh-92px)] lg:h-[calc(100dvh-48px)] lg:p-4">
            <ProofPanel hash={hash} sampleUrl={sample && `/samples/${sample.slug}.pdf`} pageCount={run.meta?.pageCount} reading={reading} />
          </div>
        </div>
      </main>
    </ProofContext.Provider>
  );
}

function Streaming({ run }: { run: ReturnType<typeof useRun> }) {
  return (
    <section aria-label="Rules found so far">
      <Label>{run.requirements.length ? `${run.requirements.length} rules so far` : "Rules appear here as the agent finds them"}</Label>
      <ul className="mt-2 border-t">
        {run.requirements.map((item) => <li key={item.id} className="flex min-h-10 items-center justify-between gap-4 border-b py-2"><span>{item.summary}</span>{item.pages[0] && <PageChip page={item.pages[0]} quote={item.quote} label={item.summary} />}</li>)}
        {[72, 58, 66].map((width) => <li key={width} className="flex h-10 items-center border-b"><span className="skeleton h-3" style={{ width: `${width}%` }} /></li>)}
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
        <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4 text-[13px]">
          <span><span className="text-ink-2">Sample. You are:</span> {sample.seller}</span>
          <button type="button" className="link" onClick={() => setFacts(sample.facts)}>Start over</button>
        </div>
      )}
      <Notices warnings={extraction.warnings} />
      <VerdictBlock evaluation={evaluation} />
      {lots.length > 1 && <LotPicker lots={lots} value={evaluation.lotId} onPick={setLotId} />}
      {evaluation.questions.length > 0 && <div className="no-print"><QuestionCards questions={evaluation.questions} facts={facts} onAnswer={onAnswer} /></div>}
      <Blockers extraction={extraction} evaluation={evaluation} />
      {evaluation.verdict === "no_criteria_found"
        ? <p>We couldn&apos;t find eligibility criteria in this file. They may be in a separate annexure or on the portal page.</p>
        : <RulesTable extraction={extraction} assessments={evaluation.assessments} confirmed={facts.confirmed ?? []} onConfirm={(key) => setFacts({ ...facts, confirmed: [...(facts.confirmed ?? []), key] })} />}
      <DetailTabs extraction={extraction} evaluation={evaluation} facts={facts} onAnswer={onAnswer} />
      {chat && <ChatDrawer hash={hash} facts={facts} lotId={evaluation.lotId} onClose={onCloseChat} />}
    </>
  );
}

function Notices({ warnings }: { warnings: Warning[] }) {
  if (!warnings.length) return null;
  const [first, ...rest] = warnings;
  const row = (item: Warning) => <li key={item.code} className="flex gap-2"><span aria-hidden className="mt-1.5 size-2 shrink-0 bg-warn" /><span>{item.message}</span></li>;
  return (
    <section aria-label="Notices" className="border-l-2 border-warn pl-3 text-[13px]">
      <ul>{row(first)}</ul>
      {rest.length > 0 && <details className="mt-1"><summary className="text-ink-2">{rest.length} more to know</summary><ul className="mt-1 grid gap-1">{rest.map(row)}</ul></details>}
    </section>
  );
}
