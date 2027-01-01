import { createClient } from "@/lib/supabase/client";
import type { DraftBillPayload } from "./sharedBillStorage";

const prefix = "lunas:bill-draft:";
let account: string | null = null;
let chain = Promise.resolve(true);
let timer: ReturnType<typeof setTimeout> | undefined;
const pending = (user: string) => "lunas:sync:" + user + ":";
const version = (user: string, id: string) => "lunas:revision:" + user + ":" + id;

export function setDraftAccount(id: string | null) {
  account = id;
}

export function queueDraft(draft: DraftBillPayload, deleted = false) {
  if (draft.flowMode !== "manual" || draft.ownerId !== account) return;
  try {
    localStorage.setItem(pending(account) + draft.draftId, deleted ? "delete" : "save");
    clearTimeout(timer);
    timer = setTimeout(() => void syncDrafts(true), deleted ? 0 : 900);
  } catch {
    window.dispatchEvent(new Event("lunas:draft-error"));
  }
}

function valid(d: DraftBillPayload, owner: string, id: string) {
  return d?.draftId === id && d.ownerId === owner && d.flowMode === "manual" &&
    d.status === "Draft" && Array.isArray(d.items) && Array.isArray(d.participants) &&
    !!d.billInfo && typeof d.updatedAt === "string";
}

export function syncDrafts(pendingOnly = false) {
  const owner = account;
  if (!owner) return Promise.resolve(true);
  const job = async () => {
    if (owner !== account) return false;
    const table = () => createClient().from("lunas_manual_drafts");
    const rows = new Map<string,{revision:number;payload:DraftBillPayload|null}>();
    const ids = new Set<string>();
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith(pending(owner))) ids.add(k.slice(pending(owner).length));
      if (!pendingOnly && k.startsWith(prefix)) ids.add(k.slice(prefix.length));
    }
    if (pendingOnly && !ids.size) return true;
    for (let start = 0;!pendingOnly;start += 50) {
      const {data,error} = await table().select("draft_id,revision,payload")
        .eq("owner_id",owner).order("draft_id").range(start,start+49);
      if (error || !data || owner !== account) return false;
      for (const row of data) rows.set(row.draft_id,row);
      if (data.length < 50) break;
    }
    let ok = true;
    for (const key of rows.keys()) ids.add(key);
    for (const id of ids) {
      if (account !== owner) return false;
      const key = prefix+id, tag = pending(owner)+id, revKey = version(owner,id);
      const raw = localStorage.getItem(key), dirty = localStorage.getItem(tag);
      const local = raw ? JSON.parse(raw) : null;
      if (local && !valid(local,owner,id)) continue;
      const rev = Number(localStorage.getItem(revKey) || 0);
      const remote = rows.get(id);
      if (remote && !dirty && (!local || rev < remote.revision)) {
        if (local && !rev && local.updatedAt !== remote.payload?.updatedAt) { ok=false; continue; }
        if (remote.payload === null) localStorage.removeItem(key);
        else if (valid(remote.payload,owner,id)) localStorage.setItem(key,JSON.stringify(remote.payload));
        else { ok=false; continue; }
        localStorage.setItem(revKey,String(remote.revision));
        continue;
      }
      if (!dirty && (remote || !local)) continue;
      if (!local && dirty !== "delete") { ok=false; continue; }
      if (!pendingOnly && (remote?.revision ?? 0) !== rev) {
        // Preserve both versions on concurrent edits, never overwrite a newer remote copy.
        if (remote && (dirty === "delete" ? remote.payload === null :
            local?.updatedAt === remote.payload?.updatedAt)) {
          localStorage.setItem(revKey,String(remote.revision));
          localStorage.removeItem(tag);
        } else ok=false;
        continue;
      }
      const payload = dirty === "delete" ? null : local;
      const query = rev > 0
        ? table().update({payload,revision:rev+1}).eq("owner_id",owner)
            .eq("draft_id",id).eq("revision",rev)
        : table().insert({owner_id:owner,draft_id:id,payload,revision:1});
      const {data,error} = await query.select("revision").single();
      if (error || !data) {ok=false;continue;}
      localStorage.setItem(revKey,String(data.revision));
      if (localStorage.getItem(key) === raw && localStorage.getItem(tag) === dirty)
        localStorage.removeItem(tag);
    }
    return ok;
  };
  chain = chain.then(job).catch(()=>false);
  return chain;
}
