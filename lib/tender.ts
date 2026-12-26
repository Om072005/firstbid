import { sampleExtraction, samplePages } from "./samples";
import { isRunning, loadExtraction, loadPages } from "./store";
import { refreshWarnings } from "./agent/pipeline";

export async function getExtraction(hash: string) {
  const found = (await sampleExtraction(hash)) ?? (await loadExtraction(hash));
  return found && refreshWarnings(found);
}
export const getPages = async (hash: string) => (await samplePages(hash)) ?? loadPages(hash);

const SAVE_WAIT_MS = 12_000;
const SAVE_POLL_MS = 400;

/**
 * The rules and page text together. The seller sees a result before it is saved, and their next request may reach a server
 * that didn't do the read, so while that run is still finishing this waits for the save.
 */
export async function getTender(hash: string) {
  const load = async () => {
    const [extraction, pages] = await Promise.all([getExtraction(hash), getPages(hash)]);
    return extraction && pages && { extraction, pages };
  };
  const giveUpAt = Date.now() + SAVE_WAIT_MS;
  let found = await load();
  while (!found && Date.now() < giveUpAt) {
    const saving = await isRunning(hash);
    if (saving) await new Promise((resolve) => setTimeout(resolve, SAVE_POLL_MS));
    found = await load();
    if (!saving) break;
  }
  return found;
}
