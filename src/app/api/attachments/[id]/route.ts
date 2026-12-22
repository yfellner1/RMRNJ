import { getUser } from "@/lib/auth";
import { q1 } from "@/lib/db";

export const dynamic = "force-dynamic";

// Only these types are shown in the browser; everything else is downloaded.
const INLINE = /^(image\/(png|jpeg|gif|webp|heic|heif)|application\/pdf)$/;

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  if (!(await getUser())) return new Response("Please sign in", { status: 401 });
  const { id } = await ctx.params;
  const a = await q1<{ filename: string; mime: string; data: Buffer }>(
    "select filename, mime, data from attachments where id = $1",
    [Number(id) || 0],
  );
  if (!a) return new Response("Not found", { status: 404 });
  const inline = INLINE.test(a.mime);
  return new Response(new Uint8Array(a.data), {
    headers: {
      "Content-Type": inline ? a.mime : "application/octet-stream",
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
