import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_STORAGE_VIDEO_BYTES = 100 * 1024 * 1024;
const STORAGE_DIRECTORY = path.join(process.cwd(), "private_uploads", "storage");

const VIDEO_FORMATS = [
  {
    extension: ".mp4",
    mimeType: "video/mp4",
    matches: (bytes: Buffer) => bytes.length >= 12 && bytes.toString("ascii", 4, 8) === "ftyp",
  },
  {
    extension: ".webm",
    mimeType: "video/webm",
    matches: (bytes: Buffer) =>
      bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3])),
  },
];

export async function saveStorageVideo(file: File) {
  if (!file.size || file.size > MAX_STORAGE_VIDEO_BYTES) {
    throw new Error("storage_video_size");
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const format = VIDEO_FORMATS.find((candidate) => candidate.matches(bytes));
  if (!format) throw new Error("storage_video_type");

  await mkdir(STORAGE_DIRECTORY, { recursive: true });
  const fileKey = `${randomUUID()}${format.extension}`;
  await writeFile(path.join(STORAGE_DIRECTORY, fileKey), bytes, { flag: "wx" });
  return { fileKey, mimeType: format.mimeType, fileSize: bytes.length };
}

export function storageVideoPath(fileKey: string) {
  if (!/^[0-9a-f-]{36}\.(mp4|webm)$/i.test(fileKey)) return null;
  return path.join(STORAGE_DIRECTORY, fileKey);
}

export async function removeStorageVideo(fileKey: string | null) {
  if (!fileKey) return;
  const filePath = storageVideoPath(fileKey);
  if (!filePath) return;
  try {
    await unlink(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export function storageVideoUploadError(error: unknown) {
  if (
    error instanceof Error &&
    (error.message === "storage_video_size" || error.message === "storage_video_type")
  ) {
    return error.message;
  }
  return null;
}
