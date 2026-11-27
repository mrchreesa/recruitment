import { describe, expect, it } from "vitest";
import { CV_MAX_BYTES, cvBlobPath, cvFileProblem, cvUploadPolicy, findOrphans } from "./cv";

describe("cvBlobPath", () => {
  it("makes a safe, lower-case path under cv/ keeping the extension", () => {
    expect(cvBlobPath("Jordan Okafor CV (final).PDF")).toBe("cv/jordan-okafor-cv-final.pdf");
    expect(cvBlobPath("../../etc/passwd.docx")).toBe("cv/etc-passwd.docx");
    expect(cvBlobPath("Ünïcødé.doc")).toBe("cv/n-c-d.doc");
    expect(cvBlobPath("!!!.txt")).toBe("cv/cv.txt");
  });
});

describe("cvFileProblem", () => {
  it("accepts CV formats up to 10 MB and explains anything else", () => {
    expect(cvFileProblem({ name: "cv.pdf", size: 1000 })).toBeNull();
    expect(cvFileProblem({ name: "cv.png", size: 1000 })).toMatch(/PDF, DOC/);
    expect(cvFileProblem({ name: "cv.pdf", size: CV_MAX_BYTES + 1 })).toMatch(/10MB/);
  });
});

describe("cvUploadPolicy", () => {
  it("issues a private, size-capped, randomised token only for paths we generate", () => {
    expect(cvUploadPolicy("cv/jordan-cv.pdf")).toEqual({
      allowedContentTypes: expect.arrayContaining(["application/pdf"]),
      maximumSizeInBytes: CV_MAX_BYTES,
      addRandomSuffix: true,
    });
    expect(() => cvUploadPolicy("public/evil.html")).toThrow();
    expect(() => cvUploadPolicy("cv/evil.html")).toThrow();
  });
});

describe("findOrphans", () => {
  const now = new Date("2026-11-27T03:00:00Z");
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

  it("picks unreferenced CVs older than a day", () => {
    const blobs = [
      { pathname: "cv/kept-a1.pdf", uploadedAt: hoursAgo(48) },
      { pathname: "cv/abandoned-b2.pdf", uploadedAt: hoursAgo(25) },
      { pathname: "cv/fresh-c3.pdf", uploadedAt: hoursAgo(2) },
    ];
    expect(findOrphans(blobs, new Set(["cv/kept-a1.pdf"]), now)).toEqual(["cv/abandoned-b2.pdf"]);
  });
});
