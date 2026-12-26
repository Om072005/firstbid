import { type BooleanField, type BusinessFacts, type DocType } from "./schema";

/** Helpers for reading and updating facts by field name. Pure: every update returns a new object. */

export const docField = (type: DocType) => `doc:${type}`;
export const ruleKey = (hash: string, ruleId: string) => `${hash.slice(0, 8)}:${ruleId}`;
const OWN_LINE: DocType[] = ["other", "undertaking", "quality_certificate"];
/** These papers differ from rule to rule, so each is ticked on its own, per tender. */
export const isOwnPaper = (type: DocType) => OWN_LINE.includes(type);
export const paperField = (type: DocType, hash: string, ruleId: string) => (isOwnPaper(type) ? `custom:paper:${ruleKey(hash, ruleId)}` : docField(type));

export function findPaper(facts: BusinessFacts, type: DocType, hash: string, ruleId: string): NonNullable<BusinessFacts["documents"]>[number] | undefined {
  if (!isOwnPaper(type)) return facts.documents?.find((doc) => doc.type === type);
  const have = facts.custom?.[paperField(type, hash, ruleId)];
  return have === undefined ? undefined : { type, have };
}
export const customField = (hash: string, ruleId: string) => `custom:${ruleKey(hash, ruleId)}`;

export const EMPTY_FACTS: BusinessFacts = { answeredAt: {} };

/** The fact field a yes/no rule depends on. */
export const booleanSource = (field: BooleanField) => (field === "udyamRegistered" || field === "isMse" ? "msme" : field);

export function readBoolean(facts: BusinessFacts, field: BooleanField): boolean | undefined {
  switch (field) {
    case "udyamRegistered": return facts.msme?.udyamRegistered;
    case "isMse": return facts.msme && (facts.msme.udyamRegistered && facts.msme.category !== "medium");
    case "notBlacklisted":
    case "noPendingLitigation":
    case "notInsolvent": return facts.declarations?.[field];
    default: return facts[field];
  }
}

export const isUnknown = (facts: BusinessFacts, field: string) => facts.unknown?.includes(field) ?? false;

export function isAnswered(facts: BusinessFacts, field: string): boolean {
  if (isUnknown(facts, field)) return true;
  if (field.startsWith("doc:")) return facts.documents?.some((doc) => docField(doc.type) === field) ?? false;
  if (field.startsWith("custom:")) return facts.custom?.[field] !== undefined;
  if (field === "notBlacklisted" || field === "noPendingLitigation" || field === "notInsolvent") {
    return facts.declarations?.[field] !== undefined;
  }
  return facts[field as keyof BusinessFacts] !== undefined;
}

type AnswerValue = unknown;

/** Merges one answer. `undefined` records "I don't know". */
export function applyAnswer(facts: BusinessFacts, field: string, value: AnswerValue, now = new Date()): BusinessFacts {
  const cleared = clearFact(facts, field);
  const answeredAt = { ...cleared.answeredAt, [field]: now.toISOString() };
  if (value === undefined) {
    // Not knowing one more year's turnover must not wipe the years already entered.
    const kept = field === "turnover" && facts.turnover ? { turnover: facts.turnover } : {};
    return { ...cleared, ...kept, answeredAt, unknown: [...(cleared.unknown ?? []), field] };
  }

  const base = { ...cleared, answeredAt };
  if (field.startsWith("custom:")) return { ...base, custom: { ...base.custom, [field]: value as boolean } };
  if (field.startsWith("doc:")) {
    const type = field.slice(4) as DocType;
    return { ...base, documents: [...(base.documents ?? []), { type, have: value as boolean }] };
  }
  if (field === "notBlacklisted" || field === "noPendingLitigation" || field === "notInsolvent") {
    return { ...base, declarations: { ...base.declarations, [field]: value as boolean } };
  }
  if (field === "msme" && typeof value === "string") {
    return {
      ...base,
      msme: value === "none" ? { udyamRegistered: false } : { udyamRegistered: true, category: value as "micro" | "small" | "medium" },
    };
  }
  if (field === "turnover") return { ...base, turnover: mergeTurnover(facts.turnover, value as NonNullable<BusinessFacts["turnover"]>) };
  return { ...base, [field]: value };
}

function mergeTurnover(old: BusinessFacts["turnover"], next: NonNullable<BusinessFacts["turnover"]>) {
  const replaced = new Set(next.map((year) => year.fy));
  return [...(old ?? []).filter((year) => !replaced.has(year.fy)), ...next].sort((a, b) => a.fy.localeCompare(b.fy));
}

export function clearFact(facts: BusinessFacts, field: string): BusinessFacts {
  const answeredAt = omit(facts.answeredAt, field);
  const base: BusinessFacts = { ...facts, answeredAt, unknown: facts.unknown?.filter((name) => name !== field) };
  if (field.startsWith("custom:")) {
    return { ...base, custom: omit(facts.custom ?? {}, field) };
  }
  if (field.startsWith("doc:")) return { ...base, documents: facts.documents?.filter((doc) => docField(doc.type) !== field) };
  if (field === "notBlacklisted" || field === "noPendingLitigation" || field === "notInsolvent") {
    return { ...base, declarations: omit(facts.declarations ?? {}, field) };
  }
  return { ...omit(base, field), answeredAt } as BusinessFacts;
}

const omit = <T extends object>(value: T, key: string) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== key)) as T;
