import "server-only";
import type { SubmissionType } from "@/lib/forms/definitions";
import { parseSubmission } from "@/lib/forms/schemas";
import { HONEYPOT_FIELD, TURNSTILE_FIELD, type SubmitState } from "@/lib/forms/submit-state";
import type { Db } from "@/server/db/client";
import { hashIp } from "@/server/guards/ip";
import type { AlertInput } from "@/server/notify/alert";
import { createSubmission } from "./create";

export type HandleDeps = {
  db: Db;
  verifyTurnstile: (token: string | undefined, ip: string | undefined) => Promise<boolean>;
  /** True if this hit is allowed. */
  checkRateLimit: (key: string) => Promise<boolean>;
  cvExists: (pathname: string) => Promise<boolean>;
  ipSalt: string;
};

export type HandleContext = {
  ip?: string;
  sourcePath?: string;
  referrer?: string;
  utm?: Record<string, string>;
  now?: Date;
};

const NO_ALERT_UNTIL_PAID: ReadonlySet<SubmissionType> = new Set(["candidate_registration", "employer_registration"]);

/**
 * Everything between "the browser sent a form" and "it's saved": bot checks, rate limit,
 * validation, CV check, save. Pure apart from its injected dependencies, so it's tested directly.
 */
export async function handleSubmission(
  deps: HandleDeps,
  type: SubmissionType,
  formData: FormData,
  ctx: HandleContext,
): Promise<{ state: SubmitState; alert?: AlertInput }> {
  const honeypot = formData.get(HONEYPOT_FIELD);
  if (typeof honeypot === "string" && honeypot.trim() !== "") {
    return { state: { status: "success", ref: "" } };
  }

  const token = formData.get(TURNSTILE_FIELD);
  if (!(await deps.verifyTurnstile(typeof token === "string" ? token : undefined, ctx.ip))) {
    return { state: { status: "verification_failed" } };
  }

  const ipHash = hashIp(ctx.ip ?? "unknown", deps.ipSalt);
  if (!(await deps.checkRateLimit(`submit:${ipHash}`))) {
    return { state: { status: "rate_limited" } };
  }

  const parsed = parseSubmission(type, formData, ctx.now);
  if (!parsed.success) return { state: { status: "invalid", fieldErrors: parsed.fieldErrors } };
  const data = parsed.data;

  if (data.cv && !(await deps.cvExists(data.cv.pathname))) {
    if (type === "candidate_registration" && data.answers.noCv !== true) {
      console.warn(`[submit] CV ${data.cv.pathname} not found in storage — rejecting candidate registration`);
      return {
        state: {
          status: "invalid",
          fieldErrors: {
            cvPath: "Your CV didn't finish uploading — please upload it again, or tick that you don't have one yet.",
          },
        },
      };
    }
    console.warn(`[submit] CV ${data.cv.pathname} not found in storage — saving without it`);
    delete data.cv;
  }

  try {
    const { id, ref } = await createSubmission(deps.db, {
      type,
      data,
      meta: { sourcePath: ctx.sourcePath, referrer: ctx.referrer, utm: ctx.utm, ipHash, now: ctx.now },
    });

    const alert: AlertInput | undefined = NO_ALERT_UNTIL_PAID.has(type)
      ? undefined
      : {
          id,
          ref,
          type,
          name: data.name,
          email: data.email,
          phone: data.phone,
          company: data.company,
          scheduledFor: data.scheduledFor,
          meetingType: data.meetingType,
          topic: typeof data.answers.topic === "string" ? data.answers.topic : undefined,
        };

    return { state: { status: "success", ref }, alert };
  } catch (error) {
    console.error(`[submit] failed to save ${type} submission`, error);
    return { state: { status: "error" } };
  }
}
