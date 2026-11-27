import { csvFilename } from "@/lib/admin/csv";
import { loadInboxParams } from "@/lib/admin/search-params";
import { isSubmissionType, TYPE_LABEL } from "@/lib/forms/definitions";
import { csvResponse, logExport, submissionsCsv } from "@/server/admin/export";
import { exportRows } from "@/server/admin/views";
import { BULK_LIMIT } from "@/server/admin/workflow";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

const UUID = /^[0-9a-f-]{36}$/i;

/** GET: everything matching the current inbox filters (the query string). */
export async function GET(request: Request): Promise<Response> {
  const me = await getCurrentUser();
  if (!me) return new Response("Sign in first.", { status: 401 });
  const filters = loadInboxParams(new URL(request.url).searchParams);
  const db = await getDb();
  const rows = await exportRows(db, { filters }, me.id);
  const type = filters.view === "all" ? null : filters.view;
  await logExport(db, me, { what: "submissions", count: rows.length, view: filters.view });
  return csvResponse(submissionsCsv(rows, type), csvFilename(type ? TYPE_LABEL[type] : "submissions"));
}

/** POST: just the rows picked in the list (form field `ids`, repeated). */
export async function POST(request: Request): Promise<Response> {
  const me = await getCurrentUser();
  if (!me) return new Response("Sign in first.", { status: 401 });
  const form = await request.formData();
  const ids = form.getAll("ids").map(String).filter((id) => UUID.test(id)).slice(0, BULK_LIMIT);
  const view = String(form.get("view") ?? "");
  const type = isSubmissionType(view) ? view : null;
  const db = await getDb();
  const rows = await exportRows(db, { ids }, me.id);
  await logExport(db, me, { what: "submissions", count: rows.length, view: type ?? "all", picked: true });
  return csvResponse(submissionsCsv(rows, type && rows.every((r) => r.s.type === type) ? type : null), csvFilename(type ? `${TYPE_LABEL[type]} selected` : "selected"));
}
