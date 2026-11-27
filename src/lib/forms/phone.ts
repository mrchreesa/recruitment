import { parsePhoneNumberFromString } from "libphonenumber-js/min";

/** E.164 form (+447…) for a UK-default number, or null when it isn't a real number. Used for search and matching. */
export function normalisePhone(raw: string): string | null {
  const parsed = parsePhoneNumberFromString(raw.trim(), "GB");
  return parsed?.isValid() ? parsed.number : null;
}

/**
 * Loose check for form input: the right shape and length for a phone number.
 * Deliberately looser than `normalisePhone` so an unusual-but-real number is never refused.
 */
export function isPlausiblePhone(raw: string): boolean {
  return parsePhoneNumberFromString(raw.trim(), "GB")?.isPossible() ?? false;
}
