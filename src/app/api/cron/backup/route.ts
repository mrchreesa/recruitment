import { runBackup } from "@/server/backup/backup";
import { getDb } from "@/server/db/client";
import { blobConfigured } from "@/server/files/blob";

/** Weekly (see vercel.json): a full data snapshot to the private Blob store, keeping the last 8. */
export async function GET(request: Request): Promise<Response> {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  if (!blobConfigured()) return Response.json({ skipped: "blob not configured" });
  const result = await runBackup(await getDb());
  return Response.json(result);
}
