import type { BusinessFacts, Exemption, Extraction, Requirement, Rule } from "@/lib/schema";

export const HASH = "a".repeat(64);
export const CLOSING = "2026-03-02T17:00:00+05:30";
export const NOW = new Date("2026-02-20T10:00:00+05:30");

export const facts = (value: Partial<BusinessFacts> = {}): BusinessFacts => ({ answeredAt: {}, ...value });
export const turnover = (...amounts: number[]) =>
  ["2022-23", "2023-24", "2024-25"].slice(-amounts.length).map((fy, i) => ({ fy, amountInr: amounts[i], audited: true }));

export const exemption = (who: "mse" | "startup", value: Partial<Exemption> = {}): Exemption => ({
  who, effect: "waived", quote: "shall be exempted", pages: [3], citation: "verified",
  proofDoc: who === "mse" ? "udyam_certificate" : "startup_certificate", ...value,
});

export const requirement = (rule: Rule, value: Partial<Requirement> = {}): Requirement => ({
  id: "R01", lotId: "all", category: "other", summary: "A rule.", quote: "the clause", pages: [2],
  citation: "verified", mandatory: true, standard: false, rule, exemptions: [], ...value,
});

export const TURNOVER_RULE: Rule = { kind: "min_amount", field: "turnover", amountInr: 5_000_000, aggregate: "average", years: 3 };
export const EXPERIENCE_RULE: Rule = { kind: "min_years_experience", years: 3 };

export const extraction = (requirements: Requirement[], value: Partial<Extraction["meta"]> = {}): Extraction => ({
  fileHash: HASH, promptVersion: "test", model: "test", createdAt: NOW.toISOString(), warnings: [], trace: [], wording: {}, partial: false,
  requirements,
  meta: {
    title: "Test tender", kind: "services", lots: [], referencedAttachments: [], pageCount: 5, languages: ["en"], scannedPages: [],
    dates: [{ label: "Bid end", kind: "bid_closing", raw: "02-03-2026 17:00:00", at: CLOSING, page: 1 }], ...value,
  },
});
