/**
 * Group file rules (FR6.1, US6.1): PDF, DOCX, PPTX or images, at most 25 MB. The type is read
 * from the file's own bytes. The name and the browser's content type are never trusted, so a
 * renamed program or archive is refused. Safe to import in the browser and on the server.
 */
export const FILE_MAX_BYTES = 25 * 1024 * 1024;

export type FileKind = { ext: "pdf" | "docx" | "pptx" | "png" | "jpg" | "webp" | "gif"; mime: string };

const KINDS: Record<FileKind["ext"], FileKind> = {
  pdf: { ext: "pdf", mime: "application/pdf" },
  docx: { ext: "docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
  pptx: { ext: "pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" },
  png: { ext: "png", mime: "image/png" },
  jpg: { ext: "jpg", mime: "image/jpeg" },
  webp: { ext: "webp", mime: "image/webp" },
  gif: { ext: "gif", mime: "image/gif" },
};

export const ALLOWED_FILE_MIMES = Object.values(KINDS).map((k) => k.mime);
export const ALLOWED_FILE_TYPES_TEXT = "PDF, DOCX, PPTX, PNG, JPG, WebP or GIF";

/** The kind a file name claims by its extension, or null when the extension is not allowed. */
export function kindFromName(name: string): FileKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "jpeg") return KINDS.jpg;
  return ext in KINDS ? KINDS[ext as FileKind["ext"]] : null;
}

/** Names of the files inside a ZIP container, read from its directory only (nothing is unpacked). */
function zipEntryNames(bytes: Uint8Array): string[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The end-of-central-directory record is near the end (it may be followed by a comment)
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 65_535); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const names: string[] = [];
  for (let n = 0; n < count; n++) {
    if (offset + 46 > bytes.length || view.getUint32(offset, true) !== 0x02014b50) return null;
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    if (offset + 46 + nameLength > bytes.length) return null;
    names.push(decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength)));
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return names;
}

/**
 * Identify the file from its content. DOCX and PPTX are ZIP containers, so they are accepted only
 * when the container has the Office layout; plain archives, files with macros and programs are not.
 */
export function detectFile(bytes: Uint8Array): FileKind | null {
  const starts = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (starts([0x25, 0x50, 0x44, 0x46, 0x2d])) return KINDS.pdf;
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return KINDS.png;
  if (starts([0xff, 0xd8, 0xff])) return KINDS.jpg;
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return KINDS.webp;
  if (starts([0x47, 0x49, 0x46, 0x38]) && (bytes[4] === 0x37 || bytes[4] === 0x39) && bytes[5] === 0x61) return KINDS.gif;
  if (starts([0x50, 0x4b, 0x03, 0x04])) {
    const names = zipEntryNames(bytes);
    if (!names || !names.includes("[Content_Types].xml")) return null;
    // Macros are programs inside the document: refuse them
    if (names.some((n) => /vbaProject\.bin$/i.test(n) || /\.(exe|dll|bat|cmd|js|vbs|ps1|jar)$/i.test(n))) return null;
    if (names.some((n) => n.startsWith("word/"))) return KINDS.docx;
    if (names.some((n) => n.startsWith("ppt/"))) return KINDS.pptx;
  }
  return null;
}

/** A name safe to store and show: no folders, no control characters, at most 150 characters. */
export function cleanFileName(name: string): string {
  const base = name.split(/[/\\]/).pop() ?? "";
  const cleaned = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").replace(/\s+/g, " ").trim();
  if (cleaned.length <= 150) return cleaned;
  const dot = cleaned.lastIndexOf(".");
  const ext = dot > 0 ? cleaned.slice(dot) : "";
  return cleaned.slice(0, 150 - ext.length) + ext;
}

/** "1.4 MB", "300 KB" */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
