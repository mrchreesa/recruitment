/** Admin vocabulary shared by the database schema, server logic and browser UI (no server imports here). */

export const USER_ROLES = ["admin", "staff"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const CLOSE_REASONS = ["not_suitable", "no_response", "duplicate", "spam", "other"] as const;
export type CloseReason = (typeof CLOSE_REASONS)[number];

/**
 * Statuses a team member can pick by hand. "placed" arrives with placements (phase 3);
 * "awaiting_payment" is only ever left, via Mark as paid.
 */
export const OPEN_STATUSES = ["new", "tried_calling", "contacted", "in_progress"] as const;
export const MANUAL_STATUSES = [...OPEN_STATUSES, "closed", "archived"] as const;

/** Where a candidate is with an employer they've been put forward to (matching). */
export const MATCH_STAGES = ["suggested", "sent", "interview", "hired", "not_taken"] as const;
export type MatchStage = (typeof MATCH_STAGES)[number];

/** Compliance checks that must all be ticked before a candidate can be put forward or placed. */
export const CANDIDATE_CHECKS = ["cv", "paid", "right_to_work"] as const;
export type CandidateCheck = (typeof CANDIDATE_CHECKS)[number];
