import type { FieldDef } from "@/registry/filter-bar/core";

export type Row = {
  name: string;
  company: string;
  stage: string;
  owners: string[];
  value: number | null;
  source: string;
  closeDate: string;
  lastActivity: string;
};

export const NOW = new Date(2026, 11, 10, 15, 30); // Thu 10 Dec 2026, local

export const fields: FieldDef<Row>[] = [
  { id: "name", label: "Deal name", type: "text", aliases: ["name", "deal"] },
  { id: "company", label: "Company", type: "text" },
  {
    id: "stage",
    label: "Stage",
    type: "option",
    options: ["Lead", "Qualified", "Proposal", "Negotiation", "Won", "Lost"].map((s) => ({ value: s, label: s })),
  },
  {
    id: "owner",
    label: "Owner",
    type: "option",
    accessor: (row) => row.owners,
    options: [
      { value: "anna", label: "Anna Kovalenko" },
      { value: "ben", label: "Ben Hartley" },
      { value: "carla", label: "Carla Mendes" },
      { value: "farid", label: "Farid Aziz" },
    ],
  },
  { id: "value", label: "Value", type: "number", format: (n) => `$${n.toLocaleString("en-US")}` },
  {
    id: "source",
    label: "Source",
    type: "option",
    options: ["Inbound", "Outbound", "Referral", "Partner", "Event"].map((s) => ({ value: s, label: s })),
  },
  { id: "closeDate", label: "Close date", type: "date", aliases: ["close"] },
  { id: "lastActivity", label: "Last activity", type: "date", aliases: ["activity"] },
];

const base: Row = {
  name: "Northwind · Pilot",
  company: "Northwind Labs",
  stage: "Lead",
  owners: ["anna"],
  value: 10000,
  source: "Inbound",
  closeDate: "2026-12-20",
  lastActivity: "2026-12-08",
};

export const rows: Row[] = [
  base,
  { ...base, name: "Halcyon · Renewal", company: "Halcyon Health", stage: "Negotiation", owners: ["ben"], value: 185000, closeDate: "2026-12-12", lastActivity: "2026-11-01" },
  { ...base, name: "Bluepeak · Annual plan", company: "Bluepeak Energy", stage: "Won", owners: ["anna", "carla"], value: 64000, closeDate: "2026-11-30", lastActivity: "2026-11-28" },
  { ...base, name: "Kestrel · Pilot", company: "Kestrel Works", stage: "Lost", owners: ["farid"], value: 2500, closeDate: "2026-12-01", lastActivity: "2026-10-10" },
  { ...base, name: "José's deal", company: "Café Olé", stage: "Negotiation", owners: [], value: null, closeDate: "2027-01-15", lastActivity: "2026-12-10" },
];
