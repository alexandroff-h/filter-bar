import {
  Building2,
  CalendarClock,
  CircleDashed,
  DollarSign,
  History,
  Signpost,
  Type,
  UserRound,
} from "lucide-react";
import type { FilterBarField, FilterPreset } from "@/registry/filter-bar";
import { OWNERS, SOURCES, STAGES, type Deal, type Stage } from "./data";

/** One hue per stage, used as a small dot. Status is the only place hue appears. */
export const STAGE_COLORS: Record<Stage, string> = {
  Lead: "#8f8f8f",
  Qualified: "#3d8bfd",
  Proposal: "#8e6cf0",
  Negotiation: "#e5a01a",
  Won: "#2f9e5b",
  Lost: "#d9534f",
};

export function StageDot({ stage }: { stage: Stage }) {
  return <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ backgroundColor: STAGE_COLORS[stage] }} />;
}

export function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("");
}

export function Avatar({ id, size = 16 }: { id: string; size?: number }) {
  const owner = OWNERS.find((o) => o.id === id);
  if (!owner) return null;
  return (
    <span
      aria-hidden
      className="grid shrink-0 place-items-center rounded-full font-medium text-white"
      style={{ width: size, height: size, fontSize: size * 0.45, backgroundColor: owner.color }}
    >
      {initials(owner.name)}
    </span>
  );
}

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
export const formatUsd = (n: number) => usd.format(n);

/** Field ids double as TanStack column ids and URL keys, so keep them short. */
export const dealFields: FilterBarField<Deal>[] = [
  { id: "name", label: "Deal name", type: "text", aliases: ["name", "deal"], icon: <Type /> },
  { id: "company", label: "Company", type: "text", aliases: ["account"], icon: <Building2 /> },
  {
    id: "stage",
    label: "Stage",
    type: "option",
    icon: <CircleDashed />,
    options: STAGES.map((stage) => ({ value: stage, label: stage, icon: <StageDot stage={stage} /> })),
  },
  {
    id: "owner",
    label: "Owner",
    type: "option",
    aliases: ["person", "rep"],
    accessor: (deal) => deal.owners,
    icon: <UserRound />,
    options: OWNERS.map((owner) => ({ value: owner.id, label: owner.name, icon: <Avatar id={owner.id} /> })),
  },
  { id: "value", label: "Value", type: "number", aliases: ["amount", "size"], format: formatUsd, icon: <DollarSign /> },
  {
    id: "source",
    label: "Source",
    type: "option",
    icon: <Signpost />,
    options: SOURCES.map((source) => ({ value: source, label: source })),
  },
  { id: "close", label: "Close date", type: "date", aliases: ["close", "closing"], accessor: (deal) => deal.closeDate, icon: <CalendarClock /> },
  { id: "activity", label: "Last activity", type: "date", aliases: ["activity"], accessor: (deal) => deal.lastActivity, icon: <History /> },
];

/** One click each; they replace the current filters. Pass `[]` to turn presets off. */
export const PRESETS: FilterPreset[] = [
  {
    id: "closing",
    label: "Closing this month",
    filters: [
      { field: "stage", op: "none_of", value: ["Won", "Lost"] },
      { field: "close", op: "this_month", value: null },
    ],
  },
  {
    id: "stalled",
    label: "Stalled",
    filters: [
      { field: "stage", op: "none_of", value: ["Won", "Lost"] },
      { field: "activity", op: "older_than", value: 14 },
    ],
  },
  {
    id: "big",
    label: "Big in negotiation",
    filters: [
      { field: "stage", op: "is", value: ["Negotiation"] },
      { field: "value", op: "gt", value: 50000 },
    ],
  },
];
