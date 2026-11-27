/**
 * CV upload rules, shared by the browser (pre-checks, naming) and the upload route (what gets a token).
 */

export const CV_MAX_BYTES = 10 * 1024 * 1024;
export const CV_EXTENSIONS = ["pdf", "doc", "docx", "rtf", "txt"] as const;
export const CV_ACCEPT = CV_EXTENSIONS.map((e) => `.${e}`).join(",");
export const CV_CONTENT_TYPES = [
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/rtf",
  "text/rtf",
  "text/plain",
];

/** Orphaned uploads (form never submitted) are removed after this long. */
export const ORPHAN_AFTER_MS = 24 * 3_600_000;

const PATH_PATTERN = new RegExp(`^cv/[a-z0-9-]{1,60}\\.(${CV_EXTENSIONS.join("|")})$`);

function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

/** "Jordan CV (final).PDF" → "cv/jordan-cv-final.pdf". Storage adds a random suffix on top. */
export function cvBlobPath(fileName: string): string {
  const ext = extensionOf(fileName);
  const base = fileName
    .slice(0, fileName.length - (ext ? ext.length + 1 : 0))
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `cv/${base || "cv"}.${ext}`;
}

/** A friendly reason the file can't be uploaded, or null. */
export function cvFileProblem(file: { name: string; size: number }): string | null {
  if (!(CV_EXTENSIONS as readonly string[]).includes(extensionOf(file.name))) {
    return "Please upload a PDF, DOC, DOCX, RTF or TXT file.";
  }
  if (file.size > CV_MAX_BYTES) return "That file is over 10MB — please upload a smaller version.";
  if (file.size === 0) return "That file looks empty — please try another.";
  return null;
}

/** Token options for a browser upload; throws for any path the form wouldn't produce. */
export function cvUploadPolicy(pathname: string) {
  if (!PATH_PATTERN.test(pathname)) throw new Error("Invalid upload path");
  return {
    allowedContentTypes: CV_CONTENT_TYPES,
    maximumSizeInBytes: CV_MAX_BYTES,
    addRandomSuffix: true,
  };
}

/** Uploaded CVs no submission points to, once they're old enough that nobody is mid-form. */
export function findOrphans(
  blobs: { pathname: string; uploadedAt: Date }[],
  referenced: ReadonlySet<string>,
  now: Date = new Date(),
): string[] {
  const cutoff = now.getTime() - ORPHAN_AFTER_MS;
  return blobs
    .filter((b) => !referenced.has(b.pathname) && b.uploadedAt.getTime() < cutoff)
    .map((b) => b.pathname);
}
