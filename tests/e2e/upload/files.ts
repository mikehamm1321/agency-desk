// Made-up test files for the upload tests. The marker strings stand in for values a real form would carry; the
// tests check they never come back in a response, a page or a log.
export const MARKERS = { wages: "41,250.00", tin: "XXX-XX-4821", name: "Jordan Rivera" } as const;
export const FILE_NAMES = { jpeg: "Jordan-Rivera-W2.jpg", pdf: "Jordan-Rivera-1099-NEC.pdf" } as const;

const text = (s: string) => Buffer.from(s, "latin1");
const body = `Wages ${MARKERS.wages} TIN ${MARKERS.tin} Employee ${MARKERS.name}`;

export const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), text("JFIF\0"), text(body), Buffer.from([0xff, 0xd9])]);
export const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), text(body)]);
export const PDF = text(`%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% ${body}\n%%EOF\n`);

/** An ISO BMFF ftyp box: size, "ftyp", major brand, minor version, compatible brands. */
export function ftyp(major: string, compat: string[]): Buffer {
  const size = 16 + compat.length * 4;
  const b = Buffer.alloc(size);
  b.writeUInt32BE(size, 0);
  b.write("ftyp", 4, "latin1");
  b.write(major, 8, "latin1");
  compat.forEach((c, i) => b.write(c, 16 + i * 4, "latin1"));
  return Buffer.concat([b, text(body)]);
}
export const HEIC = ftyp("heic", ["mif1", "heic"]);

/** Text pretending to be a photo: right name, wrong bytes. */
export const FAKE_JPEG = text(`not a photo at all ${body}`);
export const GIF = Buffer.concat([text("GIF89a"), text(body)]);

/** One byte over 20 MB, starting like a real JPEG. */
export function oversize(): Buffer {
  const b = Buffer.alloc(20 * 1024 * 1024 + 1);
  b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff;
  return b;
}

/** A per-test client address, so the per-IP limits of parallel tests never meet. */
export function testIp(): string {
  const r = () => Math.floor(Math.random() * 250) + 1;
  return `10.${r()}.${r()}.${r()}`;
}
