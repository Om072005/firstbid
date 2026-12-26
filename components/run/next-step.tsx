"use client";

import { useState } from "react";
import { verdictHeadline } from "@/lib/headline";
import type { Evaluation } from "@/lib/schema";
import { Label } from "@/components/ui";

/** What to do once the agent has nothing left to ask. In most small firms somebody else collects the papers, so the list can be sent. */
export function NextStep({ evaluation, title }: { evaluation: Evaluation; title: string }) {
  const [note, setNote] = useState("");
  const papers = evaluation.checklist.filter((item) => item.state !== "have");
  if (!papers.length || evaluation.verdict === "not_eligible") return null;

  const send = async () => {
    const { lead, punch } = verdictHeadline(evaluation);
    const text = [title, `${lead} ${punch}`, "", "Papers to collect:", ...papers.map((item) => `- ${item.doc}`), "", "Checked with TenderLens. Confirm with the tender document."].join("\n");
    try {
      if (navigator.share) await navigator.share({ title: "Papers for the tender", text });
      else {
        await navigator.clipboard.writeText(text);
        setNote("Copied. Paste it into WhatsApp or an email.");
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError") setNote("We couldn't share it. The list is under Checklist below.");
    }
  };
  return (
    <section aria-label="Next step" className="no-print border border-ink bg-surface p-5">
      <Label>No more questions</Label>
      <h2 className="mt-2 text-xl font-semibold leading-snug">Next: get {papers.length} {papers.length === 1 ? "paper" : "papers"} ready.</h2>
      <div className="mt-4 grid gap-2 sm:flex">
        <a className="btn btn-primary" href="#details">See the checklist</a>
        <button type="button" className="btn" onClick={() => void send()}>Send the list to someone</button>
      </div>
      <p role="status" className="mt-2 text-sm text-ink-2 empty:hidden">{note}</p>
    </section>
  );
}
