const int = (name: string, fallback: number) => {
  const value = Number.parseInt(process.env[name] ?? "", 10);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Vercel rejects larger function bodies; bigger files need the Blob route. */
export const MAX_DIRECT_BYTES = 4 * 1024 * 1024;
export const MAX_PAGES = 300;

export const config = {
  get modelPrimary() { return process.env.MODEL_PRIMARY || "gemini-3.5-flash-lite"; },
  get modelFallback() { return process.env.MODEL_FALLBACK || "gemini-3.1-flash-lite,gemini-3-flash-preview"; },
  /** Tried in order; each Gemini model has its own quota, so a second name helps on the free tier. */
  get modelFallbacks() { return this.modelFallback.split(",").map((id) => id.trim()).filter(Boolean); },
  /** An OpenAI-compatible server for local development, e.g. Ollama. It gets page text instead of the PDF. */
  get localModelUrl() { return process.env.LOCAL_MODEL_URL; },
  get promptVersion() { return process.env.PROMPT_VERSION || "v7"; },
  get demoMode() { return process.env.DEMO_MODE === "true"; },
  get hasBlob() { return Boolean(process.env.BLOB_READ_WRITE_TOKEN); },
  get hasModel() { return Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.LOCAL_MODEL_URL); },
  get analyzePerHour() { return int("RATE_LIMIT_ANALYZE_PER_HOUR", 5); },
  get chatPerHour() { return int("RATE_LIMIT_CHAT_PER_HOUR", 30); },
  get recheckPerHour() { return int("RATE_LIMIT_RECHECK_PER_HOUR", 20); },
  get modelTimeoutMs() { return int("MODEL_TIMEOUT_MS", 60_000); },
  /** Ends a run as partial before the platform kills the function. */
  get runBudgetMs() { return int("RUN_BUDGET_MS", 240_000); },
};
