// Seeded demo data: deals for Acmio, a made-up B2B CRM.
// Fixed seed, so counts never change between reloads. Dates are stored as
// offsets from "today" and resolved on the client, so "this month" stays true.

export const STAGES = [
  "Lead",
  "Qualified",
  "Proposal",
  "Negotiation",
  "Won",
  "Lost",
] as const;
export type Stage = (typeof STAGES)[number];

export const SOURCES = [
  "Inbound",
  "Outbound",
  "Referral",
  "Partner",
  "Event",
] as const;
export type Source = (typeof SOURCES)[number];

export const OWNERS = [
  { id: "anna", name: "Anna Kovalenko", color: "#c2410c" },
  { id: "ben", name: "Ben Hartley", color: "#1d4ed8" },
  { id: "carla", name: "Carla Mendes", color: "#15803d" },
  { id: "dmitri", name: "Dmitri Volkov", color: "#7e22ce" },
  { id: "elena", name: "Elena Rossi", color: "#be123c" },
  { id: "farid", name: "Farid Aziz", color: "#0f766e" },
  { id: "grace", name: "Grace Okafor", color: "#a16207" },
] as const;
export type Owner = (typeof OWNERS)[number];

export type Deal = {
  id: string;
  name: string;
  company: string;
  stage: Stage;
  /** Option, multi: a deal can have more than one owner. */
  owners: string[];
  /** USD, whole dollars. */
  value: number;
  source: Source;
  /** ISO date, YYYY-MM-DD. */
  closeDate: string;
  /** ISO date, YYYY-MM-DD. */
  lastActivity: string;
};

/** mulberry32: tiny seeded PRNG. Same seed, same numbers, every time. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COMPANIES = [
  "Northwind", "Halcyon", "Bluepeak", "Kestrel", "Fernbrook", "Lumio",
  "Orbital", "Tidewater", "Quarry", "Maplewood", "Ironclad", "Sable",
  "Vantage", "Copperleaf", "Riverstone", "Pinecrest", "Alder", "Brightwell",
  "Cinder", "Driftwood", "Evergreen", "Foxglove", "Granite", "Harborview",
  "Juniper", "Keystone", "Larkspur", "Meridian", "Nimbus", "Obsidian",
  "Paragon", "Quill", "Redwood", "Saffron", "Thistle", "Umbra", "Verity",
  "Wildfire", "Yarrow", "Zephyr",
];
const COMPANY_SUFFIX = ["Labs", "Systems", "Group", "Health", "Logistics", "Foods", "Energy", "Capital", "Studio", "Works"];
const DEAL_KINDS = [
  "Annual plan", "Team expansion", "Pilot", "Platform migration", "Renewal",
  "Enterprise rollout", "Add-on seats", "Integration project", "Pro upgrade",
  "Multi-year contract",
];

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)];
}

/** Skewed low: most deals are small, a few are big. 1,000 to 250,000. */
function skewedValue(rand: () => number) {
  const raw = 1000 + Math.pow(rand(), 3.2) * 249000;
  // Round to something that looks like a quote, not a calculation.
  const step = raw < 10000 ? 250 : raw < 60000 ? 500 : 1000;
  return Math.min(250000, Math.max(1000, Math.round(raw / step) * step));
}

/**
 * Deal names are unique: two "Cinder Foods · Pilot" rows read as a bug. On a
 * clash, step to the next kind. No extra random draws, so the rest of the
 * data stays the same.
 */
function uniqueName(taken: Set<string>, company: string, rand: () => number) {
  let kind = Math.floor(rand() * DEAL_KINDS.length);
  while (taken.has(`${company} · ${DEAL_KINDS[kind]}`)) {
    kind = (kind + 1) % DEAL_KINDS.length;
  }
  const name = `${company} · ${DEAL_KINDS[kind]}`;
  taken.add(name);
  return name;
}

type DealSeed = Omit<Deal, "closeDate" | "lastActivity"> & {
  /** Days from today. Negative is the past. */
  closeOffset: number;
  activityOffset: number;
};

