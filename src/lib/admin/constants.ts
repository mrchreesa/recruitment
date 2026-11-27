/** Admin vocabulary shared by the database schema, server logic and browser UI (no server imports here). */

export const USER_ROLES = ["admin", "staff"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const CLOSE_REASONS = ["not_suitable", "no_response", "duplicate", "spam", "other"] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

/**
 * Statuses a team member can pick by hand. "placed" arrives with placements (phase 3);
 * "awaiting_payment" is only ever left, via Mark as paid.
 */
export const MANUAL_STATUSES = ["new", "tried_calling", "contacted", "in_progress", "closed", "archived"] as const;
