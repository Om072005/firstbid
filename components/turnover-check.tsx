"use client";

import Link from "next/link";
import { useState } from "react";
import RubberSegment from "@/components/reactbits/RubberSegment";
import WakeSlider from "@/components/reactbits/WakeSlider";
import { STATUS } from "@/components/ui";
import { formatInr } from "@/lib/rules/normalize-inr";
import { checkTurnover, FIRST_STEP, TURNOVER_STEPS, type TurnoverRule } from "@/lib/turnover-check";

const SIZES = [{ value: "none", label: "Not registered" }, { value: "small", label: "Micro or small" }];

/** One real rule to play with. The answer comes from the rule engine, not a script. */
export function TurnoverCheck({ rule }: { rule: TurnoverRule }) {
  const [step, setStep] = useState(FIRST_STEP);
  const [size, setSize] = useState("none");
  const amount = TURNOVER_STEPS[step];
  const result = checkTurnover(rule, amount, size === "small");
  return (
    <section aria-label="Try one rule" className="grid border-t sm:border-x lg:grid-cols-2">
      <div className="gutter py-8 lg:border-r">
        <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Try one real rule</h2>
        <p className="mt-2 max-w-prose text-ink-2">The Mumbai bid asks for {formatInr(rule.needInr)} average turnover over {rule.years} years. What&apos;s yours?</p>
        <div className="mt-6 flex items-baseline gap-3"><span className="stat tabular-nums">{formatInr(amount)}</span><span className="text-sm text-ink-2">a year on average</span></div>
        <WakeSlider
          className="mt-2" value={step} onChange={setStep} min={0} max={TURNOVER_STEPS.length - 1} bars={42} height={48} restHeight={16} gap={4}
          fillColor="var(--ink)" trackColor="var(--rule)" formatValue={(value) => formatInr(TURNOVER_STEPS[value])} ariaLabel="Your average yearly turnover"
        />
        <p className="mb-2 mt-6 font-medium">Udyam registration</p>
        <RubberSegment items={SIZES} value={size} onChange={setSize} aria-label="Udyam registration" size="lg" radius={0} inset={3} trackColor="var(--surface)" textColor="var(--ink)" thumbColor="var(--ink)" activeTextColor="var(--bg)" className="w-full border sm:w-auto" />
      </div>
      <div className="gutter flex flex-col gap-5 border-t py-8 lg:border-t-0">
        <div role="status">
          <span className="inline-flex items-center gap-2 text-sm font-semibold"><span aria-hidden className={`size-2.5 ${STATUS[result.status].color}`} />{STATUS[result.status].word}</span>
          <p className="mt-2 font-display text-3xl font-semibold leading-tight tracking-tight sm:text-4xl"><span className="block text-ink-3">{result.lead}</span><span className="block">{result.punch}</span></p>
        </div>
        <figure className="lg:min-h-[8.5rem]">
          <figcaption className="text-sm text-ink-2">The tender says, page {result.page}</figcaption>
          <blockquote className="quote mt-1">“{result.quote}”</blockquote>
        </figure>
        <p className="mt-auto text-ink-2">This is one rule of many. <Link className="link text-ink" href={`/run/${rule.hash}?sample=1`}>See the full check of this tender</Link></p>
      </div>
    </section>
  );
}
