import { describe, expect, it } from "vitest";
import { formDataToObject, parseSubmission } from "./schemas";

const now = new Date("2026-11-27T10:00:00Z"); // Friday

function fd(entries: Record<string, string | string[]>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(entries)) {
    for (const v of Array.isArray(value) ? value : [value]) data.append(key, v);
  }
  return data;
}

const jobSeeker = {
  name: "  Jordan Okafor ",
  phone: "07984 690625",
  email: "Jordan@Example.COM",
  location: "Croydon",
  workType: "Warehouse & Logistics",
  availability: "Immediately",
  experience: "",
  message: "",
  consent: "on",
};

describe("formDataToObject", () => {
  it("keeps repeated keys and the rotation field as arrays, everything else as strings", () => {
    const obj = formDataToObject(fd({ name: "A", rotation: "Flexible" }));
    expect(obj).toEqual({ name: "A", rotation: ["Flexible"] });
    expect(formDataToObject(fd({ rotation: ["Flexible", "9 hrs × 1 day"] })).rotation).toHaveLength(2);
  });
});

describe("parseSubmission", () => {
  it("accepts a valid job seeker, trimming, lower-casing email and dropping empty optionals", () => {
    const result = parseSubmission("job_seeker", fd({ ...jobSeeker, rotation: ["Flexible"] }), now);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.name).toBe("Jordan Okafor");
    expect(result.data.email).toBe("jordan@example.com");
    expect(result.data.experience).toBeUndefined();
    expect(result.data.rotation).toEqual(["Flexible"]);
    expect(result.data.consent).toBe(true);
    expect(result.data.noCv).toBe(false);
  });

  it("reports field errors by field name", () => {
    const result = parseSubmission(
      "job_seeker",
      fd({ ...jobSeeker, email: "not-an-email", phone: "12", location: "Narnia", consent: "" }),
      now,
    );
    expect(result.success).toBe(false);
    if (result.success) return;
    expect(Object.keys(result.fieldErrors).sort()).toEqual(["consent", "email", "location", "phone"]);
  });

  it("accepts a CV only from our upload folder", () => {
    const ok = parseSubmission(
      "job_seeker",
      fd({ ...jobSeeker, cvPath: "cv/jordan-AbC123.pdf", cvName: "Jordan CV.pdf", cvSize: "20480", cvType: "application/pdf" }),
      now,
    );
    expect(ok.success && ok.data.cv).toEqual({
      pathname: "cv/jordan-AbC123.pdf",
      originalName: "Jordan CV.pdf",
      sizeBytes: 20480,
      contentType: "application/pdf",
    });
    const sneaky = parseSubmission("job_seeker", fd({ ...jobSeeker, cvPath: "../secrets.pdf", cvName: "x" }), now);
    expect(sneaky.success).toBe(false);
  });

  it("validates booking day and slot together", () => {
    const base = { name: "Sarah", email: "s@x.co.uk", phone: "020 7946 0018", consent: "on" };
    const good = parseSubmission("booking", fd({ ...base, day: "2026-12-01", slot: "9:30am", meetingType: "Video call" }), now);
    expect(good.success).toBe(true);
    if (good.success) expect(good.data.scheduledFor?.toISOString()).toBe("2026-12-01T09:30:00.000Z");

    const noSlot = parseSubmission("booking", fd({ ...base, day: "2026-12-01" }), now);
    expect(noSlot.success && noSlot.data.scheduledFor).toBeNull();

    const saturdayWeekdaySlot = parseSubmission("booking", fd({ ...base, day: "2026-12-05", slot: "9:30am" }), now);
    expect(!saturdayWeekdaySlot.success && saturdayWeekdaySlot.fieldErrors.slot).toBeTruthy();

    const sunday = parseSubmission("booking", fd({ ...base, day: "2026-11-29" }), now);
    expect(!sunday.success && sunday.fieldErrors.day).toMatch(/Sunday/);
  });

  it("needs a message for contact but no consent for registrations", () => {
    const contact = parseSubmission("contact", fd({ name: "A", email: "a@b.co", message: " ", consent: "on" }), now);
    expect(!contact.success && contact.fieldErrors.message).toBeTruthy();

    const reg = parseSubmission(
      "employer_registration",
      fd({ company: "Northfield Ltd", name: "Sarah", phone: "020 7946 0018", email: "s@n.co.uk" }),
      now,
    );
    expect(reg.success).toBe(true);
  });

  it("validates combined candidate registration: requires right to work, consent, and either a CV or noCv", () => {
    const base = { ...jobSeeker, rightToWork: "on" };

    const missingCv = parseSubmission("candidate_registration", fd(base), now);
    expect(missingCv.success).toBe(false);
    if (!missingCv.success) expect(missingCv.fieldErrors.cvPath).toMatch(/upload your CV/i);

    const missingRtw = parseSubmission("candidate_registration", fd({ ...jobSeeker, noCv: "on" }), now);
    expect(missingRtw.success).toBe(false);
    if (!missingRtw.success) expect(missingRtw.fieldErrors.rightToWork).toMatch(/right to work/i);

    const withNoCv = parseSubmission("candidate_registration", fd({ ...base, noCv: "on" }), now);
    expect(withNoCv.success).toBe(true);
    if (withNoCv.success) {
      expect(withNoCv.data.noCv).toBe(true);
      expect(withNoCv.data.rightToWork).toBe(true);
      expect(withNoCv.data.consent).toBe(true);
    }

    const withCv = parseSubmission(
      "candidate_registration",
      fd({ ...base, cvPath: "cv/jordan-AbC123.pdf", cvName: "Jordan CV.pdf" }),
      now,
    );
    expect(withCv.success).toBe(true);
    if (withCv.success) expect(withCv.data.cv?.pathname).toBe("cv/jordan-AbC123.pdf");
  });
});
