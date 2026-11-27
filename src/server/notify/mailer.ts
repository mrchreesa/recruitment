import "server-only";

/** `kind` is a fixed label for logs — never log the subject or body, they can carry sign-in links or codes. */
export type Mail = { kind: string; to: string; subject: string; text: string; html: string; replyTo?: string };

const DEFAULT_FROM = "The JobFather website <notifications@thejobfather-partnership.co.uk>";

/**
 * Sends one email through Resend. Without RESEND_API_KEY outside production it prints the email
 * to the server log instead — so sign-in links work locally with no email setup.
 */
export async function sendMail(mail: Mail): Promise<void> {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    if (process.env.NODE_ENV === "production") {
      console.error(`[mail] RESEND_API_KEY not set — could not send ${mail.kind} email`);
      return;
    }
    console.info(`\n[mail] (dev, not sent) To: ${mail.to}\nSubject: ${mail.subject}\n\n${mail.text}\n`);
    return;
  }
  const { Resend } = await import("resend");
  const { error } = await new Resend(apiKey).emails.send({
    from: process.env.ALERT_EMAIL_FROM ?? DEFAULT_FROM,
    to: [mail.to],
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
  });
  if (error) console.error(`[mail] failed to send ${mail.kind} email`, { name: error.name, message: error.message });
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Minimal branded wrapper for transactional emails. */
export function simpleHtml(paragraphs: string[], button?: { href: string; label: string }): string {
  return `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;color:#14121A;line-height:1.55;max-width:520px">
${paragraphs.map((p) => `<p>${escapeHtml(p)}</p>`).join("\n")}
${
  button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.href)}" style="background:#C4F542;color:#14121A;border:2px solid #14121A;border-radius:999px;padding:12px 22px;font-weight:700;text-decoration:none;display:inline-block">${escapeHtml(button.label)}</a></p>`
    : ""
}
</div>`;
}
