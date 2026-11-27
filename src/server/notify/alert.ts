import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { TYPE_LABEL, type SubmissionType } from "@/lib/forms/definitions";
import { siteUrl } from "@/lib/site";

export type AlertInput = {
  id: string;
  ref: string;
  type: SubmissionType;
  name: string;
  email: string;
  phone?: string;
  company?: string;
  /** Bookings only. */
  scheduledFor?: Date | null;
  meetingType?: string;
  topic?: string;
};

type Mail = { subject: string; text: string; html: string };

const DEFAULT_FROM = "The JobFather website <notifications@thejobfather-partnership.co.uk>";
const DEFAULT_TO = "support@thejobfather-partnership.co.uk";

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function when(d: Date | null | undefined): string {
  return d ? formatInTimeZone(d, "Europe/London", "EEE d MMM, h:mmaaa") : "no time picked";
}

/**
 * The team alert for a new submission. Only bookings carry contact details —
 * the team confirms those by hand — every other type sends name, type and a link.
 */
export function buildAlertEmail(input: AlertInput, baseUrl: URL = siteUrl): Mail {
  const link = new URL(`/admin/submissions/${input.id}`, baseUrl).toString();
  const kind = TYPE_LABEL[input.type];

  const rows: [string, string][] =
    input.type === "booking"
      ? [
          ["When", when(input.scheduledFor)],
          ["How", input.meetingType ?? "Not specified"],
          ["Topic", input.topic ?? "Not specified"],
          ["Name", input.name],
          ...(input.company ? ([["Company", input.company]] as [string, string][]) : []),
          ["Phone", input.phone ?? "—"],
          ["Email", input.email],
        ]
      : [
          ["Type", kind],
          ["Name", input.name],
        ];
  rows.push(["Reference", input.ref]);

  const subject =
    input.type === "booking"
      ? `New booking: ${input.name} — ${when(input.scheduledFor)} (${input.ref})`
      : `New ${kind.toLowerCase()}: ${input.name} (${input.ref})`;

  const intro =
    input.type === "booking"
      ? "Someone has booked a consultation on the website. Please get in touch to confirm."
      : `A new ${kind.toLowerCase()} has come in through the website.`;

  const text = [intro, "", ...rows.map(([k, v]) => `${k}: ${v}`), "", `Open it: ${link}`].join("\n");

  const html = `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;color:#14121A;line-height:1.5">
<p>${escapeHtml(intro)}</p>
<table cellpadding="6" style="border-collapse:collapse">${rows
    .map(([k, v]) => `<tr><td style="color:#6b6776;padding-right:16px">${escapeHtml(k)}</td><td><strong>${escapeHtml(v)}</strong></td></tr>`)
    .join("")}</table>
<p><a href="${escapeHtml(link)}" style="color:#6c3cf0">Open in the admin panel</a></p>
</div>`;

  return { subject, text, html };
}

type SendFn = (mail: {
  from: string;
  to: string[];
  replyTo: string;
  subject: string;
  text: string;
  html: string;
}) => Promise<{ error: unknown }>;

/** Emails the team. Without RESEND_API_KEY it logs and skips, so local dev needs no email setup. */
export async function sendAlert(
  input: AlertInput,
  {
    apiKey = process.env.RESEND_API_KEY,
    from = process.env.ALERT_EMAIL_FROM ?? DEFAULT_FROM,
    to = process.env.ALERT_EMAIL_TO ?? DEFAULT_TO,
    baseUrl = siteUrl,
    send,
  }: { apiKey?: string; from?: string; to?: string; baseUrl?: URL; send?: SendFn } = {},
): Promise<{ sent: boolean }> {
  if (!apiKey) {
    console.info(`[alert] RESEND_API_KEY not set — skipped alert for ${input.ref}`);
    return { sent: false };
  }

  const mail = buildAlertEmail(input, baseUrl);
  const deliver: SendFn =
    send ??
    (async (m) => {
      const { Resend } = await import("resend");
      return new Resend(apiKey).emails.send(m);
    });

  const { error } = await deliver({
    from,
    to: to.split(",").map((s) => s.trim()).filter(Boolean),
    replyTo: input.email,
    ...mail,
  });
  if (error) {
    console.error(`[alert] failed to send alert for ${input.ref}`, error);
    return { sent: false };
  }
  return { sent: true };
}
