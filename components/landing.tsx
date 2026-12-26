"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getUploadConfig, RequestError, type ApiError } from "@/lib/client/api";
import { savePdf } from "@/lib/client/pdf-store";
import { SAMPLES } from "@/lib/sample-list";

export function Landing({ samples }: { samples: { hash: string; title: string }[] }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [state, setState] = useState<"idle" | "over" | "checking">("idle");
  const [error, setError] = useState<ApiError>();
  const [config, setConfig] = useState<{ enabled: boolean; maxBytes: number }>();

  useEffect(() => {
    getUploadConfig().then(setConfig, () => setConfig({ enabled: true, maxBytes: 25 * 1024 * 1024 }));
  }, []);

  const take = async (file: File | undefined) => {
    if (!file) return;
    setState("checking");
    setError(undefined);
    try {
      const { checkFile } = await import("@/lib/client/check-file");
      const hash = await checkFile(file, config?.maxBytes ?? 25 * 1024 * 1024);
      await savePdf(hash, file);
      router.push(`/run/${hash}${SAMPLES.some((sample) => sample.hash === hash) ? "?sample=1" : ""}`);
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.detail : { code: "internal", message: "We couldn't open that file. Try again.", retryable: true });
      setState("idle");
    }
  };

  const open = () => input.current?.click();
  const closed = config && !config.enabled;

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {!closed && <button type="button" className="btn btn-primary" onClick={open} disabled={state === "checking"}>{state === "checking" ? "Checking file…" : "Upload tender ↗"}</button>}
        <a className={`btn ${closed ? "btn-primary" : ""}`} href="#samples">Try a sample ↗</a>
      </div>
      {closed ? (
        <p className="mt-4 max-w-sm text-ink-2">Live uploads are paused. The {samples.length} sample tenders below work in full.</p>
      ) : (
        <div
          onDragOver={(event) => { event.preventDefault(); setState("over"); }}
          onDragLeave={() => setState("idle")}
          onDrop={(event) => { event.preventDefault(); setState("idle"); void take(event.dataTransfer.files[0]); }}
          className={`mt-4 border border-dashed p-4 ${state === "over" ? "border-ink bg-surface" : ""}`}
        >
          <p>Drop a tender PDF here. The agent asks only what it needs and shows you the clause.</p>
          <p className="mt-2 text-[13px] text-ink-2">Upload public tender documents only. PDF up to {Math.round((config?.maxBytes ?? 25 * 1024 * 1024) / 1024 / 1024)} MB. Your answers are kept in this browser, not on our server.</p>
        </div>
      )}
      <input ref={input} type="file" accept="application/pdf,.pdf" className="sr-only" tabIndex={-1} aria-label="Tender PDF" onChange={(event) => { void take(event.target.files?.[0]); event.target.value = ""; }} />
      <div role="alert">{error && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 bg-panel p-3 text-on-panel">
          <span>{error.message}</span><button type="button" className="btn" onClick={open}>Choose another file</button>
        </div>
      )}</div>
    </div>
  );
}
