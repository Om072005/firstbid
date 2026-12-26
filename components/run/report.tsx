"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { DISCLAIMER, STATUS } from "@/components/ui";
import { VERDICT_WORDS, verdictHeadline } from "@/lib/headline";
import { footerText, numberRows, type NumberedRow, reportFacts, reportFileName } from "@/lib/report";
import { formatInr } from "@/lib/rules/normalize-inr";
import { ruleRows } from "@/lib/rules/rule-rows";
import { verdictReason } from "@/lib/rules/verdict-reason";
import type { BusinessFacts, ChecklistItem, Evaluation, Extraction } from "@/lib/schema";
import "./report.css";
import { keepYears } from "./verdict";

type Props = { extraction: Extraction; evaluation: Evaluation; facts: BusinessFacts; seller?: string };

const when = (at: string | Date) => new Date(at).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" });
const PAPER: Record<ChecklistItem["state"], string> = { have: "Ready", missing: "Don't have it", unknown: "To collect", expired: "Expired", expires_before_bid: "Expires too soon" };
const WHO = { mse: "micro and small enterprises", startup: "startups", other: "some bidders" };

/** The printed document. It replaces the web page on paper and never shows on screen. */
export function Report(props: Props) {
  const { extraction, evaluation, facts } = props;
  const { meta } = extraction;
  const fileName = reportFileName(meta);

  // Browsers name the saved PDF after the page title.
  useEffect(() => {
    let before = document.title;
    const rename = () => { before = document.title; document.title = fileName; };
    const restore = () => { document.title = before; };
    window.addEventListener("beforeprint", rename);
    window.addEventListener("afterprint", restore);
    return () => {
      window.removeEventListener("beforeprint", rename);
      window.removeEventListener("afterprint", restore);
    };
  }, [fileName]);

  const rows = numberRows(ruleRows(extraction, evaluation.assessments, facts.confirmed ?? []));
  return createPortal(
    <article className="report" aria-label="Printable report">
      <style>{`@page { @bottom-left { content: "FirstBid  |  ${footerText(meta.tenderRef ?? meta.title)}"; } }`}</style>
      <header className="report-head"><strong>FirstBid</strong><span>Tender eligibility report<br />{when(new Date())} IST</span></header>
      <h1>{meta.title}</h1>
      <TenderFacts {...props} />
      <Result {...props} />
      <Rules rows={rows} />
      <Questions evaluation={evaluation} />
      <Papers evaluation={evaluation} rows={rows} />
      <Dates evaluation={evaluation} />
      <Answers facts={facts} seller={props.seller} />
      <Clauses rows={rows} />
      <section className="report-end">
        <h2>Before you rely on this</h2>
        <ul>{extraction.warnings.filter((item) => item.code !== "closed").map((item) => <li key={item.code}>{item.message}</li>)}<li>{DISCLAIMER}</li></ul>
      </section>
    </article>,
    document.body,
  );
}

