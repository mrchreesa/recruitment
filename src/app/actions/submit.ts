"use server";

import { headers } from "next/headers";
import { after } from "next/server";
import { isSubmissionType, type SubmissionType } from "@/lib/forms/definitions";
import type { SubmitState } from "@/lib/forms/submit-state";
import { getDb } from "@/server/db/client";
import { cvExists } from "@/server/files/blob";
import { clientIp, ipSalt } from "@/server/guards/ip";
import { SUBMIT_LIMIT, checkRateLimit } from "@/server/guards/rate-limit";
import { verifyTurnstile } from "@/server/guards/turnstile";
import { sendAlert } from "@/server/notify/alert";
import { handleSubmission } from "@/server/submissions/handle";

/** The page the form was on, and any utm_* tags it was reached with. */
function sourceFrom(referer: string | null): { sourcePath?: string; utm?: Record<string, string> } {
  if (!referer) return {};
  try {
    const url = new URL(referer);
    const utm = Object.fromEntries([...url.searchParams].filter(([k]) => k.startsWith("utm_")).map(([k, v]) => [k, v.slice(0, 200)]));
    return { sourcePath: url.pathname, utm };
  } catch {
    return {};
  }
}

/**
 * Saves a public form submission. Bound to a form type on the client:
 * `useActionState(submitForm.bind(null, "contact"), IDLE)`.
 */
export async function submitForm(type: SubmissionType, _prev: SubmitState, formData: FormData): Promise<SubmitState> {
  if (!isSubmissionType(type)) return { status: "error" };

  const h = await headers();
  const ip = clientIp(h);

  let db;
  try {
    db = await getDb();
  } catch (error) {
    console.error("[submit] database unavailable", error);
    return { status: "error" };
  }

  const { state, alert } = await handleSubmission(
    {
      db,
      verifyTurnstile: (token, visitorIp) => verifyTurnstile({ token, ip: visitorIp }),
      checkRateLimit: (key) => checkRateLimit(db, key, SUBMIT_LIMIT),
      cvExists,
      ipSalt: ipSalt(),
    },
    type,
    formData,
    { ip, ...sourceFrom(h.get("referer")) },
  );

  if (alert) after(() => sendAlert(alert));
  return state;
}
