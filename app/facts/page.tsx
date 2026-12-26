import type { Metadata } from "next";
import { FactsView } from "@/components/facts-view";

export const metadata: Metadata = { title: "Your facts" };
export default function FactsPage() {
  return <FactsView />;
}
