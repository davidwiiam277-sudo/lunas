import { requireOrganizer } from "@/server/auth/require-organizer";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Group } from "@/features/groups/model";
export async function GET() {
  const auth = await requireOrganizer();
  if (!auth.ok) return auth.response;
  const { user, identityType, supabase } = auth.context;
  try {
    const bills = await supabase
      .from("bills")
      .select("id")
      .eq("owner_id", user.id)
      .eq("status", "active");
    if (bills.error) throw bills.error;
    let count = 0;
    if (bills.data.length) {
      const payments = await supabase
        .from("participant_payments")
        .select("participant_id")
        .in(
          "bill_id",
          bills.data.map((b) => b.id),
        )
        .in("status", ["Unpaid", "Waiting Confirmation"]);
      if (payments.error) throw payments.error;
      count = payments.data.length;
    }
    if (identityType === "google") {
      const groups = await createAdminClient()
        .from("expense_groups")
        .select("members,requests:document->requests,due:document->due")
        .contains("members", [user.id]);
      if (groups.error) throw groups.error;
      for (const row of groups.data as unknown as {
        members: string[];
        requests: Group["requests"];
        due: Group["due"];
      }[]) {
        const index = row.members.indexOf(user.id);
        if (index === 0) count += row.requests.length;
        count += row.due.filter((t) =>
          t.state === "pending" ? t.to === index : t.from === index,
        ).length;
      }
    }
    return Response.json(
      { count },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return Response.json({}, { status: 503 });
  }
}
