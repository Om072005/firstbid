"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Headline } from "@/components/ui";

/** Answers and the PDF live in this browser, so loading the page again picks up where the user was. */
export default function ErrorPage({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6">
      <Headline lead="This page stopped working." punch="Your answers are safe." />
      <p className="text-ink-2">They&apos;re kept in this browser. Reload to carry on.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>Reload</button>
        <Link href="/" className="btn">Start again</Link>
      </div>
    </main>
  );
}
