import { issueSignedToken } from "@vercel/blob";
import { handleUploadPresigned, type HandleUploadPresignedBody } from "@vercel/blob/client";
import { adminPath, DOCUMENT_TYPES } from "@/lib/admin/documents";
import { CV_MAX_BYTES, cvUploadPolicy } from "@/lib/forms/cv";
import { getCurrentUser } from "@/server/auth/session";
import { getDb } from "@/server/db/client";
import { blobConfigured } from "@/server/files/blob";
import { clientIp, hashIp, ipSalt } from "@/server/guards/ip";
import { UPLOAD_LIMIT, checkRateLimit } from "@/server/guards/rate-limit";

/** One short-lived, write-only upload URL. Private files never pass through a server action. */
export async function POST(request: Request): Promise<Response> {
  if (!blobConfigured()) return Response.json({ error: "Storage unavailable" }, { status: 503 });
  try {
    const body: HandleUploadPresignedBody = await request.json();
    const result = await handleUploadPresigned({
      request, body,
      getSignedToken: async (pathname) => {
        const internal = adminPath(pathname);
        if (internal && !(await getCurrentUser())) throw new Error("Sign in first");
        const policy = internal
          ? { allowedContentTypes: DOCUMENT_TYPES, maximumSizeInBytes: CV_MAX_BYTES, addRandomSuffix: false }
          : cvUploadPolicy(pathname);
        if (!internal) {
          const ip = clientIp(request.headers);
          const allowed = await checkRateLimit(await getDb(), `upload:${hashIp(ip ?? "unknown", ipSalt())}`, UPLOAD_LIMIT);
          if (!allowed) throw new Error("Upload limit reached");
        }
        const { allowedContentTypes, maximumSizeInBytes } = policy;
        const token = await issueSignedToken({
          operations: ["put"], pathname, allowedContentTypes, maximumSizeInBytes, validUntil: Date.now() + 300_000,
        });
        return { token, urlOptions: { ...policy, allowOverwrite: false } };
      },
    });
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("[upload] Signing failed", error instanceof Error ? error.name : "Unknown");
    return Response.json({ error: "Upload refused" }, { status: 400 });
  }
}
