import { get } from "@vercel/blob";
import { BACKUP_PREFIX } from "@/server/backup/backup";
import { logExport } from "@/server/admin/export";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";

/** Admins only: streams one backup file. Downloads are logged like any export. */
export async function GET(request: Request): Promise<Response> {
  const me = await getCurrentUser();
  if (!me) return new Response("Sign in first.", { status: 401 });
  if (me.role !== "admin") return new Response("Admins only.", { status: 403 });

  const pathname = new URL(request.url).searchParams.get("path") ?? "";
  if (!pathname.startsWith(BACKUP_PREFIX) || !/^backups\/[\w.-]+\.json\.gz$/.test(pathname)) {
    return new Response("Not found", { status: 404 });
  }
  const result = await get(pathname, { access: "private" }).catch(() => null);
  if (!result || result.statusCode !== 200 || !result.stream) return new Response("Not found", { status: 404 });

  await logExport(await getDb(), me, { what: "backup", count: 1 });
  return new Response(result.stream, {
    headers: {
      "Content-Type": "application/gzip",
      "Content-Disposition": `attachment; filename="${pathname.slice(BACKUP_PREFIX.length)}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
