"use client";

import type { Stage } from "@/lib/agent/pipeline";
import type { RunState } from "@/lib/client/use-run";
import { Label } from "@/components/ui";

const NAMES: [Stage, string][] = [
  ["inspect", "Inspect the PDF"], ["extract", "Read rules and exemptions"], ["locate", "Find each quote on its page"], ["resolve", "Follow references"],
];
const seconds = (ms?: number) => (ms === undefined ? "" : ms < 1000 ? "<1 s" : `${(ms / 1000).toFixed(1)} s`);

export function Timeline({ run }: { run: RunState & { cancel: () => void } }) {
  if (run.phase === "ready") {
    const rules = run.requirements.length;
    return (
      <p className="mono flex flex-wrap gap-x-3" aria-live="polite">
        <span>■ Read {run.meta?.pageCount} pages, found {rules} rules</span>
        <span className="text-ink-2">{run.live ? "just now" : run.extraction?.promptVersion === "samples" ? "checked by hand" : "from an earlier read"}</span>
      </p>
    );
  }
  return (
    <div aria-live="polite">
      <div className="flex items-center justify-between"><Label>Agent</Label><button type="button" className="link text-[13px]" onClick={run.cancel}>Cancel</button></div>
      <ol className="mono mt-2">
        {(run.phase === "uploading" || run.phase === "loading" || run.phase === "waiting") && (
          <Row mark="+" name={run.phase === "waiting" ? "Waiting for a run already under way" : run.phase === "uploading" ? "Send the PDF" : "Look for an earlier read"} note={run.phase === "uploading" && run.percent ? `${run.percent}%` : "running"} />
        )}
        {run.live && NAMES.map(([stage, name]) => {
          const state = run.stages[stage];
          return <Row key={stage} dim={!state} mark={state?.status === "done" ? "■" : state?.status === "failed" ? "×" : state ? "+" : "·"} name={state?.detail ? `${name}: ${state.detail}` : name} note={state?.status === "running" ? "running" : seconds(state?.ms)} />;
        })}
      </ol>
    </div>
  );
}

const Row = ({ mark, name, note, dim }: { mark: string; name: string; note: string; dim?: boolean }) => (
  <li className={`flex justify-between gap-4 py-0.5 ${dim ? "text-ink-2" : ""}`}><span><span aria-hidden className="inline-block w-5">{mark}</span>{name}</span><span className="text-ink-2">{note}</span></li>
);
