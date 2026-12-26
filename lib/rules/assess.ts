import { ruleKey } from "@/lib/facts";
import type { Assessment, BusinessFacts, Requirement, Status } from "@/lib/schema";
import { evaluateRule, type EvalContext, type RuleResult } from "./evaluate";
import { qualifiesFor } from "./exemptions";
import { groupOf } from "./rule-rows";

export const EVIDENCE_PREFIX = "Without the exemption: ";
export const HOLDER = { mse: "a micro or small enterprise", startup: "a recognised startup", other: "an exempt bidder" };

/** Assesses one requirement. Exemptions are weighed before the rule they relax asks for anything. */
export function assessRequirement(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext): Assessment {
  const base = withConflict(requirement, facts, ctx);
  const common = { requirementId: requirement.id, ...weightOf(requirement, facts, ctx, base.status) };
  if (base.status === "met") return { ...common, ...base };

  const checks = requirement.exemptions.map((exemption, index) => ({ exemption, index, ...qualifiesFor(exemption, facts) }));

  const granted = checks.filter(({ qualifies }) => qualifies === "yes");
  const waiver = granted.find(({ exemption }) => exemption.effect === "waived");
  if (waiver) {
    return {
      ...common, status: "met_by_exemption", decidedBy: "code", confidence: 1, needs: [], exemptionIndex: waiver.index,
      reason: `This tender exempts you as ${HOLDER[waiver.exemption.who]}.`,
      ...(base.status === "not_met" ? { evidence: `${EVIDENCE_PREFIX}${base.reason}` } : {}),
    };
  }
  const relaxed = granted.flatMap(({ exemption, index }) =>
    exemption.relaxedTo ? [{ exemption, index, result: evaluateRule(requirement, facts, ctx, exemption.relaxedTo) }] : []);
  const passed = relaxed.find(({ result }) => result.status === "met");
  if (passed) {
    return { ...common, ...passed.result, status: "met_by_exemption", exemptionIndex: passed.index, reason: `Relaxed for you as ${HOLDER[passed.exemption.who]}. ${passed.result.reason}` };
  }

  // A relaxed figure the user still misses decides nothing while another exemption is open.
  const best = relaxed.find(({ result }) => result.status !== "not_met")?.result ?? relaxed[0]?.result ?? base;
  const open = checks.filter(({ qualifies }) => qualifies === "unknown");
  const unsized = granted.find(({ exemption }) => exemption.effect === "relaxed" && !exemption.relaxedTo);
  if (unsized && best.status === "not_met") {
    return {
      ...common, ...best, status: "unclear", confidence: 0.5, exemptionIndex: unsized.index,
      reason: `This tender relaxes the rule for you as ${HOLDER[unsized.exemption.who]}, but not by how much. ${best.reason}`, fix: "Ask the buyer what applies to you.",
    };
  }
  const exemptionNeeds = unique(open.flatMap(({ needs }) => needs));
  if (exemptionNeeds.length) {
    return {
      ...common, ...best, fix: undefined, needs: exemptionNeeds, exemptionPending: true, exemptionIndex: open[0].index,
      reason: best.status === "missing_info" ? `You may not need this: the tender exempts ${HOLDER[open[0].exemption.who]}.` : best.reason,
    };
  }
  return { ...common, ...best };
}

/** Two different numbers for one rule: decided only when both agree. */
function withConflict(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext): RuleResult {
  const main = evaluateRule(requirement, facts, ctx);
  if (!requirement.conflict || (main.status !== "met" && main.status !== "not_met")) return main;
  const other = evaluateRule(requirement, facts, ctx, requirement.conflict.rule);
  if (other.status === main.status) return main;
  return {
    ...main, status: "unclear", confidence: 0.5,
    reason: `The tender states this rule twice with different numbers. ${main.status === "not_met" ? main.reason : other.reason}`,
    fix: "Ask the buyer which figure applies.",
  };
}

/**
 * Deciding rules always count. Unverified ones stay out until the user confirms them. Routine declarations and documents
 * become checklist items, and only a declaration the user cannot honestly make turns into a blocker.
 */
function weightOf(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext, status: Status): Pick<Assessment, "counts" | "deciding"> {
  const isConfirmed = Boolean(facts.confirmed?.includes(ruleKey(ctx.hash, requirement.id)));
  const deciding = groupOf(requirement, isConfirmed) === "deciding";
  const isVerified = requirement.citation !== "unverified" || isConfirmed;
  const failedDeclaration = requirement.mandatory && isVerified && requirement.standard && requirement.rule.kind === "boolean" && status === "not_met";
  return { deciding, counts: deciding || failedDeclaration };
}

export const unique = <T>(items: T[]) => [...new Set(items)];
