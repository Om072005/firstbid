import type { TraceStep } from "@/lib/schema";

type Step = Omit<TraceStep, "id" | "ms" | "status"> & { status?: TraceStep["status"] };

export type Tracer = {
  steps: () => TraceStep[];
  add: (step: Step & { ms: number }) => void;
  /** Times an action and records it, including when it fails. */
  run: <T>(step: Omit<Step, "output" | "tokens">, action: () => Promise<T>, describe: (value: T) => { output: string; tokens?: number; retried?: boolean }) => Promise<T>;
};

export function createTracer(onStep?: (step: TraceStep) => void, startAt = 0): Tracer {
  let steps: TraceStep[] = [];
  const add: Tracer["add"] = ({ status = "ok", ...step }) => {
    const full: TraceStep = { ...step, status, id: `T${String(startAt + steps.length + 1).padStart(2, "0")}`, ms: Math.round(step.ms) };
    steps = [...steps, full];
    onStep?.(full);
  };
  return {
    steps: () => steps,
    add,
    async run(step, action, describe) {
      const started = performance.now();
      try {
        const value = await action();
        const { output, tokens, retried } = describe(value);
        add({ ...step, output, tokens, status: retried ? "retried" : "ok", ms: performance.now() - started });
        return value;
      } catch (error) {
        add({ ...step, output: error instanceof Error ? error.message : "failed", status: "failed", ms: performance.now() - started });
        throw error;
      }
    },
  };
}
