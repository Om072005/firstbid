import Link from "next/link";
import { Landing } from "@/components/landing";
import { Crosshair, DISCLAIMER, Headline, Label, Stat, ThemeToggle } from "@/components/ui";
import { SAMPLES } from "@/lib/sample-list";
import { HeroPanel } from "@/components/hero-panel";
import { RecentTenders } from "@/components/recent-tenders";
import { TurnoverCheck } from "@/components/turnover-check";
import { closingTime } from "@/lib/rules/deadlines";
import type { Extraction } from "@/lib/schema";
import type { TurnoverRule } from "@/lib/turnover-check";
import mumbai from "@/public/samples/mumbai-staffing.json";

/** The turnover rule from the tender in the hero, as the agent read it. */
function heroRule(tender: Extraction): TurnoverRule | undefined {
  const closing = closingTime(tender.meta);
  for (const requirement of tender.requirements) {
    const { rule } = requirement;
    if (closing && rule.kind === "min_amount" && rule.field === "turnover" && rule.amountInr) {
      return { hash: tender.fileHash, closing, requirement, needInr: rule.amountInr, years: rule.years };
    }
  }
}
const TRY_RULE = heroRule(mumbai as unknown as Extraction);

const STEPS = [
  ["It reads", "Every rule, exemption and deadline in the PDF, following pointers like “as per Annexure-III” to the page that holds the figure."],
  ["It asks", "Only the facts that can change the answer, starting with the one that settles the most rules."],
  ["It proves", "Code, not the model, compares the numbers. Every reason opens the page and frames the clause."],
];

export default function Page() {
  return (
    <main className="mx-auto max-w-[1440px] sm:px-6">
      <header className="gutter flex min-h-14 items-center justify-between gap-4 sm:border-x">
        <span className="font-display text-xl font-semibold tracking-tight">TenderLens</span>
        <nav className="flex items-center gap-5 text-sm" aria-label="Main">
          <a className="link hidden sm:inline" href="#samples">Samples</a>
          <a className="link hidden sm:inline" href="#how">How it works</a>
          <Link className="link tap inline-flex items-center whitespace-nowrap" href="/facts">Your facts</Link>
          <ThemeToggle />
        </nav>
      </header>

      <div className="relative grid border-t sm:border-x lg:min-h-[min(700px,calc(100dvh-120px))] lg:grid-cols-2">
        <section className="gutter flex flex-col justify-between gap-8 pb-8 pt-8 sm:pb-10 lg:border-r lg:pt-12">
          <div>
            <Label>For first-time government sellers</Label>
            <div className="mt-4"><Headline lead="You skipped bids you could have won." punch="Find out in a minute." /></div>
          </div>
          <Landing sampleCount={SAMPLES.length} />
        </section>
        <Crosshair className="left-1/2 top-full z-10 hidden lg:block" />
        <section aria-label="What the agent finds"><HeroPanel /></section>
      </div>

      <RecentTenders />
      {TRY_RULE && <TurnoverCheck rule={TRY_RULE} />}

      <section className="gutter grid grid-cols-3 gap-4 border-t py-6 sm:border-x" aria-label="At a glance">
        <Stat value="1 min" label="to a verdict" /><Stat value="≤ 5" label="questions at a time" /><Stat value="0 forms" label="no sign-up needed" />
      </section>

      <section id="samples" className="gutter border-t py-8 sm:border-x">
        <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">No tender at hand? Be one of these sellers.</h2>
        <p className="mt-2 text-ink-2">The tenders are real. The sellers are made up.</p>
        <div className="mt-6 grid gap-px border bg-rule md:grid-cols-3">
          {SAMPLES.map((sample) => (
            <Link key={sample.hash} href={`/run/${sample.hash}?sample=1`} className="group flex flex-col gap-2 bg-bg p-5 transition-colors hover:bg-surface active:bg-surface">
              <span className="font-display text-xl font-semibold leading-tight tracking-tight lg:text-2xl">{sample.seller}</span>
              <span className="text-ink-2">{sample.lesson}</span>
              <span className="mt-auto flex items-end justify-between gap-3 border-t pt-3 text-sm">
                <span><span className="block font-medium">{sample.title}</span><span className="text-ink-2">{sample.buyer}</span></span>
                <span aria-hidden className="text-lg transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5">↗</span>
              </span>
            </Link>
          ))}
        </div>
      </section>

      <section id="how" className="gutter border-t py-8 sm:border-x">
        <h2 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">How it works</h2>
        <div className="mt-6 grid gap-6 md:grid-cols-3 md:gap-8">
          {STEPS.map(([title, text]) => (
            <div key={title} className="border-t border-ink pt-3"><h3 className="text-lg font-semibold">{title}</h3><p className="mt-1 max-w-prose text-ink-2">{text}</p></div>
          ))}
        </div>
      </section>
      <footer className="gutter border-t pb-[max(20px,env(safe-area-inset-bottom))] pt-5 text-sm text-ink-2 sm:border-x">{DISCLAIMER}</footer>
    </main>
  );
}
