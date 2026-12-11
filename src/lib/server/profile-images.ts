import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_DIRECTORY = path.join(process.cwd(), "private_uploads", "profiles");

const FORMATS = [
  {
    extension: ".jpg",
    mimeType: "image/jpeg",
    matches: (bytes: Buffer) =>
      bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  {
    extension: ".png",
    mimeType: "image/png",
    matches: (bytes: Buffer) =>
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    extension: ".webp",
    mimeType: "image/webp",
    matches: (bytes: Buffer) =>
      bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP",
  },
];

export async function saveProfileImage(file: File): Promise<string> {
  if (!file.size || file.size > MAX_IMAGE_BYTES) throw new Error("profile_image_size");
  const bytes = Buffer.from(await file.arrayBuffer());
  const format = FORMATS.find((candidate) => candidate.matches(bytes));
  if (!format) throw new Error("profile_image_type");

  await mkdir(IMAGE_DIRECTORY, { recursive: true });
  const key = `${randomUUID()}${format.extension}`;
  await writeFile(path.join(IMAGE_DIRECTORY, key), bytes, { flag: "wx" });
  return key;
}

export async function readProfileImage(key: string) {
  if (!/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(key)) return null;
  const format = FORMATS.find((candidate) => key.toLowerCase().endsWith(candidate.extension));
  if (!format) return null;

  try {
    const bytes = await readFile(path.join(IMAGE_DIRECTORY, key));
    return { bytes, mimeType: format.mimeType };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export async function removeProfileImage(key: string | null) {
  if (!key || !/^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(key)) return;
  try {
    await unlink(path.join(IMAGE_DIRECTORY, key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export function profileImageUploadError(error: unknown) {
  if (
    error instanceof Error &&
    (error.message === "profile_image_size" || error.message === "profile_image_type")
  ) {
    return error.message;
  }
  return null;
}
