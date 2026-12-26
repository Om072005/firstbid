import { sampleExtraction, samplePages } from "./samples";
import { loadExtraction, loadPages } from "./store";
import { refreshWarnings } from "./agent/pipeline";

export async function getExtraction(hash: string) {
  const found = (await sampleExtraction(hash)) ?? (await loadExtraction(hash));
  return found && refreshWarnings(found);
}
export const getPages = async (hash: string) => (await samplePages(hash)) ?? loadPages(hash);
