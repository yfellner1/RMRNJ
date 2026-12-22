import { runHousekeeping } from "@/lib/notify";

export const dynamic = "force-dynamic";

// Called by Vercel Cron every 15 minutes (see vercel.json).
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const result = await runHousekeeping(true);
  return Response.json({ ok: true, ...result });
}
