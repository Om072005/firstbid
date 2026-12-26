import { isUnknown } from "@/lib/facts";
import type { BusinessFacts, Exemption } from "@/lib/schema";

export type Qualification = { qualifies: "yes" | "no" | "unknown"; needs: string[] };

const no: Qualification = { qualifies: "no", needs: [] };
const yes: Qualification = { qualifies: "yes", needs: [] };
const unknownIf = (facts: BusinessFacts, field: string): Qualification =>
  isUnknown(facts, field) ? { qualifies: "unknown", needs: [] } : { qualifies: "unknown", needs: [field] };

/**
 * Whether the business qualifies for an exemption the tender itself grants.
 * An MSE is a micro or small enterprise: a medium enterprise holds a Udyam number but is not exempt.
 */
export function qualifiesFor(exemption: Exemption, facts: BusinessFacts): Qualification {
  if (exemption.citation === "unverified" || exemption.who === "other") return no;

  const holder = exemption.who === "mse" ? isMse(facts) : isStartup(facts);
  if (holder.qualifies !== "yes") return holder;

  if (exemption.excludedRoles?.length) {
    if (!facts.supplierRole) return unknownIf(facts, "supplierRole");
    if (exemption.excludedRoles.includes(facts.supplierRole)) return no;
  }
  return yes;
}

function isMse(facts: BusinessFacts): Qualification {
  if (!facts.msme) return unknownIf(facts, "msme");
  if (!facts.msme.udyamRegistered) return no;
  if (!facts.msme.category) return unknownIf(facts, "msme");
  return facts.msme.category === "medium" ? no : yes;
}

function isStartup(facts: BusinessFacts): Qualification {
  if (facts.startupRecognised === undefined) return unknownIf(facts, "startupRecognised");
  return facts.startupRecognised ? yes : no;
}