function TenderFacts({ extraction: { meta }, evaluation }: Props) {
  const closing = evaluation.deadlines.find((item) => item.kind === "bid_closing" && item.at);
  const lot = meta.lots.find((item) => item.id === evaluation.lotId);
  const items: [string, string | undefined][] = [
    ["Tender number", meta.tenderRef], ["Buyer", meta.authority],
    ["Bid closing", closing && `${when(closing.at!)} IST${closing.closed ? " (closed)" : ""}`],
    ["Bid security (EMD)", meta.emdInr ? formatInr(meta.emdInr) : meta.emdRaw],
    ["Estimated value", meta.estimatedValueInr ? formatInr(meta.estimatedValueInr) : meta.estimatedValueRaw],
    ["Lot", lot?.title], ["Pages read", String(meta.pageCount)],
  ];
  return <dl className="report-facts">{items.map(([name, value]) => value && <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>;
}

function Result({ extraction, evaluation }: Props) {
  const { lead, punch } = verdictHeadline(evaluation);
  const why = verdictReason(extraction.requirements, evaluation);
  const { met, deciding, routine, blockers, shortOnPaper } = evaluation.score;
  return (
    <section className="report-result">
      <div>Result: <strong>{VERDICT_WORDS[evaluation.verdict]}</strong></div>
      <p className="report-verdict">{lead} {punch}</p>
      {why && <p>{keepYears(why.text)}{why.page && ` (page ${why.page})`}</p>}
      {deciding > 0 && <p className="report-soft">{met} of {deciding} deciding rules met{routine > 0 && `, plus ${routine} routine`}. {blockers.length} {blockers.length === 1 ? "hard blocker" : "hard blockers"}{shortOnPaper > 0 && `, ${shortOnPaper} short on paper with an exemption still open`}.</p>}
    </section>
  );
}

function Rules({ rows }: { rows: NumberedRow[] }) {
  if (!rows.length) return null;
  return (
    <section>
      <h2>Rules checked</h2>
      <table>
        <colgroup><col className="w-no" /><col className="w-rule" /><col /><col className="w-status" /><col className="w-page" /></colgroup>
        <thead><tr><th>No.</th><th>The tender requires</th><th>What we found</th><th>Result</th><th>Page</th></tr></thead>
        <tbody>
          {rows.map(({ no, requirement, assessment, status }) => (
            <tr key={requirement.id}>
              <td>{no}</td>
              <td>{requirement.summary}{!requirement.mandatory && " (optional)"}</td>
              <td>{requirement.rule.kind === "document" && status === "missing_info" && !assessment.exemptionPending ? "Not marked as ready yet." : keepYears(assessment.reason)}{assessment.evidence && ` ${keepYears(assessment.evidence)}`}{assessment.fix && <span className="report-soft"> Next step: {assessment.fix}</span>}</td>
              <td className="report-status"><i className={STATUS[status].color} />{STATUS[status].word}</td>
              <td>{requirement.pages.join(", ") || "–"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Questions({ evaluation }: { evaluation: Evaluation }) {
  if (!evaluation.questions.length) return null;
  return (
    <section>
      <h2>Still to answer</h2>
      <ol>{evaluation.questions.map((item) => <li key={item.id}>{item.prompt} <span className="report-soft">{item.why}</span></li>)}</ol>
    </section>
  );
}

function Papers({ evaluation, rows }: { evaluation: Evaluation; rows: NumberedRow[] }) {
  if (!evaluation.checklist.length) return null;
  const numbers = (ids: string[]) => rows.filter((row) => ids.includes(row.requirement.id)).map((row) => row.no).join(", ");
  return (
    <section>
      <h2>Papers to submit</h2>
      <table>
        <colgroup><col className="w-no" /><col /><col className="w-paper" /><col className="w-status" /></colgroup>
        <thead><tr><th><span className="sr-only">Ready</span></th><th>Paper</th><th>Status</th><th>For rule</th></tr></thead>
        <tbody>{evaluation.checklist.map((item) => <tr key={item.field}><td><span className="report-box">{item.state === "have" && "✓"}</span></td><td>{item.doc}</td><td>{item.note ?? PAPER[item.state]}</td><td>{numbers(item.for) || "–"}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Dates({ evaluation }: { evaluation: Evaluation }) {
  if (!evaluation.deadlines.length) return null;
  return (
    <section>
      <h2>Dates</h2>
      <table>
        <colgroup><col /><col className="w-date" /><col className="w-page" /></colgroup>
        <thead><tr><th>Event</th><th>Date and time</th><th>Page</th></tr></thead>
        <tbody>{evaluation.deadlines.map((item, i) => <tr key={i}><td>{item.label}</td><td>{item.at ? `${when(item.at)} IST${item.closed ? " (passed)" : ""}` : item.raw}</td><td>{item.page ?? "–"}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Answers({ facts, seller }: { facts: BusinessFacts; seller?: string }) {
  const answers = reportFacts(facts);
  if (!answers.length) return null;
  return (
    <section>
      <h2>Your answers used here</h2>
      {seller && <p className="report-soft">Sample seller, made up for this demonstration: {seller}.</p>}
      <table>
        <colgroup><col /><col className="w-half" /></colgroup>
        <thead><tr><th>Question</th><th>Answer</th></tr></thead>
        <tbody>{answers.map((item) => <tr key={item.prompt}><td>{item.prompt}</td><td>{item.answer.map((line) => <div key={line}>{keepYears(line)}</div>)}</td></tr>)}</tbody>
      </table>
    </section>
  );
}

function Clauses({ rows }: { rows: NumberedRow[] }) {
  if (!rows.length) return null;
  const quote = (name: string, item: { quote: string; pages: number[] }, key: string) => (
    <div key={key}><span className="report-soft">{name}{item.pages.length > 0 && `, page ${item.pages.join(", ")}`}</span><blockquote>“{item.quote}”</blockquote></div>
  );
  return (
    <section>
      <h2>What the tender says</h2>
      <p className="report-soft report-intro">Quoted from the PDF. Numbers match the rules table.</p>
      {rows.map(({ no, requirement, status }) => (
        <div key={requirement.id} className="report-clause">
          <h3>{no}. {requirement.summary}</h3>
          {status === "needs_checking" && <p>We couldn&apos;t find this quote on any page. Check it in the PDF.</p>}
          {quote("Rule", requirement, "rule")}
          {requirement.resolvedFrom && quote(`Followed “${requirement.resolvedFrom.reference}”`, requirement.resolvedFrom, "from")}
          {requirement.conflict && quote("It also says", requirement.conflict, "conflict")}
          {requirement.exemptions.map((item, i) => quote(`Exemption for ${WHO[item.who]}`, item, `exemption-${i}`))}
        </div>
      ))}
    </section>
  );
}
