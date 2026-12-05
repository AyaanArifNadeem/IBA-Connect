/** Build small test files with the real signatures (used by unit and integration tests). */
const enc = new TextEncoder();

/** A ZIP container holding empty entries with the given names (stored, nothing compressed). */
export function makeZip(names: string[]): Uint8Array {
  const parts: number[] = [];
  const central: number[] = [];
  const u16 = (n: number) => [n & 0xff, (n >> 8) & 0xff];
  const u32 = (n: number) => [n & 0xff, (n >> 8) & 0xff, (n >> 16) & 0xff, (n >>> 24) & 0xff];
  for (const name of names) {
    const nameBytes = [...enc.encode(name)];
    const offset = parts.length;
    parts.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(0), ...u16(nameBytes.length), ...u16(0), ...nameBytes);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(0), ...u32(0), ...u16(nameBytes.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...nameBytes);
  }
  const eocd = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(names.length), ...u16(names.length), ...u32(central.length), ...u32(parts.length), ...u16(0)];
  return new Uint8Array([...parts, ...central, ...eocd]);
}

export const docx = () => makeZip(["[Content_Types].xml", "word/document.xml"]);
export const pptx = () => makeZip(["[Content_Types].xml", "ppt/presentation.xml"]);
export const pdf = () => enc.encode("%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF");
export const png = () => new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
export const exe = () => new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
