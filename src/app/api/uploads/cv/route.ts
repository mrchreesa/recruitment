import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { cvUploadPolicy } from "@/lib/forms/cv";
import { getDb } from "@/server/db/client";
import { blobConfigured } from "@/server/files/blob";
import { clientIp, hashIp, ipSalt } from "@/server/guards/ip";
import { UPLOAD_LIMIT, checkRateLimit } from "@/server/guards/rate-limit";

/**
 * Issues short-lived tokens so the browser can upload a CV straight to the private Blob store
 * (CVs can be up to 10MB, far over the Server Action body limit). Only `cv/*.pdf|doc|docx|rtf|txt`
 * paths, capped size, random suffix, rate-limited per visitor.
 */
export async function POST(request: Request): Promise<Response> {
  if (!blobConfigured()) {
    return Response.json({ error: "CV uploads aren't set up yet." }, { status: 503 });
  }

  const body = (await request.json()) as HandleUploadBody;
  const ip = clientIp(request.headers);

  try {
    const result = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const db = await getDb();
        const allowed = await checkRateLimit(db, `upload:${hashIp(ip ?? "unknown", ipSalt())}`, UPLOAD_LIMIT);
        if (!allowed) throw new Error("Too many uploads — please wait a few minutes.");
        return cvUploadPolicy(pathname);
      },
    });
    return Response.json(result);
  } catch (error) {
    // 400 tells the uploader (and Vercel's retry logic) not to retry.
    return Response.json({ error: error instanceof Error ? error.message : "Upload refused" }, { status: 400 });
  }
}
