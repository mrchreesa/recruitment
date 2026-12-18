import "server-only";
import { BlobNotFoundError, head } from "@vercel/blob";

export function blobConfigured(): boolean {
  return Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
}

/** Whether an uploaded file really exists in our store (guards against forged CV paths). */
export async function cvExists(pathname: string): Promise<boolean> {
  if (!blobConfigured()) return false;
  try {
    await head(pathname);
    return true;
  } catch (error) {
    if (error instanceof BlobNotFoundError) return false;
    console.error("[blob] could not check CV", error);
    return false;
  }
}
