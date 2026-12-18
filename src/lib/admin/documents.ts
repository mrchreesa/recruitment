import { CV_CONTENT_TYPES, CV_EXTENSIONS, CV_MAX_BYTES } from "@/lib/forms/cv";

export const DOCUMENT_TYPES = [...CV_CONTENT_TYPES, "image/jpeg", "image/png"];
export const DOCUMENT_ACCEPT = [...CV_EXTENSIONS, "jpg", "jpeg", "png"].map((ext) => "." + ext).join(",");

export function documentProblem(name: string, bytes: number) {
  if (!/^.{1,245}\.(pdf|docx?|txt|rtf|jpe?g|png)$/i.test(name) || /[\\/\p{Cc}]/u.test(name)) {
    return "Choose a PDF, Word, RTF, TXT, JPG or PNG file with a short filename.";
  }
  if (!bytes || bytes > CV_MAX_BYTES) return "Choose a non-empty file of up to 10 MB.";
  return null;
}

// Nested paths are separate from the flat public CV upload namespace.
export function adminPath(path: string) {
  return /^cv\/admin\/([a-f0-9-]{36})\/(cv|document)\/[a-f0-9-]{36}\.(pdf|docx?|txt|rtf|jpe?g|png)$/.exec(path);
}
