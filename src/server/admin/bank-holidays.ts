import "server-only";

/**
 * England & Wales bank holidays (YYYY-MM-DD), from GOV.UK's public feed, cached for a day.
 * Falls back to a built-in list if the feed can't be reached, so the response timer never breaks.
 */
const FALLBACK = [
  "2026-01-01", "2026-04-03", "2026-04-06", "2026-05-04", "2026-05-25", "2026-08-31", "2026-12-25", "2026-12-28",
  "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
];

export async function bankHolidays(): Promise<Set<string>> {
  try {
    const res = await fetch("https://www.gov.uk/bank-holidays.json", {
      next: { revalidate: 86_400 },
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = (await res.json()) as { "england-and-wales"?: { events?: { date?: string }[] } };
    const dates = (data["england-and-wales"]?.events ?? []).map((e) => e.date).filter((d): d is string => /^\d{4}-\d{2}-\d{2}$/.test(d ?? ""));
    if (dates.length) return new Set(dates);
    throw new Error("empty feed");
  } catch (error) {
    console.warn("[bank-holidays] using built-in list:", error instanceof Error ? error.message : error);
    return new Set(FALLBACK);
  }
}
