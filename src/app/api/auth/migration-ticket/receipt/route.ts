import { requireOrganizer } from "@/server/auth/require-organizer";
import { createAdminClient } from "@/lib/supabase/admin";

export async function POST(request: Request) {
  const reply = (verified: boolean, status = 200) =>
    Response.json({ verified }, { status, headers: { "Cache-Control": "private, no-store" } });
  if (request.headers.get("origin") !== new URL(request.url).origin) return reply(false, 403);
  const auth = await requireOrganizer();
  if (!auth.ok) return auth.response;
  const { user, identityType } = auth.context;
  if (identityType === "anonymous") return reply(false, 403);
  const body = await request.json().catch(() => null);
  if (body?.target !== user.id || typeof body.source !== "string" ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.source)) return reply(false, 400);
  if (body.source === user.id) return reply(true);
  // The callback URL alone is never proof of the source/target pairing.
  const { data, error } = await createAdminClient().from("guest_migration_tickets")
    .select("id").eq("source_user_id", body.source)
    .eq("consumed_by_user_id", user.id).not("consumed_at", "is", null).limit(1);
  if (error) return reply(false, 503);
  return reply(Boolean(data?.length));
}
