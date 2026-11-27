import { csvFilename } from "@/lib/admin/csv";
import { csvResponse, logExport, placementsCsv } from "@/server/admin/export";
import { listPlacements } from "@/server/admin/views";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

export async function GET(request: Request): Promise<Response> {
  const me = await getCurrentUser();
  if (!me) return new Response("Sign in first.", { status: 401 });
  const params = new URL(request.url).searchParams;
  const db = await getDb();
  const rows = await listPlacements(db, { month: params.get("month"), employer: params.get("employer") }, 5000);
  await logExport(db, me, { what: "placements", count: rows.length });
  return csvResponse(placementsCsv(rows), csvFilename(`placements${params.get("month") ? ` ${params.get("month")}` : ""}`));
}
