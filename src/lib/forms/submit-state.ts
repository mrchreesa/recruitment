/** What a form submission returns to the browser. Shared by the server action and the form UI. */
export type SubmitState =
  | { status: "idle" }
  | { status: "success"; ref: string }
  | { status: "invalid"; fieldErrors: Record<string, string> }
  | { status: "verification_failed" }
  | { status: "rate_limited" }
  | { status: "error" };

export const IDLE: SubmitState = { status: "idle" };

/** Hidden trap field; real people never see or fill it. */
export const HONEYPOT_FIELD = "website";
/** Field the Turnstile widget adds to the form. */
export const TURNSTILE_FIELD = "cf-turnstile-response";
