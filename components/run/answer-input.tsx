"use client";

import { useState } from "react";
import RubberSegment from "@/components/reactbits/RubberSegment";
import type { BusinessFacts, Question } from "@/lib/schema";
import { formatInr } from "@/lib/rules/normalize-inr";

const UNITS = { "₹": 1, lakh: 100_000, crore: 10_000_000 } as const;
type Unit = keyof typeof UNITS;
type Props = { question: Pick<Question, "field" | "inputType" | "choices" | "years" | "prompt">; facts: BusinessFacts; onAnswer: (value: unknown) => void };

/** An input fitted to the kind of answer. Choices save on click; the rest have a Save button. */
export function AnswerInput(props: Props) {
  switch (props.question.inputType) {
    case "boolean": return <Buttons lead choices={[["Yes", true], ["No", false]]} onAnswer={props.onAnswer} />;
    case "choice": return <Buttons choices={(props.question.choices ?? []).map(({ value, label }) => [label, value])} onAnswer={props.onAnswer} />;
    case "number": return <Single {...props} type="number" label="Years" />;
    case "date": return <Single {...props} type="date" label="Date" />;
    case "inr": return <Money {...props} />;
    case "turnover_years": return <Turnover {...props} />;
    case "works": return <Works {...props} />;
  }
}

function Buttons({ choices, onAnswer, lead }: { lead?: boolean; choices: [string, unknown][]; onAnswer: (value: unknown) => void }) {
  return <div className={`grid gap-2 sm:flex sm:flex-wrap ${lead ? "grid-cols-2" : ""}`}>{choices.map(([label, value], i) => <button key={label} type="button" className={`btn sm:min-w-24 ${lead && i === 0 ? "btn-primary" : ""}`} onClick={() => onAnswer(value)}>{label}</button>)}</div>;
}

function Single({ question, type, label, onAnswer }: Props & { type: "number" | "date"; label: string }) {
  const [value, setValue] = useState("");
  const valid = type === "date" ? /^\d{4}-\d{2}-\d{2}$/.test(value) : value !== "" && Number(value) >= 0 && Number(value) <= 100;
  return (
    <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); if (valid) onAnswer(type === "date" ? value : Number(value)); }}>
      <input className="field w-40" type={type} inputMode={type === "number" ? "decimal" : undefined} min={type === "number" ? 0 : undefined} max={type === "date" ? new Date().toISOString().slice(0, 10) : 100} step="any" value={value} onChange={(event) => setValue(event.target.value)} aria-label={`${label}: ${question.prompt}`} />
      <button className="btn btn-primary" disabled={!valid}>Save</button>
    </form>
  );
}

const SEGMENT = { trackColor: "var(--bg)", thumbColor: "var(--ink)", textColor: "var(--ink)", activeTextColor: "var(--bg)", size: "lg", radius: 3, inset: 3 } as const;

function UnitPicker({ unit, onChange, label }: { unit: Unit; onChange: (unit: Unit) => void; label: string }) {
  return <RubberSegment {...SEGMENT} items={Object.keys(UNITS)} value={unit} onChange={(value) => onChange(value as Unit)} aria-label={label} className="shrink-0" />;
}

const toRupees = (value: string, unit: Unit) => (value.trim() === "" || !Number.isFinite(Number(value)) ? undefined : Math.round(Number(value) * UNITS[unit]));

function Money({ question, onAnswer }: Props) {
  const [value, setValue] = useState("");
  const [unit, setUnit] = useState<Unit>("lakh");
  const rupees = toRupees(value, unit);
  return (
    <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); if (rupees !== undefined) onAnswer(rupees); }}>
      <input className="field w-28 min-w-0 flex-1 sm:max-w-40" inputMode="decimal" value={value} onChange={(event) => setValue(event.target.value)} aria-label={question.prompt} />
      <UnitPicker unit={unit} onChange={setUnit} label="Unit" />
      <button className="btn btn-primary" disabled={rupees === undefined}>Save</button>
      {rupees !== undefined && <span className="text-sm text-ink-2">{formatInr(rupees)}</span>}
    </form>
  );
}

