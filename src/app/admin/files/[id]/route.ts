import { get } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { activity, files } from "@/server/db/schema";

/**
 * Streams a CV from the private Blob store to a signed-in team member — never a public or
 * long-lived URL. Every view or download is logged against the submission.
 * PDFs open inline (for the preview); other formats download. `?download=1` forces a download.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return new Response("Not signed in", { status: 401 });

  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });

  const db = await getDb();
  const [file] = await db.select().from(files).where(eq(files.id, id));
  if (!file) return new Response("Not found", { status: 404 });

  const blob = await get(file.blobPathname, { access: "private" });
  if (!blob || blob.statusCode !== 200) return new Response("This file is no longer in storage.", { status: 404 });

  const download = new URL(request.url).searchParams.has("download");
  await db.insert(activity).values({
    submissionId: file.submissionId,
    actorId: user.id,
    kind: "cv_viewed",
    data: { fileId: file.id, download, isCv: file.isCv },
  });

  const previewable = ["application/pdf", "image/jpeg", "image/png", "text/plain"].includes(blob.blob.contentType);
  const safeName = file.originalName.replace(/[^\w.\- ]+/g, "_").slice(0, 120) || "cv";
  const disposition = previewable && !download ? "inline" : "attachment";

  return new Response(blob.stream, {
    headers: {
      "Content-Type": blob.blob.contentType,
      "Content-Disposition": `${disposition}; filename="${safeName}"; filename*=UTF-8''${encodeURIComponent(file.originalName)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      // A CV is shown inside our own page only, and can't run anything.
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'",
    },
  });
}
