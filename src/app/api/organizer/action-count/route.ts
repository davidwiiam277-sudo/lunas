import { notificationFilter } from "@/features/activity/filter";
import { requireOrganizer } from "@/server/auth/require-organizer";
import { createAdminClient } from "@/lib/supabase/admin";
export async function GET() {
  const auth = await requireOrganizer();
  if (!auth.ok) return auth.response;
  const { user, identityType } = auth.context;
  try {
    let q = createAdminClient()
      .from("lunas_events")
      .select("id")
      .contains("recipients", [user.id])
      .or(notificationFilter);
    if (identityType === "anonymous") q = q.is("group_id", null);
    const { data, error } = await q
      .order("id", { ascending: false })
      .limit(100);
    if (error) throw error;
    return Response.json(
      { me: user.id, ids: data.map((e) => e.id) },
      { headers: { "Cache-Control": "private,no-store" } },
    );
  } catch {
    return Response.json({}, { status: 503 });
  }
}