function Turnover({ question, facts, onAnswer }: Props) {
  const years = question.years ?? [];
  const known = new Map(facts.turnover?.map((year) => [year.fy, year]));
  const [rows, setRows] = useState(() => years.map((fy) => {
    const old = known.get(fy);
    return { fy, value: old && !old.notStarted ? String(old.amountInr / UNITS.lakh) : "", notStarted: old?.notStarted ?? false, unit: "lakh" as Unit };
  }));
  const [audited, setAudited] = useState(true);
  const update = (fy: string, change: Partial<(typeof rows)[number]>) => setRows(rows.map((row) => (row.fy === fy ? { ...row, ...change } : row)));
  // Each year keeps its own unit, so changing one never rescales a figure already entered. Empty rows follow along.
  const setUnit = (fy: string, unit: Unit) => setRows(rows.map((row) => (row.fy === fy || row.value === "" ? { ...row, unit } : row)));
  const parsed = rows.map((row) => ({ fy: row.fy, amountInr: row.notStarted ? 0 : toRupees(row.value, row.unit), audited, ...(row.notStarted ? { notStarted: true } : {}) }));
  const complete = parsed.every((row) => row.amountInr !== undefined && row.amountInr >= 0);
  return (
    <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); if (complete) onAnswer(parsed); }}>
      {rows.map((row) => (
        <fieldset key={row.fy} className="border-b pb-3">
          <legend className="sr-only">Turnover in {row.fy}</legend>
          <div className="flex min-h-9 items-center justify-between gap-3">
            <span aria-hidden className="font-medium">{row.fy}{!row.notStarted && toRupees(row.value, row.unit) !== undefined && <span className="font-normal text-ink-2"> · {formatInr(toRupees(row.value, row.unit)!)}</span>}</span>
            <label className="tap flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--ink)]" checked={row.notStarted} onChange={(event) => update(row.fy, { notStarted: event.target.checked })} />Hadn&apos;t started</label>
          </div>
          {!row.notStarted && (
            <div className="flex gap-2">
              <input className="field w-full min-w-0 sm:max-w-40" inputMode="decimal" value={row.value} onChange={(event) => update(row.fy, { value: event.target.value })} aria-label={`Turnover in ${row.fy}`} />
              <UnitPicker unit={row.unit} onChange={(unit) => setUnit(row.fy, unit)} label={`Unit for ${row.fy}`} />
            </div>
          )}
        </fieldset>
      ))}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <label className="tap flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--ink)]" checked={audited} onChange={(event) => setAudited(event.target.checked)} />Audited figures</label>
        <button className="btn btn-primary" disabled={!complete}>Save</button>
      </div>
    </form>
  );
}

type Work = NonNullable<BusinessFacts["pastWorks"]>[number];
const BLANK = { title: "", client: "", value: "", completedOn: "", clientType: "govt" as Work["clientType"] };

function Works({ facts, onAnswer }: Props) {
  const [works, setWorks] = useState<Work[]>(facts.pastWorks ?? []);
  const [draft, setDraft] = useState(BLANK);
  const [unit, setUnit] = useState<Unit>("lakh");
  const valueInr = toRupees(draft.value, unit);
  const ready = draft.title.trim() !== "" && valueInr !== undefined && valueInr >= 0 && draft.completedOn !== "";
  const started = [draft.title, draft.client, draft.value, draft.completedOn].some((text) => text.trim() !== "");
  const unfinished = started && !ready;
  const current: Work[] = ready ? [...works, { title: draft.title.trim(), client: draft.client.trim(), valueInr, completedOn: draft.completedOn, clientType: draft.clientType }] : works;
  const set = (change: Partial<typeof BLANK>) => setDraft({ ...draft, ...change });
  return (
    <form className="grid gap-2" onSubmit={(event) => { event.preventDefault(); if (!unfinished) onAnswer(current); }}>
      {works.map((work, i) => (
        <div key={i} className="flex items-center justify-between gap-2 border-b py-1 text-sm">
          <span>{work.title}, {formatInr(work.valueInr)}, {work.completedOn}</span>
          <button type="button" className="link" onClick={() => setWorks(works.filter((_, at) => at !== i))}>Remove</button>
        </div>
      ))}
      <input className="field" placeholder="What was the work?" aria-label="Work title" maxLength={200} value={draft.title} onChange={(event) => set({ title: event.target.value })} />
      <div className="flex flex-wrap gap-2">
        <input className="field min-w-32 flex-1" placeholder="Client" aria-label="Client" maxLength={200} value={draft.client} onChange={(event) => set({ client: event.target.value })} />
        <select className="field" aria-label="Type of client" value={draft.clientType} onChange={(event) => set({ clientType: event.target.value as Work["clientType"] })}><option value="govt">Government</option><option value="psu">PSU</option><option value="private">Private</option></select>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className="field w-24 min-w-0 flex-1" placeholder="Value" aria-label="Value" inputMode="decimal" value={draft.value} onChange={(event) => set({ value: event.target.value })} />
        <UnitPicker unit={unit} onChange={setUnit} label="Unit" />
        </div>
      <label className="flex items-center justify-between gap-3 text-sm sm:justify-start">Completed on <input className="field" type="date" value={draft.completedOn} onChange={(event) => set({ completedOn: event.target.value })} /></label>
      <div className="flex flex-wrap gap-2">
        <button className="btn btn-primary" disabled={unfinished}>{unfinished ? "Add the title, value and date" : current.length ? `Save ${current.length} work${current.length > 1 ? "s" : ""}` : "I have none"}</button>
        <button type="button" className="btn" disabled={!ready} onClick={() => { setWorks(current); setDraft(BLANK); }}>Add another</button>
      </div>
      <p className="text-sm text-ink-2">The model reads the titles to judge whether the work is similar. They aren&apos;t stored on our server.</p>
    </form>
  );
}
