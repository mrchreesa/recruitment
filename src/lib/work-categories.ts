// These numbers are permanent references for the team, independent of display order.
export const workCategories = [
  { number: 1, name: "Warehouse & Logistics", short: "Warehouse" },
  { number: 2, name: "Hospitality & Events", short: "Hospitality" },
  { number: 3, name: "Health & Social Care", short: "Care" },
  { number: 4, name: "Construction & Trades", short: "Construction" },
  { number: 5, name: "Retail & Customer Service", short: "Retail" },
  { number: 6, name: "Driving & Delivery", short: "Driving" },
  { number: 7, name: "Manufacturing & Production", short: "Manufacturing" },
  { number: 8, name: "Office & Admin", short: "Office" },
];

export const categoryNumbers = workCategories.map((c) => c.number);

// Null means untouched. An explicit empty list means the team cleared the choice.
export function candidateCategories(row: { categories: number[] | null; sector: string | null }): number[] {
  if (row.categories !== null) return row.categories;
  const original = workCategories.find((c) => c.name === row.sector);
  return original ? [original.number] : [];
}

export function categoryNames(numbers: number[]) {
  return workCategories.filter((c) => numbers.includes(c.number)).map((c) => c.number + " · " + c.name);
}

export function validCategories(value: unknown): value is number[] {
  return Array.isArray(value) && value.length <= categoryNumbers.length &&
    value.every((n) => categoryNumbers.includes(n)) && new Set(value).size === value.length;
}

export function waitingTime(since: Date, now: Date) {
  const hours = Math.max(0, Math.floor((now.getTime() - since.getTime()) / 3_600_000));
  if (hours < 1) return "Waiting under 1 hour";
  if (hours < 24) return `Waiting ${hours} hour${hours === 1 ? "" : "s"}`;
  const days = Math.floor(hours / 24);
  return `Waiting ${days} day${days === 1 ? "" : "s"}`;
}
