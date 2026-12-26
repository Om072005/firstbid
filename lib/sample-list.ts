import type { BusinessFacts } from "./schema";

/** Real, public tenders. The seller in each is made up. The deciding facts are left for the agent to ask. */
export type Sample = { slug: string; hash: string; title: string; buyer: string; seller: string; lesson: string; facts: BusinessFacts };

const audited = (fy: string, amountInr: number, notStarted = false) => ({ fy, amountInr, audited: true, ...(notStarted ? { notStarted } : {}) });
const AT = "2026-12-26T00:00:00.000Z";
const at = (...fields: string[]) => Object.fromEntries(fields.map((field) => [field, AT]));

export const SAMPLES: Sample[] = [
  {
    slug: "mumbai-staffing", hash: "a9c7738e6cc63b706fea8c08e0f07beefb93cbf347df46d0d67b7c04680855ea",
    title: "46 support staff, Mumbai", buyer: "Accountant General, Maharashtra · GeM",
    seller: "Two-year-old staffing firm, ₹38 lakh turnover",
    lesson: "Asks for ₹5 crore turnover. Would you have closed the tab?",
    facts: {
      turnover: [audited("2022-23", 0, true), audited("2023-24", 2_800_000), audited("2024-25", 4_800_000)],
      experienceYears: 2, supplierRole: "service_provider", entityType: "proprietorship",
      answeredAt: at("turnover", "experienceYears", "supplierRole", "entityType"),
    },
  },
  {
    slug: "hyderabad-staffing", hash: "187b48e501de1cafbd56ef3ec177ddef63d368989beb13abfed773374a1f3cc2",
    title: "13 office staff, Hyderabad", buyer: "Director General of Audit, Hyderabad · GeM",
    seller: "New DPIIT startup, ₹12 lakh turnover",
    lesson: "Startups are often exempt. Not always, and page 6 hides a second catch.",
    facts: {
      turnover: [audited("2021-22", 0, true), audited("2022-23", 0, true), audited("2023-24", 1_200_000)],
      experienceYears: 1, startupRecognised: true, supplierRole: "service_provider", entityType: "pvt_ltd",
      answeredAt: at("turnover", "experienceYears", "startupRecognised", "supplierRole", "entityType"),
    },
  },
  {
    slug: "haryana-lodging", hash: "c395508e0ec8414cde45063ce37663ef40a7f012c03de3665f0d3241912703f5",
    title: "Lodging for 500 teachers, Nainital", buyer: "Haryana Tourism Corporation · State portal",
    seller: "Established hotel partnership, ₹72 lakh turnover",
    lesson: "The clause doesn't state the turnover. The figure is in a table on another page.",
    facts: {
      turnover: [audited("2022-23", 6_100_000), audited("2023-24", 7_400_000), audited("2024-25", 8_100_000)],
      entityType: "partnership", incorporatedOn: "2014-08-11", gstRegistered: true, panAvailable: true, registeredInIndia: true, isJointVenture: false,
      answeredAt: at("turnover", "entityType", "incorporatedOn", "gstRegistered", "panAvailable", "registeredInIndia", "isJointVenture"),
    },
  },
];
