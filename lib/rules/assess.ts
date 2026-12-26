import { ruleKey } from "@/lib/facts";
import type { Assessment, BusinessFacts, Requirement, Status } from "@/lib/schema";
import { evaluateRule, type EvalContext, type RuleResult } from "./evaluate";
import { qualifiesFor } from "./exemptions";

const HOLDER = { mse: "a micro or small enterprise", startup: "a recognised startup", other: "an exempt bidder" };

/** Assesses one requirement. Exemptions are weighed before the rule they relax asks for anything. */
export function assessRequirement(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext): Assessment {
  const base = withConflict(requirement, facts, ctx);
  const common = { requirementId: requirement.id, counts: countsTowardVerdict(requirement, facts, ctx, base.status) };
  if (base.status === "met") return { ...common, ...base };

  const checks = requirement.exemptions.map((exemption, index) => ({ exemption, index, ...qualifiesFor(exemption, facts) }));

  for (const { exemption, index, qualifies } of checks) {
    if (qualifies !== "yes") continue;
    if (exemption.effect === "waived") {
      return {
        ...common, status: "met_by_exemption", decidedBy: "code", confidence: 1, needs: [], exemptionIndex: index,
        reason: `This tender exempts you as ${HOLDER[exemption.who]}.`,
        ...(base.status === "not_met" ? { evidence: `Without the exemption: ${base.reason}` } : {}),
      };
    }
    if (!exemption.relaxedTo) continue;
    const relaxed = evaluateRule(requirement, facts, ctx, exemption.relaxedTo);
    if (relaxed.status === "met") {
      return { ...common, ...relaxed, status: "met_by_exemption", exemptionIndex: index, reason: `Relaxed for you as ${HOLDER[exemption.who]}. ${relaxed.reason}` };
    }
    return { ...common, ...relaxed };
  }

  const open = checks.filter(({ qualifies }) => qualifies === "unknown");
  const exemptionNeeds = unique(open.flatMap(({ needs }) => needs));
  if (exemptionNeeds.length) {
    return {
      ...common, ...base, needs: exemptionNeeds, exemptionPending: true, exemptionIndex: open[0].index,
      reason: base.status === "missing_info" ? `You may not need this: the tender exempts ${HOLDER[open[0].exemption.who]}.` : base.reason,
    };
  }
  return { ...common, ...base };
}

/** Two different numbers for one rule: safe when the stricter is met, a blocker only when the looser fails. */
function withConflict(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext): RuleResult {
  const strict = evaluateRule(requirement, facts, ctx);
  if (!requirement.conflict || strict.status !== "not_met") return strict;
  const loose = evaluateRule(requirement, facts, ctx, requirement.conflict.rule);
  if (loose.status === "not_met") return strict;
  return {
    ...strict, status: "unclear", confidence: 0.5,
    reason: `The tender states this rule twice with different numbers. ${strict.reason}`,
    fix: "Ask the buyer which figure applies.",
  };
}

/**
 * Unverified rules stay out until the user confirms them. Routine declarations and documents become
 * checklist items, and only a declaration the user cannot honestly make turns into a blocker.
 */
function countsTowardVerdict(requirement: Requirement, facts: BusinessFacts, ctx: EvalContext, status: Status): boolean {
  if (!requirement.mandatory) return false;
  if (requirement.citation === "unverified" && !facts.confirmed?.includes(ruleKey(ctx.hash, requirement.id))) return false;
  if (requirement.rule.kind === "document") return false;
  if (requirement.standard) return requirement.rule.kind === "boolean" && status === "not_met";
  return true;
}

export const unique = <T>(items: T[]) => [...new Set(items)];
