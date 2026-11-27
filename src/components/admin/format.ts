import { formatInTimeZone } from "date-fns-tz";

const UK = "Europe/London";

/** "just now", "5m ago", "3h ago", "2d ago", then "12 Nov". */
export function ago(date: Date, now: Date = new Date()): string {
  const s = Math.round((now.getTime() - date.getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d ago`;
  return formatInTimeZone(date, UK, "d MMM");
}

/** "Tue 1 Dec, 9:30am" in UK time. */
export function when(date: Date): string {
  return formatInTimeZone(date, UK, "EEE d MMM, h:mmaaa");
}

/** Full timestamp for tooltips: "Tue 1 Dec 2026, 9:30am". */
export function exact(date: Date): string {
  return formatInTimeZone(date, UK, "EEE d MMM yyyy, h:mmaaa");
}

export function fileSize(bytes: number | null): string {
  if (!bytes) return "";
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}