const SEED = 20261218;
const DEAL_COUNT = 200;

function buildSeeds(): DealSeed[] {
  const rand = mulberry32(SEED);
  const seeds: DealSeed[] = [];
  const names = new Set<string>();

  for (let i = 0; i < DEAL_COUNT; i++) {
    const company = `${pick(rand, COMPANIES)} ${pick(rand, COMPANY_SUFFIX)}`;
    const stageRoll = rand();
    const stage: Stage =
      stageRoll < 0.16 ? "Lead"
      : stageRoll < 0.34 ? "Qualified"
      : stageRoll < 0.5 ? "Proposal"
      : stageRoll < 0.64 ? "Negotiation"
      : stageRoll < 0.84 ? "Won"
      : "Lost";

    const ownerCount = rand() < 0.22 ? 2 : 1;
    const owners: string[] = [];
    while (owners.length < ownerCount) {
      const id = pick(rand, OWNERS).id;
      if (!owners.includes(id)) owners.push(id);
    }

    const closed = stage === "Won" || stage === "Lost";
    // Closed deals closed in the past; open deals close in the next ~90 days.
    const closeOffset = closed
      ? -Math.floor(2 + rand() * 120)
      : Math.floor(3 + rand() * 90);
    const activityOffset = -Math.floor(rand() * (closed ? 40 : 12));

    seeds.push({
      id: `deal-${String(i + 1).padStart(3, "0")}`,
      name: uniqueName(names, company, rand),
      company,
      stage,
      owners,
      value: skewedValue(rand),
      source: pick(rand, SOURCES),
      closeOffset,
      activityOffset,
    });
  }

  // Stories. These overwrite the first few deals of each kind so the demo
  // has something to find, whatever the seed rolls. (The cluster closing this
  // month depends on today's date, so buildDeals() handles it.)

  // Stalled: open deals with no activity for 15 to 45 days.
  const open = seeds.filter((s) => s.stage !== "Won" && s.stage !== "Lost");
  open.slice(0, 22).forEach((s, i) => {
    s.activityOffset = -(15 + ((i * 7) % 31));
  });

  // A few big ones in Negotiation.
  const negotiation = seeds.filter((s) => s.stage === "Negotiation");
  [185000, 142000, 98000, 76000, 64000].forEach((value, i) => {
    if (negotiation[i]) {
      negotiation[i].value = value;
      negotiation[i].activityOffset = -Math.floor(1 + i * 1.5);
    }
  });

  return seeds;
}

const SEEDS = buildSeeds();

function toISO(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function addDays(base: Date, days: number) {
  const next = new Date(base);
  next.setDate(next.getDate() + days);
  return next;
}

/**
 * Resolve the seeded deals against a "today". Pass the same date and you get
 * the same rows. Defaults to the real today, so call it on the client.
 */
export function buildDeals(today: Date = new Date()): Deal[] {
  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  const endOfMonth = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  const daysIntoMonth = daysBetween(startOfMonth, startOfToday);
  const daysLeftInMonth = daysBetween(startOfToday, endOfMonth);

  let cluster = 0;
  return SEEDS.map((seed) => {
    const n = Number(seed.id.slice(5));
    const open = seed.stage !== "Won" && seed.stage !== "Lost";
    let closeOffset = seed.closeOffset;

    if (open && n % 4 === 0 && cluster < 18) {
      // Cluster: every 4th open deal (up to 18) closes before the month ends.
      closeOffset = (cluster * 3) % (daysLeftInMonth + 1);
      cluster++;
    } else if (!open && n % 5 === 0) {
      // Some closed deals closed earlier this month.
      closeOffset = -(n % (daysIntoMonth + 1));
    }

    return {
      id: seed.id,
      name: seed.name,
      company: seed.company,
      stage: seed.stage,
      owners: seed.owners,
      value: seed.value,
      source: seed.source,
      closeDate: toISO(addDays(startOfToday, closeOffset)),
      lastActivity: toISO(addDays(startOfToday, seed.activityOffset)),
    };
  });
}

function daysBetween(from: Date, to: Date) {
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}
