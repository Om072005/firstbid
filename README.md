# FirstBid

**Can I bid on this tender? Find out in about a minute, with proof from the page.**

Try it: https://firstbid-tenders.vercel.app

Micro and small businesses bidding on GeM or a state portal for the first time read "₹50 lakh average turnover, 3 years' experience" on page 1 and close the tab. The same bid often exempts them two pages later. FirstBid reads the tender PDF, finds every eligibility rule and exemption, asks only the facts it needs, and gives a verdict where every reason opens the page and frames the clause.

Built for AI Agent Hackathon 2026.

## Try it in 30 seconds

Three real public tenders ship with the app. They need no API key and make no model call.

| Sample | What it shows |
|---|---|
| 46 support staff, Mumbai (GeM) | Asks for ₹5 crore turnover. A firm with ₹38 lakh is short on paper and exempt as a micro enterprise. |
| 13 office staff, Hyderabad (GeM) | A startup expects an exemption. This bid has none for startups, and page 6 reserves it for micro and small enterprises. |
| Lodging for 500 teachers, Nainital (Haryana) | The turnover clause points to a table on another page. No exemptions, and Udyam registration is compulsory. |

The sellers are made up. All three tenders have closed, and the app says so.

## How it works

```mermaid
flowchart LR
  A[Inspect PDF] --> B[Extract rules]:::agent --> C[Locate each quote] --> D[Follow references]:::agent --> E[Check rules]
  E --> F{Could an answer change it?}
  F -- yes --> G[Ask the most decisive question] --> E
  F -- no --> H[Verdict, checklist, deadlines, letter]
  classDef agent fill:#2d5bd7,color:#fff
```

Blue steps are the agent's. Everything else is code.

- **The model reads; code decides.** The model never says "eligible". Code compares every number and date and applies the verdict rules in a fixed order.
- **Every claim has a quote, and code finds its page.** A quote that is on no page stays out of the verdict until you confirm it.
- **Exemptions come only from the tender's own words**, and only after you say you qualify.
- **Printed fields beat the model.** Where a GeM bid prints "MSE Exemption: No" or reserves the bid for small enterprises, code reads that line itself.
- **"I don't know" is a valid answer.** The rule becomes unclear, with a tip on where to look.

### The agent's tools

| Tool | Decided by | What it does |
|---|---|---|
| `inspect_document` | code | Page text, scanned pages, languages, printed page numbers |
| `extract_tender` | agent | Rules, exemptions, lots and dates in one structured call |
| `second_look` | agent | Rereads the tender for conditions the first read skipped |
| `locate_quote` | code | Finds each quote's page; every number in it must match |
| `search_tender`, `read_pages`, `update_rule`, `skip_reference` | agent | Follows "as per Annexure-III" and rewrites the rule. Quotes that aren't on a page are rejected |
| `plan_questions` | both | Code ranks facts by how many rules each settles; the agent words tender-specific questions |
| `judge_freeform` | agent | Whether past work counts as "similar"; under 0.7 confidence it stays unclear |

You watch these decisions live while a tender is read: the tool, who chose it, why, and what came back. The Agent trace tab keeps the full list, and the chat shows which pages the agent searched or read before it answered.

## Privacy

- Your answers live in this browser. The verdict is computed there too.
- They leave it in two cases only: when you use chat, and when past work has to be judged for similarity (only the past works are sent). Neither is stored or logged.
- An uploaded PDF is deleted from the server when the run ends. The extracted public tender data is cached by file hash.
- Free model tiers may train on inputs, so upload public tender documents only.

## Accuracy

`tests/golden` holds hand-checked labels for the three tenders: 32 rules, their exemptions, and nine sellers with known verdicts.

- **Rule engine:** given the labelled rules, all 32 quotes are located on a page and 9 of 9 verdicts are right. `npm test` checks this.
- **Live reading:** `npm run eval` runs the agent on the three PDFs and compares it with the labels. Best recorded results, 26 December 2026, on Gemini's free tier:

