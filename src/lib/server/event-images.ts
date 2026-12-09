import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_DIRECTORY = path.join(process.cwd(), "public", "uploads", "events");
const IMAGE_PUBLIC_PREFIX = "/uploads/events/";

const FORMATS = [
  {
    extension: ".jpg",
    matches: (bytes: Buffer) =>
      bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
  },
  {
    extension: ".png",
    matches: (bytes: Buffer) =>
      bytes.length >= 8 &&
      bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  },
  {
    extension: ".webp",
    matches: (bytes: Buffer) =>
      bytes.length >= 12 &&
      bytes.toString("ascii", 0, 4) === "RIFF" &&
      bytes.toString("ascii", 8, 12) === "WEBP",
  },
];

export async function saveEventImage(file: File): Promise<string> {
  if (!file.size || file.size > MAX_IMAGE_BYTES) {
    throw new Error("event_image_size");
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const format = FORMATS.find((candidate) => candidate.matches(bytes));
  if (!format) throw new Error("event_image_type");

  await mkdir(IMAGE_DIRECTORY, { recursive: true });
  const filename = `${randomUUID()}${format.extension}`;
  await writeFile(path.join(IMAGE_DIRECTORY, filename), bytes, { flag: "wx" });
  return `${IMAGE_PUBLIC_PREFIX}${filename}`;
}

export async function removeEventImage(imagePath: string | null): Promise<void> {
  if (!imagePath || !/^\/uploads\/events\/[0-9a-f-]+\.(jpg|png|webp)$/i.test(imagePath)) {
    return;
  }

  try {
    await unlink(path.join(IMAGE_DIRECTORY, path.basename(imagePath)));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
}

export function eventImageUploadError(error: unknown): string | null {
  if (
    error instanceof Error &&
    (error.message === "event_image_size" || error.message === "event_image_type")
  ) {
    return error.message;
  }
  return null;
}
