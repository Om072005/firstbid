import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RunView } from "@/components/run/run-view";
import { HashSchema } from "@/lib/schema";
import { SAMPLES } from "@/lib/sample-list";

export const metadata: Metadata = { title: "Your check", robots: { index: false } };

type Props = { params: Promise<{ hash: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function RunPage({ params, searchParams }: Props) {
  const [{ hash }, query] = await Promise.all([params, searchParams]);
  if (!HashSchema.safeParse(hash).success) notFound();
  const sample = query.sample ? SAMPLES.find((item) => item.hash === hash) : undefined;
  return <RunView key={hash} hash={hash} sample={sample} />;
}
