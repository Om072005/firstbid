import Link from "next/link";
import { Headline } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 px-6">
      <Headline lead="Nothing here." punch="Start with a tender." />
      <div><Link href="/" className="btn btn-primary">Upload or try a sample ↗</Link></div>
    </main>
  );
}
