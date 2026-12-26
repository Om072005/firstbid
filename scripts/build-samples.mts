/** Rebuilds public/samples. Default: hand-checked labels, no model. With --live: a real agent run on each PDF. */
import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { runExtraction } from "@/lib/agent/pipeline";
import { SAMPLES } from "@/lib/sample-list";
import { extractionFromLabels, loadGolden, loadPdf } from "./golden.mts";

const live = process.argv.includes("--live");
await Promise.all(SAMPLES.map(async ({ slug, hash }) => {
  const bytes = await loadPdf(slug);
  if (createHash("sha256").update(bytes).digest("hex") !== hash) throw new Error(`${slug}: PDF does not match the hash in sample-list.ts`);
  const { extraction, pageTexts } = live
    ? await runExtraction({ bytes, hash })
    : await extractionFromLabels(hash, bytes, await loadGolden(slug)).then((value) => ({ extraction: value.extraction, pageTexts: value.inspection.pageTexts }));
  await Promise.all([
    writeFile(`public/samples/${slug}.json`, `${JSON.stringify(extraction, null, 1)}\n`),
    writeFile(`public/samples/${slug}.pages.json`, `${JSON.stringify(pageTexts)}\n`),
  ]);
  console.log(slug, extraction.requirements.map((item) => `${item.id}:${item.citation === "verified" ? `p${item.pages}` : item.citation}${item.exemptions.map((e) => `/${e.who} p${e.pages} ${e.citation}`).join("")}`).join("  "));
  console.log("  ", extraction.warnings.map((item) => item.message).join("\n   "));
}));
