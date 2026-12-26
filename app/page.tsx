import Link from "next/link";
import { Landing } from "@/components/landing";
import { Crosshair, DISCLAIMER, Label, Stat, ThemeToggle } from "@/components/ui";
import { SAMPLES } from "@/lib/sample-list";
import { HeroPanel } from "@/components/hero-panel";
import { Headline } from "@/components/ui";

const STEPS = [
  ["It reads", "Every rule, exemption and deadline in the PDF, following pointers like “as per Annexure-III” to the page that holds the figure."],
  ["It asks", "Only the facts that can change the answer, starting with the one that settles the most rules."],
  ["It proves", "Code, not the model, compares the numbers. Every reason opens the page and frames the clause."],
];

export default function Page() {
  return (
    <main className="mx-auto max-w-[1440px] px-4 sm:px-6">
      <div className="relative grid border-x lg:grid-cols-2">
        <Crosshair className="left-1/2 top-[var(--fold)] hidden lg:block" />
        <section className="order-2 flex flex-col justify-between gap-12 border-t p-5 sm:p-6 lg:order-1 lg:min-h-[400px] lg:border-r lg:border-t-0">
          <div className="hidden font-display text-lg font-semibold tracking-tight lg:block">TenderLens</div>
          <Landing samples={SAMPLES.map(({ hash, title }) => ({ hash, title }))} />
        </section>
        <section className="order-1 flex flex-col justify-between gap-14 p-5 sm:p-6 lg:order-2 lg:min-h-[400px]">
          <div className="flex items-start justify-between gap-6">
            <div><div className="mb-1 font-display text-lg font-semibold tracking-tight lg:hidden">TenderLens</div><Label>Eligibility check for first-time sellers</Label></div>
            <nav className="flex items-center gap-4 text-[13px]" aria-label="Main">
              <a className="link hidden sm:inline" href="#samples">Samples</a>
              <a className="link hidden sm:inline" href="#how">How it works</a>
              <Link className="link" href="/facts">Your facts</Link>
              <ThemeToggle />
            </nav>
          </div>
          <Headline lead="You skipped bids you could have won." punch="Find out in a minute." />
        </section>
        <section className="order-4 flex flex-col justify-end border-t p-5 sm:p-6 lg:order-3 lg:min-h-[320px] lg:border-r">
          <div className="grid grid-cols-3 gap-4">
            <Stat value="1 min" label="to a verdict" /><Stat value="≤ 5" label="questions at a time" /><Stat value="0 forms" label="no sign-up needed" />
          </div>
        </section>
        <section className="order-3 border-t p-5 sm:p-6 lg:order-4"><HeroPanel /></section>
      </div>

      <section id="samples" className="border-x border-t p-5 sm:p-6">
        <Label>Three real tenders, three made-up sellers</Label>
        <div className="mt-6 grid gap-px border bg-rule md:grid-cols-3">
          {SAMPLES.map((sample) => (
            <Link key={sample.hash} href={`/run/${sample.hash}?sample=1`} className="group flex flex-col gap-3 bg-bg p-5 hover:bg-surface">
              <span className="text-[13px] text-ink-2">{sample.buyer}</span>
              <span className="font-display text-2xl font-semibold leading-tight tracking-tight">{sample.title}</span>
              <span className="text-ink-2">{sample.lesson}</span>
              <span className="mono mt-auto border-t pt-3">You are: {sample.seller}</span>
              <span className="text-[13px] font-medium">Open sample ↗</span>
            </Link>
          ))}
        </div>
      </section>

      <section id="how" className="border-x border-t p-5 sm:p-6">
        <Label>How it works</Label>
        <div className="mt-6 grid gap-8 md:grid-cols-3">
          {STEPS.map(([title, text]) => (
            <div key={title}><h2 className="font-display text-2xl font-semibold tracking-tight">{title}</h2><p className="mt-2 max-w-prose text-ink-2">{text}</p></div>
          ))}
        </div>
      </section>
      <footer className="border-x border-t p-5 text-[13px] text-ink-2 sm:px-6">{DISCLAIMER}</footer>
    </main>
  );
}
