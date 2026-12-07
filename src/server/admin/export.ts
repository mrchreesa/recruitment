import "server-only";
import { formatInTimeZone } from "date-fns-tz";
import { toCsv } from "@/lib/admin/csv";
import { FIELD_LABELS, TYPE_LABEL, type SubmissionType } from "@/lib/forms/definitions";
import type { Db } from "@/server/db/client";
import { activity } from "@/server/db/schema";
import type { Actor } from "./mutations";
import type { exportRows, PlacementRow } from "./views";

const UK = "Europe/London";
const stamp = (d: Date | null | undefined) => (d ? formatInTimeZone(d, UK, "yyyy-MM-dd HH:mm") : "");

const STATUS_TEXT: Record<string, string> = {
  awaiting_payment: "Awaiting payment",
  new: "New",
  tried_calling: "Tried calling",
  contacted: "Contacted",
  in_progress: "In progress",
  placed: "Placed",
  closed: "Closed",
  archived: "Archived",
};

/** Columns every export has; a single-form export adds that form's answers in question order. */
export function submissionsCsv(rows: Awaited<ReturnType<typeof exportRows>>, type: SubmissionType | null): string {
  const answerFields = type ? Object.keys(FIELD_LABELS[type]).filter((f) => !["name", "email", "phone", "company"].includes(f)) : ["message"];
  const headers = [
    "Ref",
    "Form",
    "Status",
    "Close reason",
    "Received",
    "Name",
    "Email",
    "Phone",
    "Company",
    "Area",
    "Sector",
    "Booking time",
    "Meeting type",
    "Assigned to",
    "Follow up",
    "Paid",
    "CV received",
    "Right to work verified",
    ...answerFields.map((f) => (type ? FIELD_LABELS[type][f] : "Message")),
  ];
  const data = rows.map(({ s, assigneeName }) => {
    const payload = s.payload as Record<string, unknown>;
    return [
      s.ref,
      TYPE_LABEL[s.type],
      STATUS_TEXT[s.status],
      s.closeReason ?? "",
      stamp(s.createdAt),
      s.name,
      s.email,
      s.phone,
      s.company,
      s.location,
      s.sector,
      stamp(s.scheduledFor),
      s.meetingType,
      assigneeName,
      stamp(s.followUpAt),
      stamp(s.paidAt),
      stamp(s.cvReceivedAt),
      stamp(s.rightToWorkAt),
      ...answerFields.map((f) => {
        const v = payload[f];
        return v === true ? "Yes" : v === false ? "No" : v;
      }),
    ];
  });
  return toCsv(headers, data);
}

export function placementsCsv(rows: PlacementRow[]): string {
  return toCsv(
    ["Candidate", "Candidate ref", "Phone", "Email", "Employer", "Employer ref", "Sector", "Start date", "End date", "Rotation", "Note", "Recorded by", "Recorded"],
    rows.map((p) => [
      p.candidateName,
      p.candidateRef,
      p.candidatePhone,
      p.candidateEmail,
      p.employerName,
      p.employerRef,
      p.sector,
      p.startDate,
      p.endDate,
      p.rotation,
      p.note,
      p.createdByName,
      stamp(p.createdAt),
    ]),
  );
}

/** Exports leave a trace: who, how many rows, of what — never the contents. */
export async function logExport(db: Db, actor: Pick<Actor, "id">, data: { what: "submissions" | "placements" | "backup"; count: number; view?: string; picked?: boolean }) {
  await db.insert(activity).values({ actorId: actor.id, kind: "exported", data });
}

export function csvResponse(csv: string, filename: string): Response {
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
