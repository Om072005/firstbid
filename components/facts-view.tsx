"use client";

import Link from "next/link";
import { useState } from "react";
import { useStored } from "@/lib/client/use-stored";
import { applyAnswer, clearFact, EMPTY_FACTS } from "@/lib/facts";
import { describeFact, questionFor } from "@/lib/fact-text";
import { BusinessFactsSchema } from "@/lib/schema";
import { AnswerInput } from "@/components/run/answer-input";
import { Headline, Label, ThemeToggle } from "@/components/ui";

export function FactsView() {
  const [facts, setFacts] = useStored("facts", BusinessFactsSchema, EMPTY_FACTS);
  const [editing, setEditing] = useState<string>();
  const fields = Object.keys(facts.answeredAt).sort((a, b) => facts.answeredAt[b].localeCompare(facts.answeredAt[a]));
  return (
    <main className="mx-auto min-h-dvh max-w-4xl px-4 py-4 sm:border-x sm:px-8">
      <div className="flex items-center justify-between"><Link href="/" className="tap inline-flex items-center font-display text-lg font-semibold tracking-tight">TenderLens</Link><ThemeToggle /></div>
      <div className="mt-10 sm:mt-16"><Headline lead="What you've told the agent." punch="It's kept in this browser." /></div>
      {fields.length === 0 ? (
        <div className="mt-10 border-t pt-6"><p>Nothing yet. There is no form to fill: the agent asks when a tender needs to know.</p><Link href="/" className="btn btn-primary mt-4">Check a tender ↗</Link></div>
      ) : (
        <section className="mt-10">
          <div className="flex items-baseline justify-between"><Label>{fields.length} {fields.length === 1 ? "answer" : "answers"}, reused for your next tender</Label><button type="button" className="link tap text-sm" onClick={() => { if (window.confirm("Clear every answer from this browser?")) setFacts(EMPTY_FACTS); }}>Clear all</button></div>
          <ul className="mt-2 border-t">
            {fields.map((field) => {
              const question = questionFor(field, facts);
              return (
                <li key={field} className="border-b py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
                    <div><div className="text-sm text-ink-2">{question.prompt}</div><div className="font-medium">{describeFact(field, facts)}</div></div>
                    <div className="flex items-center gap-4 text-sm">
                      <time className="text-ink-2" dateTime={facts.answeredAt[field]}>{new Date(facts.answeredAt[field]).toLocaleDateString("en-IN", { dateStyle: "medium" })}</time>
                      <button type="button" className="link tap" onClick={() => setEditing(editing === field ? undefined : field)}>{editing === field ? "Cancel" : "Edit"}</button>
                      <button type="button" className="link tap" onClick={() => setFacts(clearFact(facts, field))}>Clear</button>
                    </div>
                  </div>
                  {editing === field && <div className="mt-3 border bg-surface p-4"><AnswerInput question={question} facts={facts} onAnswer={(value) => { setFacts(applyAnswer(facts, field, value)); setEditing(undefined); }} /></div>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
