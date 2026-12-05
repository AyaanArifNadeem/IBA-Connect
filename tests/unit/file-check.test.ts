import { describe, expect, it } from "vitest";
import { FILE_MAX_BYTES, cleanFileName, detectFile, formatBytes, kindFromName } from "@/lib/storage/file-check";
import { docx, exe, makeZip, pdf, png, pptx } from "../support/files";

describe("detectFile (FR6.1, US6.1)", () => {
  it("TC-120: recognises PDF, DOCX, PPTX and images by their content", () => {
    expect(detectFile(pdf())?.ext).toBe("pdf");
    expect(detectFile(docx())?.ext).toBe("docx");
    expect(detectFile(pptx())?.ext).toBe("pptx");
    expect(detectFile(png())?.ext).toBe("png");
    expect(detectFile(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]))?.ext).toBe("jpg");
    expect(detectFile(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))?.ext).toBe("webp");
    expect(detectFile(new TextEncoder().encode("GIF89a\0\0"))?.ext).toBe("gif");
  });

  it("TC-121: refuses programs, plain archives, macro documents and unknown files", () => {
    expect(detectFile(exe())).toBeNull();
    expect(detectFile(new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 0, 0]))).toBeNull(); // ELF
    expect(detectFile(makeZip(["notes.txt", "photo.jpg"]))).toBeNull(); // plain zip
    expect(detectFile(makeZip(["[Content_Types].xml", "word/document.xml", "word/vbaProject.bin"]))).toBeNull();
    expect(detectFile(makeZip(["[Content_Types].xml", "word/document.xml", "setup.exe"]))).toBeNull();
    expect(detectFile(makeZip(["[Content_Types].xml", "xl/workbook.xml"]))).toBeNull(); // not Word or PowerPoint
    expect(detectFile(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'>"))).toBeNull();
    expect(detectFile(new TextEncoder().encode("PK\x03\x04 broken"))).toBeNull();
    expect(detectFile(new Uint8Array())).toBeNull();
  });
});

describe("file names and sizes", () => {
  it("reads the claimed type from the extension", () => {
    expect(kindFromName("Notes.PDF")?.ext).toBe("pdf");
    expect(kindFromName("photo.jpeg")?.ext).toBe("jpg");
    expect(kindFromName("setup.exe")).toBeNull();
    expect(kindFromName("archive.zip")).toBeNull();
    expect(kindFromName("noextension")).toBeNull();
  });

  it("cleans names: no folders or control characters, and a length limit that keeps the extension", () => {
    expect(cleanFileName(String.raw`C:\Users\sara\notes.pdf`)).toBe("notes.pdf");
    expect(cleanFileName("../../etc/passwd.pdf")).toBe("passwd.pdf");
    expect(cleanFileName("a\u0000b<>.pdf")).toBe("ab.pdf");
    const long = cleanFileName("x".repeat(300) + ".docx");
    expect(long).toHaveLength(150);
    expect(long.endsWith(".docx")).toBe(true);
  });

  it("formats sizes and sets the limit to 25 MB", () => {
    expect(FILE_MAX_BYTES).toBe(25 * 1024 * 1024);
    expect(formatBytes(300)).toBe("300 B");
    expect(formatBytes(2048)).toBe("2 KB");
    expect(formatBytes(1.5 * 1024 * 1024)).toBe("1.5 MB");
  });
});
