/** Runs the reading agent on a PDF and prints or saves the extraction: `npm run extract -- file.pdf [out.json]`. */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { runExtraction } from "@/lib/agent/pipeline";

const [file, out] = process.argv.slice(2);
if (!file) throw new Error("Usage: npm run extract -- file.pdf [out.json]");
const bytes = new Uint8Array(await readFile(file));
const hash = createHash("sha256").update(bytes).digest("hex");
const { extraction } = await runExtraction({
  bytes, hash,
  emit: (event) => {
    if (event.type === "step") console.log(event.stage, event.status, event.ms ?? "", event.detail ?? "");
    if (event.type === "requirement") console.log("  +", event.requirement.summary, event.requirement.pages, event.requirement.citation);
    if (event.type === "tool") console.log("  *", event.step.tool, event.step.why ?? "", "→", event.step.output);
  },
});
if (out) await writeFile(out, `${JSON.stringify(extraction, null, 1)}\n`);
else console.log(JSON.stringify(extraction, null, 1));
