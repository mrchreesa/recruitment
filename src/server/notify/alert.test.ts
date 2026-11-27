import { describe, expect, it, vi } from "vitest";
import { buildAlertEmail, sendAlert, type AlertInput } from "./alert";

const base = new URL("https://thejobfather.example");

const jobSeeker: AlertInput = {
  id: "11111111-1111-1111-1111-111111111111",
  ref: "JS-0007",
  type: "job_seeker",
  name: "Jordan <b>Okafor</b>",
  email: "jordan@example.com",
  phone: "07984 690625",
};

const booking: AlertInput = {
  id: "22222222-2222-2222-2222-222222222222",
  ref: "BK-0003",
  type: "booking",
  name: "Sarah Whitfield",
  email: "sarah@northfield.co.uk",
  phone: "020 7946 0018",
  company: "Northfield Logistics",
  scheduledFor: new Date("2026-12-01T09:30:00Z"),
  meetingType: "Video call",
  topic: "Registering my company",
};

describe("buildAlertEmail", () => {
  it("keeps contact details out of non-booking alerts and links to the record", () => {
    const mail = buildAlertEmail(jobSeeker, base);
    expect(mail.subject).toBe("New job seeker: Jordan <b>Okafor</b> (JS-0007)");
    expect(mail.text).toContain("https://thejobfather.example/admin/submissions/11111111-1111-1111-1111-111111111111");
    for (const body of [mail.text, mail.html]) {
      expect(body).not.toContain("jordan@example.com");
      expect(body).not.toContain("07984");
    }
    expect(mail.html).toContain("Jordan &lt;b&gt;Okafor&lt;/b&gt;");
    expect(mail.html).not.toContain("<b>Okafor</b>");
  });

  it("includes what the team needs to confirm a booking", () => {
    const mail = buildAlertEmail(booking, base);
    expect(mail.subject).toBe("New booking: Sarah Whitfield — Tue 1 Dec, 9:30am (BK-0003)");
    for (const expected of ["020 7946 0018", "sarah@northfield.co.uk", "Northfield Logistics", "Video call", "Registering my company", "Tue 1 Dec, 9:30am"]) {
      expect(mail.text).toContain(expected);
      expect(mail.html).toContain(expected);
    }
  });

  it("says when a booking has no time picked", () => {
    const mail = buildAlertEmail({ ...booking, scheduledFor: null }, base);
    expect(mail.subject).toBe("New booking: Sarah Whitfield — no time picked (BK-0003)");
  });
});

describe("sendAlert", () => {
  it("skips quietly without an API key", async () => {
    const send = vi.fn();
    expect(await sendAlert(jobSeeker, { apiKey: undefined, send })).toEqual({ sent: false });
    expect(send).not.toHaveBeenCalled();
  });

  it("sends from the notifications address to the team, replying to the submitter", async () => {
    const send = vi.fn(async () => ({ error: null }));
    await sendAlert(booking, { apiKey: "re_test", send, baseUrl: base });
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        from: "The JobFather website <notifications@thejobfather-partnership.co.uk>",
        to: ["support@thejobfather-partnership.co.uk"],
        replyTo: "sarah@northfield.co.uk",
        subject: expect.stringContaining("BK-0003"),
      }),
    );
  });
});
