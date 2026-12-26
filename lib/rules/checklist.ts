import { findPaper, isOwnPaper, paperField } from "@/lib/facts";
import type { Assessment, BusinessFacts, ChecklistItem, DocType, Requirement } from "@/lib/schema";

export const DOC_LABELS: Record<DocType, string> = {
  udyam_certificate: "Udyam registration certificate",
  startup_certificate: "DPIIT startup recognition certificate",
  ca_turnover_certificate: "CA certificate of turnover",
  audited_balance_sheet: "Audited balance sheets",
  itr: "Income tax returns",
  experience_proof: "Work orders and completion certificates",
  gst_certificate: "GST registration certificate",
  pan_card: "PAN card",
  oem_authorisation: "Manufacturer's authorisation letter",
  incorporation_certificate: "Registration or incorporation certificate",
  undertaking: "Signed undertaking",
  solvency_certificate: "Bank solvency certificate",
  emd_proof: "Bid security (EMD) payment, or proof of exemption",
  office_proof: "Office address proof",
  quality_certificate: "Quality certificate",
  local_content_certificate: "Local content certificate",
  other: "Other document named in the tender",
};

/** Documents that prove a rule the business meets on its own numbers. */
function proofFor(requirement: Requirement): DocType | undefined {
  const { rule } = requirement;
  switch (rule.kind) {
    case "document": return rule.docType;
    case "min_amount": return "ca_turnover_certificate";
    case "similar_works":
    case "min_years_experience": return "experience_proof";
    case "min_years_in_business": return "incorporation_certificate";
    case "one_of": return rule.field === "supplierRole" && !rule.allowed.includes("service_provider") ? "oem_authorisation" : "incorporation_certificate";
    case "boolean":
      if (rule.field === "gstRegistered") return "gst_certificate";
      if (rule.field === "panAvailable") return "pan_card";
      if (rule.field === "udyamRegistered" || rule.field === "isMse") return "udyam_certificate";
      if (rule.field === "startupRecognised") return "startup_certificate";
      if (rule.field === "registeredInIndia") return "incorporation_certificate";
      return rule.field === "isJointVenture" ? undefined : "undertaking";
    case "freeform": return undefined;
  }
}

export function buildChecklist(requirements: Requirement[], assessments: Assessment[], facts: BusinessFacts, closing: string, hash: string): ChecklistItem[] {
  const byId = new Map(assessments.map((item) => [item.requirementId, item]));
  const wanted = new Map<string, { type: DocType; field: string; doc: string; for: string[] }>();

  for (const requirement of requirements) {
    if (requirement.citation === "unverified") continue;
    const assessment = byId.get(requirement.id);
    const exemption = assessment?.status === "met_by_exemption" ? requirement.exemptions[assessment.exemptionIndex ?? 0] : undefined;
    const type = exemption
      ? exemption.proofDoc ?? (exemption.who === "startup" ? "startup_certificate" : "udyam_certificate")
      : proofFor(requirement);
    if (!type) continue;
    // "Other" and undertakings differ from rule to rule, so each keeps its own line.
    const separate = isOwnPaper(type);
    const key = separate ? `${type}:${requirement.id}` : type;
    const existing = wanted.get(key);
    wanted.set(key, {
      type,
      field: paperField(type, hash, requirement.id),
      doc: separate ? `${DOC_LABELS[type]}: ${requirement.summary}` : DOC_LABELS[type],
      for: [...(existing?.for ?? []), requirement.id],
    });
  }
  return [...wanted.values()].map((item) => ({ ...item, ...documentState(findPaper(facts, item.type, hash, item.for[0]), closing) }));
}

function documentState(doc: ReturnType<typeof findPaper>, closing: string): Pick<ChecklistItem, "state" | "note"> {
  if (!doc) return { state: "unknown" };
  if (!doc.have) return { state: "missing" };
  if (doc.validUntil && new Date(doc.validUntil) < new Date()) return { state: "expired", note: `Expired on ${doc.validUntil}` };
  if (doc.validUntil && new Date(doc.validUntil) < new Date(closing)) return { state: "expires_before_bid", note: `Expires on ${doc.validUntil}` };
  return { state: "have" };
}
