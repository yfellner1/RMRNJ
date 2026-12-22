// Browser-side helpers for attachments.
import { finishUpload, startUpload, uploadAttachment } from "./actions";

const MAX_SERVER_UPLOAD = 4.4 * 1024 * 1024;

/** Upload one file to a task. Returns an error message, or null when it worked. */
export async function uploadFile(taskId: number, original: File): Promise<string | null> {
  const failed = `“${original.name}” could not be uploaded. Please try again.`;
  try {
    const file = await prepareFile(original);
    const start = await startUpload(taskId, file.size);
    if ("error" in start) return `“${file.name}”: ${start.error}`;
    if (start.mode === "direct") {
      // Straight to file storage with a one-time link (same request shape as Supabase's own client).
      const body = new FormData();
      body.append("cacheControl", "3600");
      body.append("", file);
      const res = await fetch(start.url, { method: "PUT", body, headers: { "x-upsert": "false" } });
      if (!res.ok) return failed;
      const done = await finishUpload(taskId, {
        path: start.path, filename: file.name, mime: file.type || "application/octet-stream",
      });
      return done?.error ?? null;
    }
    if (file.size > MAX_SERVER_UPLOAD) return `“${file.name}” is too big (limit 4 MB).`;
    const fd = new FormData();
    fd.set("file", file);
    return (await uploadAttachment(taskId, fd))?.error ?? null;
  } catch {
    return failed;
  }
}

/** Shrink large phone photos so they upload quickly and stay under the size limit. */
export async function prepareFile(file: File): Promise<File> {
  if (!file.type.startsWith("image/") || file.type === "image/gif" || file.size < 900 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, 2000 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.82));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function fileSize(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}
