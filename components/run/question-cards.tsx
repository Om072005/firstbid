"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { BusinessFacts, Question, TenderMeta } from "@/lib/schema";
import { Label } from "@/components/ui";
import { AnswerInput } from "./answer-input";
import { PageChip } from "./context";

type Props = { questions: Question[]; facts: BusinessFacts; onAnswer: (field: string, value: unknown) => void };

/** The next question in full, and what follows it. Each answer replans the rest. */
export function QuestionCards({ questions, facts, onAnswer }: Props) {
  const [first, ...rest] = questions;
  return (
    <div aria-live="polite">
      <AnimatePresence mode="wait">
        {first && (
          <motion.section key={first.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="border bg-surface p-5" aria-label="Question from the agent">
            <Label>Question 1 of {questions.length}</Label>
            <h2 className="mt-2 text-lg font-semibold leading-snug">{first.prompt}</h2>
            <p className="mt-1 text-ink-2">{first.why} {first.pages[0] && <PageChip page={first.pages[0]} quote={first.quote} label="Why I'm asking" />}</p>
            <div className="mt-4"><AnswerInput question={first} facts={facts} onAnswer={(value) => onAnswer(first.field, value)} /></div>
            <button type="button" className="link mt-3 text-[13px]" onClick={() => onAnswer(first.field, undefined)}>I don&apos;t know</button>
          </motion.section>
        )}
      </AnimatePresence>
      {rest.length > 0 && (
        <details className="border border-t-0 px-5 py-2 text-[13px]"><summary>Then: {rest.length} more, if still needed</summary>
          <ul className="mt-2 grid gap-1 pb-2 text-ink-2">{rest.map((item) => <li key={item.id}>{item.prompt}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

export function LotPicker({ lots, value, onPick }: { lots: TenderMeta["lots"]; value?: string; onPick: (id: string) => void }) {
  return (
    <section className="border bg-surface p-5" aria-label="Choose a lot">
      <Label>Lots</Label>
      <h2 className="mt-2 text-lg font-semibold">{value ? "Checking this lot" : "Which lot do you want to bid for?"}</h2>
      <div className="mt-3 flex flex-wrap gap-2">{lots.map((lot) => <button key={lot.id} type="button" aria-pressed={lot.id === value} className={`btn ${lot.id === value ? "btn-primary" : ""}`} onClick={() => onPick(lot.id)}>{lot.title}</button>)}</div>
    </section>
  );
}
