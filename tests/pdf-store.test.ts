import { expect, test } from "vitest";
import { loadPdf, savePdf } from "@/lib/client/pdf-store";

test("keeps its own copy, so the tender still opens after the seller moves the file", async () => {
  let moved = false;
  const chosen = { arrayBuffer: async () => { if (moved) throw new Error("NotFoundError"); return new TextEncoder().encode("%PDF-1.7").buffer; } } as unknown as Blob;
  await savePdf("a", chosen);
  moved = true;
  expect(await (await loadPdf("a"))!.text()).toBe("%PDF-1.7");
});
