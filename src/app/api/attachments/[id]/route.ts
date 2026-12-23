import { getUser } from "@/lib/auth";
import { q1 } from "@/lib/db";
import { createDownloadUrl } from "@/lib/storage";

export const dynamic = "force-dynamic";

// Only these types are shown in the browser; everything else is downloaded.
const INLINE = /^(image\/(png|jpeg|gif|webp|heic|heif)|application\/pdf)$/;

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const me = await getUser();
  if (!me) return new Response("Please sign in", { status: 401 });
  const { id } = await ctx.params;
  const a = await q1<{ filename: string; mime: string; data: Buffer | null; storage_path: string | null }>(
    `select a.filename, a.mime, a.data, a.storage_path from attachments a join tasks t on t.id = a.task_id
      where a.id = $1 and ($2 or t.assignee_id = $3)`,
    [Number(id) || 0, me.role !== "limited", me.id],
  );
  if (!a) return new Response("Not found", { status: 404 });
  const inline = INLINE.test(a.mime);
  if (a.storage_path) {
    // Stored in file storage: hand the browser a private link that expires in an hour.
    try {
      const url = await createDownloadUrl(a.storage_path, inline ? undefined : a.filename);
      return new Response(null, { status: 302, headers: { Location: url, "Cache-Control": "private, max-age=1800" } });
    } catch (e) {
      console.error("download link failed", e);
      return new Response("This file could not be opened. Please try again.", { status: 502 });
    }
  }
  if (!a.data) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(a.data), {
    headers: {
      "Content-Type": inline ? a.mime : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
