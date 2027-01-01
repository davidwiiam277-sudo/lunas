import { notificationFilter } from "@/features/activity/filter";
import { after } from "next/server";
import { requireOrganizer } from "@/server/auth/require-organizer";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWebPush } from "@/server/notifications/web-push";
import { change, Invalid, type RecordRow } from "@/features/groups/model";
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const unavailable = () =>
  reply({ message: "Grup belum bisa dimuat. Coba lagi nanti." }, 503);
const stale = () =>
  reply(
    { message: "Grup berubah. Periksa data terbaru sebelum mencoba lagi." },
    409,
  );
export async function GET() {
  const auth = await requireOrganizer();
  if (!auth.ok) return auth.response;
  const me = auth.context.user.id;
  try {
    const db = createAdminClient();
    const [groups, events] = await Promise.all([
      auth.context.identityType === "anonymous"
        ? Promise.resolve({ data: [], error: null })
        : db
            .from("expense_groups")
            .select("id,revision,document,updated_at")
            .contains("members", [me])
            .order("updated_at", { ascending: false }),
      db
        .from("lunas_events")
        .select("id,group_id,bill_id,title,message,created_at")
        .contains("recipients", [me])
      .or(notificationFilter)
        .order("id", { ascending: false })
        .limit(100),
    ]);
    if (groups.error || events.error) return unavailable();
    const visible = (groups.data as unknown as RecordRow[]).filter(row =>
      !row.document.deleted && row.document.members.some(member => member.id === me)
    );
    // Older documents lack a creation timestamp. The original event is saved
    // in the same transaction, including for members who joined afterwards.
    const legacy = visible.filter(row => !row.document.createdAt && row.revision > 1);
    const created = new Map<string, string>();
    for (let offset = 0; offset < legacy.length; offset += 50) {
      const ids = legacy.slice(offset, offset + 50).map(row => row.id);
      const result = await db.from("lunas_events")
        .select("group_id,created_at")
        .in("group_id", ids)
        .like("message", "% membuat grup")
        .order("id", { ascending: true });
      for (const event of result.data ?? []) {
        if (!created.has(event.group_id)) created.set(event.group_id, event.created_at);
      }
    }
    return reply({
      me,
      events: events.data.filter(
        (event) => auth.context.identityType !== "anonymous" || !event.group_id,
      ),
      groups: visible.map((row) => {
        const g = row.document;
        // Only a never-edited row still has its original updated_at.
        g.createdAt ??= row.revision === 1 ? row.updated_at : created.get(row.id);
        if (g.members[0].id !== me) {
          g.invite = "";
          g.requests = [];
        }
        return row;
      }),
    });
  } catch {
    return unavailable();
  }
}
export async function POST(req: Request) {
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    req.headers.get("sec-fetch-site") === "cross-site"
  )
    return reply({}, 403);
  const auth = await requireOrganizer();
  if (!auth.ok) return auth.response;
  if (auth.context.identityType === "anonymous")
    return reply(
      {
        message:
          "Masuk dengan Google atau email untuk menggunakan Shared Expenses.",
      },
      403,
    );
  const me = auth.context.user.id;
  try {
    const body = await req.json();
    if (!body || typeof body !== "object") return reply({}, 400);
    const db = createAdminClient();
    const join = body.action === "join" || body.action === "lookup";
    let row: RecordRow | null = null;
    if (body.action !== "create") {
      const value = join ? body.code : body.id;
      if (typeof value !== "string" || !uuid.test(value))
        throw new Invalid("Kode atau grup tidak valid.");
      const result = await db
        .from("expense_groups")
        .select("id,revision,document")
        .eq(join ? "document->>invite" : "id", value)
        .maybeSingle();
      if (result.error) return unavailable();
      row = result.data as unknown as RecordRow | null;
      if (!row || row.document.deleted || (!join && !row.document.members.some((m) => m.id === me)))
        throw new Invalid("Grup tidak ditemukan.");
      if (!join && row.revision !== body.revision) return stale();
    }
    if (body.action === "lookup" && row) {
      const g = row.document;
      return reply({
        name: g.name,
        allowNew: g.stage === "active",
        choices: g.members
          .filter(
            (m) =>
              m.vacant &&
              !g.requests.some(
                (r) => r.name.toLowerCase() === m.name.toLowerCase(),
              ),
          )
          .map((m) => m.name),
      });
    }
    body.account = auth.context.displayName;
    const { group, note, audience } = change(row?.document ?? null, me, body);
    const gid = row?.id ?? crypto.randomUUID();
    const { error } = await db.rpc("save_expense_group", {
      gid,
      expected: row?.revision ?? 0,
      doc: group,
      audience,
      note,
    });
    if (error) return error.code === "40001" ? stale() : unavailable();
    const recipients = audience.filter((id) => id !== me);
    if (["join","report","expense"].includes(body.action) && recipients.length)
      after(async () => {
        const { data } = await db
          .from("push_subscriptions")
          .select("endpoint,p256dh,auth")
          .in("user_id", recipients);
        await Promise.allSettled(
          (data ?? []).map((sub) =>
            sendWebPush(
              sub as { endpoint: string; p256dh: string; auth: string },
              {
                title: "LUNAS · Shared Expenses",
                body: body.action === "expense" ? "Ada pengeluaran baru di grupmu." : "Ada aktivitas grup baru. Ketuk untuk melihat detail.",
                url: "/?activity=1",
              },
            ),
          ),
        );
      });
    return reply({
      id: join || group.deleted ? null : gid,settled:["settle","confirm","recordPayment"].includes(body.action)&&!group.due.length,
      message: join
        ? "Permintaan terkirim. Grup akan muncul setelah disetujui."
        : note,
    });
  } catch (e) {
    return e instanceof Invalid
      ? reply({ message: e.message }, 400)
      : unavailable();
  }
}
