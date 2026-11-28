// What the upload accepts: JPEG, PNG, HEIC and PDF, told apart by their first bytes (magic numbers), never by the
// file name or the Content-Type the browser sent. Pure; runs in the browser (an early check) and on the server
// (the check that counts).

export type AcceptedType = "image/jpeg" | "image/png" | "image/heic" | "application/pdf";

/** 20 MB, the same cap as UploadStart.bytes in the contracts. */
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

/** How many leading bytes sniffType needs to decide. */
export const SNIFF_BYTES = 64;

/** For <input accept>: a hint for the picker only; the bytes decide. */
export const ACCEPT_ATTR = "image/jpeg,image/png,image/heic,image/heif,application/pdf,.jpg,.jpeg,.png,.heic,.heif,.pdf";

const HEIC_BRANDS = new Set(["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"]);
// Generic HEIF brands also start AVIF files; they count only with a HEIC brand among the compatible brands.
const HEIF_GENERIC = new Set(["mif1", "msf1"]);

const ascii = (b: Uint8Array, from: number, to: number) => String.fromCharCode(...b.subarray(from, to));

function isHeic(b: Uint8Array): boolean {
  if (b.length < 16 || ascii(b, 4, 8) !== "ftyp") return false;
  const boxSize = ((b[0]! << 24) >>> 0) + (b[1]! << 16) + (b[2]! << 8) + b[3]!;
  if (boxSize < 16) return false;
  const major = ascii(b, 8, 12);
  if (HEIC_BRANDS.has(major)) return true;
  if (!HEIF_GENERIC.has(major)) return false;
  const end = Math.min(boxSize, b.length);
  for (let i = 16; i + 4 <= end; i += 4) if (HEIC_BRANDS.has(ascii(b, i, i + 4))) return true;
  return false;
}

/** The accepted type these bytes really are, or null. Give it at least SNIFF_BYTES bytes when the file has them. */
export function sniffType(b: Uint8Array): AcceptedType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) {
    return "image/png";
  }
  if (b.length >= 5 && ascii(b, 0, 5) === "%PDF-") return "application/pdf";
  if (isHeic(b)) return "image/heic";
  return null;
}

export const EXTENSION: Record<AcceptedType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/heic": "heic",
  "application/pdf": "pdf",
};
