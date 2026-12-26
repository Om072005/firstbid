"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useRef } from "react";
import type { BusinessFacts, Question, TenderMeta } from "@/lib/schema";
import { Label } from "@/components/ui";
import { AnswerInput } from "./answer-input";
import { PageChip } from "./context";

export type LastAnswer = { prompt: string; said: string; undo: () => void };
type Props = { questions: Question[]; facts: BusinessFacts; last?: LastAnswer; onAnswer: (question: Question, value: unknown) => void };

/** Where a first-time seller finds the answer. */
const WHERE: Record<string, string> = {
  msme: "It's printed on your Udyam certificate as “Type of Enterprise”.",
  startupRecognised: "You'd have a recognition certificate with a DIPP number.",
  turnover: "It's in your balance sheets or income tax returns.",
  netWorthInr: "Your chartered accountant can tell you. It's what the business owns minus what it owes.",
};

/** The next question in full, and what follows it. Each answer replans the rest. */
export function QuestionCards({ questions, facts, last, onAnswer }: Props) {
  const [first, ...rest] = questions;
  const heading = useRef<HTMLHeadingElement>(null);
  const answered = useRef(false);

  // The buttons just pressed are gone, so hand focus to the next question instead of dropping it.
  useEffect(() => {
    if (answered.current) heading.current?.focus({ preventScroll: true });
    answered.current = false;
  }, [first?.id]);

  const answer = (value: unknown) => {
    answered.current = true;
    onAnswer(first, value);
  };
  return (
    <div aria-live="polite">
      <AnimatePresence mode="popLayout" initial={false}>
        {first && (
          <motion.section key={first.id} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -24 }} transition={{ duration: 0.2 }} className="border border-ink bg-surface p-5" aria-label="Question from the agent">
            <Label>{questions.length === 1 ? "Last question" : `${questions.length} questions left`}</Label>
            <h2 ref={heading} tabIndex={-1} className="mt-2 text-xl font-semibold leading-snug outline-none">{first.prompt}</h2>
            <p className="mt-1 text-ink-2">{first.why} {first.pages[0] && <PageChip page={first.pages[0]} quote={first.quote} label="Why I'm asking" />}</p>
            <div className="mt-4"><AnswerInput question={first} facts={facts} onAnswer={answer} /></div>
            <button type="button" className="link tap mt-2 text-left text-sm" onClick={() => answer(undefined)}>I don&apos;t know</button>
            {WHERE[first.field] && <p className="mt-1 text-sm text-ink-2">{WHERE[first.field]}</p>}
          </motion.section>
        )}
      </AnimatePresence>
      {last && (
        <p className="flex min-h-11 items-center justify-between gap-4 border-b px-1 text-sm">
          <span className="line-clamp-2"><span className="font-medium">{last.said}.</span> <span className="text-ink-2">{last.prompt}</span></span>
          <button type="button" className="link tap shrink-0" onClick={last.undo}>Undo</button>
        </p>
      )}
      {rest.length > 0 && (
        <details className="px-1 text-sm"><summary className="flex min-h-11 items-center text-ink-2">See what else it may ask</summary>
          <ul className="grid gap-1 pb-2 text-ink-2">{rest.map((item) => <li key={item.id}>{item.prompt}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

export function LotPicker({ lots, value, onPick }: { lots: TenderMeta["lots"]; value?: string; onPick: (id: string) => void }) {
  return (
    <section className="border bg-surface p-5" aria-label="Choose a lot">
      <Label>Lots</Label>
      <h2 className="mt-2 text-xl font-semibold">{value ? "Checking this lot" : "Which lot do you want to bid for?"}</h2>
      <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap">{lots.map((lot) => <button key={lot.id} type="button" aria-pressed={lot.id === value} className={`btn whitespace-normal py-2 text-left ${lot.id === value ? "btn-primary" : ""}`} onClick={() => onPick(lot.id)}>{lot.title}</button>)}</div>
    </section>
  );
}