| Measure | Result |
|---|---|
| Rules that decide the verdict, found | 20 of 21 |
| All labelled rules, including routine papers | 26 of 32 |
| Exemptions on the deciding rules | 9 of 9, none invented |
| Quotes found in the PDF | 31 of 31 |
| Verdicts right | 9 of 9 |
| Time per tender | 15 to 44 s |

These are one run per tender. The prompts and checks were tuned on the same three tenders, and runs vary: earlier ones missed rules that these found. As a second check, we ran six other GeM tenders. Turnover, years of experience and MSE/startup exemptions matched the figures printed on page 1 in all six, after fixing errors that the first pass over them exposed.

## Design

The seller is often on a phone, in a hurry, and new to tender language.

- **The question comes first.** On a phone it sits right under the verdict, with full-width buttons, a hint on where to find the answer, and an undo.
- **Yellow means the tender's own words.** The highlighter colour marks quoted clauses, and sweeps the page while the agent reads it.
- **You never lose your place.** The tender page opens beside the answers on a computer, as a side sheet on a tablet and as a bottom sheet on a phone. The Back button closes it.
- **Motion has a job.** It shows progress, a changed number or where the focus moved. It stops when the device asks for reduced motion.

- **It says why.** One sentence under the verdict names the figures that decided it, with the page. Code writes it from the checked rules.

- **It prints as a report.** The checklist's print button gives an A4 document: the result, every rule with its page, the papers to submit, the dates, your answers and the quoted clauses.

- **You can try a rule first.** The home page lets a visitor set a turnover and see one real rule decided, by the same rule engine as a full check.

Ten components are adapted from [React Bits](https://reactbits.dev) (MIT + Commons Clause, licence in `components/reactbits`): TrueFocus, StatusMark, ThoughtLine, RubberSegment, SpringCheck, CountUp, ShapeGrid, Scanner, WakeSlider and SwipeRow. The two backgrounds load only on larger screens.

## Run it

```bash
npm install
cp .env.example .env.local   # add GOOGLE_GENERATIVE_AI_API_KEY to read your own PDFs
npm run dev
```

| Command | Does |
|---|---|
| `npm run check` | Types, lint and tests |
| `npm run eval` | Live accuracy against the labels |
| `npm run samples` | Rebuilds the samples from the labels; add `-- --live` to use real agent runs |
| `npm run extract -- file.pdf` | Runs the agent on one PDF in the terminal |

Every variable is explained in [`.env.example`](.env.example).

## Deploy on Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FOm072005%2Ffirstbid&project-name=firstbid&env=GOOGLE_GENERATIVE_AI_API_KEY&envDescription=A%20Gemini%20API%20key%20from%20Google%20AI%20Studio&envLink=https%3A%2F%2Faistudio.google.com%2Fapikey)

1. In Vercel, choose **Add New > Project** and import `Om072005/firstbid`. The defaults are right: Next.js, no custom build command.
2. Before the first deploy, add the environment variable `GOOGLE_GENERATIVE_AI_API_KEY`.
3. In the project's **Storage** tab, create a **private** Blob store and connect it. Vercel adds `BLOB_READ_WRITE_TOKEN` itself. Without a store, uploads are limited to 4 MB and results aren't shared between servers.
4. Redeploy so the new variables take effect.
5. Open `/api/health`. It should say `"ok": true` with `"kind": "blob"`.

Functions run in Mumbai (`bom1`), set in `vercel.json`. `DEMO_MODE=true` turns off uploads and leaves the samples working.

## Limitations

- Attachments the tender only links to, such as a buyer's ATC file, aren't read. The app lists them.
- Scanned pages are read from their image, so their quotes can't be checked against text.
- Joint ventures are only checked against a ban.
- The rate limiter is per server instance, so it slows abuse but doesn't cap spending. Set a hard quota on the Gemini key before sharing the link.
- On the free Gemini tier, reads can be slow or fail when Google is overloaded. The app then tries two other models.
- Not legal advice. Confirm with the tender document, its corrigenda and the issuing authority.

Next: Hindi and Marathi output, extra PDFs for corrigenda, and finding tenders across portals.
