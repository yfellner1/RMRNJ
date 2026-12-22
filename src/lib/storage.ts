import "server-only";
import { randomUUID } from "crypto";
import { StorageClient } from "@supabase/storage-js";

// Large attachments go to a private Supabase Storage bucket. The browser uploads
// straight to storage with a one-time signed link, so files are not limited by
// the 4 MB request cap. Without Supabase settings (local development) the app
// falls back to keeping small files in the database.
const BUCKET = "task-files";
export const MAX_DIRECT_UPLOAD = 50 * 1024 * 1024;

const g = globalThis as unknown as { __rmrBucket?: Promise<void> };

function client(): StorageClient | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return new StorageClient(`${url.replace(/\/$/, "")}/storage/v1`, { apikey: key, Authorization: `Bearer ${key}` });
}

export function storageEnabled(): boolean {
  return client() !== null;
}

async function ensureBucket(c: StorageClient): Promise<void> {
  g.__rmrBucket ??= (async () => {
    const { error } = await c.createBucket(BUCKET, { public: false, fileSizeLimit: MAX_DIRECT_UPLOAD });
    if (error && !/exist/i.test(error.message)) {
      g.__rmrBucket = undefined;
      throw error;
    }
  })();
  await g.__rmrBucket;
}

export function pathBelongsToTask(path: string, taskId: number): boolean {
  return new RegExp(`^tasks/${taskId}/[0-9a-f-]{36}$`).test(path);
}

/** A one-time link the browser can PUT one file to. */
export async function createUploadUrl(taskId: number): Promise<{ url: string; path: string }> {
  const c = client();
  if (!c) throw new Error("File storage is not set up");
  await ensureBucket(c);
  const path = `tasks/${taskId}/${randomUUID()}`;
  const { data, error } = await c.from(BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("Could not start upload");
  return { url: data.signedUrl, path };
}

/** A short-lived link to view or download a stored file. */
export async function createDownloadUrl(path: string, downloadAs?: string): Promise<string> {
  const c = client();
  if (!c) throw new Error("File storage is not set up");
  const { data, error } = await c.from(BUCKET).createSignedUrl(path, 3600, downloadAs ? { download: downloadAs } : undefined);
  if (error || !data) throw error ?? new Error("Could not open file");
  return data.signedUrl;
}

export async function storedSize(path: string): Promise<number | null> {
  const c = client();
  if (!c) return null;
  const { data } = await c.from(BUCKET).info(path);
  return typeof data?.size === "number" ? data.size : null;
}

export async function removeStored(paths: (string | null)[]): Promise<void> {
  const c = client();
  const list = paths.filter((p): p is string => !!p);
  if (!c || !list.length) return;
  await c.from(BUCKET).remove(list).catch(() => {});
}
