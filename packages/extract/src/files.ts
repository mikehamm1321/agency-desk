// A file handed to the reader: bytes plus type. Only hashes of files ever reach logs or recordings.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { basename, extname } from "node:path";
import type { BetaContentBlockParam } from "@anthropic-ai/sdk/resources/beta/messages/messages";

export type ReaderMime = "application/pdf" | "image/jpeg" | "image/png" | "image/gif" | "image/webp" | "image/heic";

export interface ReaderFile {
  /** A display name for the caller; never logged (it may hold a client's name). */
  name: string;
  mimeType: ReaderMime;
  bytes: Uint8Array;
}

const BY_EXT: Record<string, ReaderMime> = {
  ".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
  ".gif": "image/gif", ".webp": "image/webp", ".heic": "image/heic",
};

export function loadFile(path: string): ReaderFile {
  const mimeType = BY_EXT[extname(path).toLowerCase()];
  if (!mimeType) throw new Error("unsupported file type");
  return { name: basename(path), mimeType, bytes: new Uint8Array(readFileSync(path)) };
}

export function sha256(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

export function fileHash(file: ReaderFile): string {
  return sha256(file.bytes);
}

/** The API reads JPEG, PNG, GIF, WebP and PDF. HEIC must be converted before it reaches the reader. */
export function isReadable(file: ReaderFile): boolean {
  return file.mimeType !== "image/heic";
}

/** The file as a content block: images as base64 `image`, PDFs as base64 `document`. Cached: both reads share it. */
export function fileBlock(file: ReaderFile): BetaContentBlockParam {
  const data = Buffer.from(file.bytes).toString("base64");
  if (file.mimeType === "application/pdf") {
    return { type: "document", source: { type: "base64", media_type: "application/pdf", data }, cache_control: { type: "ephemeral" } };
  }
  if (file.mimeType === "image/heic") throw new Error("HEIC files must be converted before reading");
  return { type: "image", source: { type: "base64", media_type: file.mimeType, data }, cache_control: { type: "ephemeral" } };
}
