import "server-only";
import { sql } from "drizzle-orm";
import { CONSENT_TEXT, FIELD_LABELS, REF_PREFIX, initialStatus, type SubmissionType } from "@/lib/forms/definitions";
import { normalisePhone } from "@/lib/forms/phone";
import type { SubmissionData } from "@/lib/forms/schemas";
import type { Db } from "@/server/db/client";
import { REF_SEQUENCE, activity, files, submissions } from "@/server/db/schema";

export type SubmissionMeta = {
  sourcePath?: string;
  referrer?: string;
  utm?: Record<string, string>;
  ipHash?: string;
  /** Injectable clock for tests. */
  now?: Date;
};

export type CreatedSubmission = { id: string; ref: string };

/** Saves one submission — row, CV file record and "created" event — in a single transaction. */
export async function createSubmission(
  db: Db,
  input: { type: SubmissionType; data: SubmissionData; meta: SubmissionMeta },
): Promise<CreatedSubmission> {
  const { type, data, meta } = input;
  const now = meta.now ?? new Date();

  return db.transaction(async (tx) => {
    // Both drivers (node-postgres, PGlite) return `{ rows }`; the shared Db type can't express that.
    const seq = (await tx.execute(sql`select nextval(${sql.raw(`'${REF_SEQUENCE[type]}'`)}) as n`)) as unknown as {
      rows: { n: string | number }[];
    };
    const ref = `${REF_PREFIX[type]}-${String(seq.rows[0].n).padStart(4, "0")}`;

    const labels = Object.fromEntries(
      Object.entries(FIELD_LABELS[type]).filter(([field]) => field in data.answers),
    );

    const [row] = await tx
      .insert(submissions)
      .values({
        ref,
        type,
        status: initialStatus(type),
        name: data.name,
        email: data.email,
        phone: data.phone ?? null,
        phoneNormalised: data.phone ? normalisePhone(data.phone) : null,
        company: data.company ?? null,
        location: data.location ?? null,
        sector: data.sector ?? null,
        scheduledFor: data.scheduledFor ?? null,
        meetingType: data.meetingType ?? null,
        payload: data.answers,
        labels,
        cvReceivedAt: data.cv ? now : null,
        consentAt: data.consent ? now : null,
        consentText: data.consent ? (CONSENT_TEXT[type] ?? null) : null,
        sourcePath: meta.sourcePath ?? null,
        referrer: meta.referrer ?? null,
        utm: meta.utm && Object.keys(meta.utm).length ? meta.utm : null,
        ipHash: meta.ipHash ?? null,
        createdAt: now,
        updatedAt: now,
        lastActivityAt: now,
      })
      .returning({ id: submissions.id });

    if (data.cv) {
      await tx.insert(files).values({
        submissionId: row.id,
        blobPathname: data.cv.pathname,
        originalName: data.cv.originalName,
        contentType: data.cv.contentType ?? null,
        sizeBytes: data.cv.sizeBytes ?? null,
        createdAt: now,
      });
    }

    await tx.insert(activity).values({ submissionId: row.id, kind: "created", data: { type }, createdAt: now });

    return { id: row.id, ref };
  });
}
