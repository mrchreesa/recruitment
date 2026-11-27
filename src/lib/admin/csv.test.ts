import { describe, expect, it } from "vitest";
import { csvCell, csvFilename, toCsv } from "./csv";

describe("csv", () => {
  it("quotes commas, quotes and new lines", () => {
    expect(csvCell('He said "hi", then left')).toBe('"He said ""hi"", then left"');
    expect(csvCell("line one\nline two")).toBe('"line one\nline two"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(["Mon", "Tue"])).toBe("Mon; Tue");
  });

  it("defuses spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(\"http://evil\")")).toBe("\"'=HYPERLINK(\"\"http://evil\"\")\"");
    expect(csvCell("+447700900123")).toBe("'+447700900123");
    expect(csvCell("@SUM(A1)")).toBe("'@SUM(A1)");
  });

  it("builds a BOM-prefixed CRLF document", () => {
    expect(toCsv(["a", "b"], [[1, "x"]])).toBe("﻿a,b\r\n1,x\r\n");
  });

  it("makes tidy filenames", () => {
    expect(csvFilename("Job seekers!", new Date("2026-11-27T10:00:00Z"))).toBe("job-seekers-2026-11-27.csv");
  });
});
