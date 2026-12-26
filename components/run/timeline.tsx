"use client";

import type { Stage } from "@/lib/agent/pipeline";
import type { RunState } from "@/lib/client/use-run";
import StatusMark from "@/components/reactbits/StatusMark";
import { describeRules } from "@/lib/rules/rule-rows";
import ThoughtLine from "@/components/reactbits/ThoughtLine";

const NAMES: [Stage, string][] = [
  ["inspect", "Inspect the PDF"], ["extract", "Read rules and exemptions"], ["locate", "Find each quote on its page"], ["resolve", "Follow references"],
];
const seconds = (ms?: number) => (ms === undefined ? "" : ms < 1000 ? "<1 s" : `${(ms / 1000).toFixed(1)} s`);

export function Timeline({ run }: { run: RunState & { cancel: () => void } }) {
  if (run.phase === "ready") {
    return (
      <p className="flex flex-wrap gap-x-3 text-sm" aria-live="polite">
        <span>Read {run.meta?.pageCount} pages, found {(run.meta?.lots.length ?? 0) > 1 ? `${run.requirements.length} rules across ${run.meta!.lots.length} lots` : describeRules(run.requirements)}</span>
        <span className="text-ink-2">{run.live ? "just now" : run.extraction?.promptVersion === "samples" ? "checked by hand" : "from an earlier read"}</span>
      </p>
    );
  }
  const label = run.phase === "waiting" ? "Joining a run in progress" : run.phase === "uploading" ? "Sending the PDF" : run.phase === "running" ? "Reading your tender" : "Opening the tender";
  return (
    <div>
      <div className="flex min-h-9 items-center justify-between gap-4">
        {run.phase === "error" ? <span className="font-medium">Stopped</span> : <ThoughtLine key="working" label={label} glyph="dot" collapsible={false} fontSize={16} />}
        {run.phase !== "error" && <button type="button" className="link tap text-sm" onClick={run.cancel}>Cancel</button>}
      </div>
      {run.live && (
        <>
          <ol className="mt-1 text-sm" aria-live="polite">
            <Row status={run.phase === "uploading" ? "running" : "done"} progress={run.phase === "uploading" ? run.percent / 100 : undefined} name="Send the PDF" note={run.phase === "uploading" ? `${run.percent}%` : ""} />
            {NAMES.map(([stage, name]) => {
              const state = run.stages[stage];
              return <Row key={stage} status={state?.status ?? "pending"} name={state?.detail ? `${name}: ${state.detail}` : name} note={seconds(state?.ms)} />;
            })}
          </ol>
          {run.phase !== "error" && <p className="mt-2 text-sm text-ink-2">Usually under a minute. Rules appear below as it finds them.</p>}
        </>
      )}
    </div>
  );
}

type RowProps = { status: "pending" | "running" | "done" | "failed"; progress?: number; name: string; note: string };
const Row = ({ status, progress, name, note }: RowProps) => (
  <li className={`flex min-h-8 items-center gap-3 ${status === "pending" ? "text-ink-2" : ""}`}>
    <StatusMark status={status} progress={progress} size={18} doneColor="var(--ok)" errorColor="var(--bad)" />
    <span className="flex-1">{name}</span><span className="tabular-nums text-ink-2">{note}</span>
  </li>
);
