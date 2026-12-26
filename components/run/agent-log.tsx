"use client";

import ThoughtLine from "@/components/reactbits/ThoughtLine";
import { Label } from "@/components/ui";
import type { RunState } from "@/lib/client/use-run";
import type { TraceStep } from "@/lib/schema";

const LATEST = 5;

/** One step: who decided it, which tool, why, and what came back. */
export function StepRow({ step }: { step: TraceStep }) {
  return (
    <li className="mono grid gap-1 border-b py-3" style={{ animation: "arrive 0.3s ease-out" }}>
      <div className="flex flex-wrap justify-between gap-x-4">
        <span><Who by={step.decidedBy} /> {step.tool}</span>
        <span className="text-ink-2">{step.status !== "ok" && `${step.status} · `}{step.ms < 1000 ? `${step.ms} ms` : `${(step.ms / 1000).toFixed(1)} s`}{step.tokens ? ` · ${step.tokens.toLocaleString("en-IN")} tokens` : ""}</span>
      </div>
      {step.why && <div>{step.why}</div>}
      <div className="text-ink-2">{step.input} → {step.output}</div>
    </li>
  );
}

const Who = ({ by }: { by: TraceStep["decidedBy"] }) => <span className={by === "agent" ? "bg-ink px-1 text-bg" : "border px-1"}>{by}</span>;

/** The agent's decisions as it makes them. The full list stays in the Agent trace tab. */
export function AgentLog({ run }: { run: RunState }) {
  if (!run.trace.length && !run.doing) return null;
  return (
    <section aria-label="What the agent is doing">
      <Label>What the agent is doing</Label>
      <ol className="mt-2 border-t">
        {run.trace.slice(-LATEST).map((step) => <StepRow key={step.id} step={step} />)}
        {run.doing && (
          <li className="mono flex flex-wrap items-center gap-x-2 border-b py-3">
            <Who by={run.doing.decidedBy} /> {run.doing.tool}
            <ThoughtLine key={run.doing.tool} label={run.doing.why ?? "Working"} glyph="dot" collapsible={false} fontSize={14} />
          </li>
        )}
      </ol>
    </section>
  );
}
