"use client";
import { Icon } from "@/features/groups/GroupVisuals";
import { useState } from "react";
import { makeFile, type Report } from "./report";
import { askSupport } from "./Support";
export default function Export({ report, group = false }: { report: () => Report; group?: boolean }) {
  const [busy, set] = useState(""),
    [error, fail] = useState(false);
  async function download(kind: "pdf" | "xlsx") {
    set(kind);
    fail(false);
    try {
      const data = report(),
        blob = await makeFile(data, kind);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download =
        "LUNAS - " +
        data.title.replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 65) +
        "." +
        kind;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      askSupport();
    } catch {
      fail(true);
    } finally {
      set("");
    }
  }
  return (
    <div className="lunas-download">
      {(group ? ["xlsx", "pdf"] as const : ["pdf", "xlsx"] as const).map((k) => (
        <button
          key={k}
          disabled={!!busy}
          onClick={() => download(k)}
          type="button"
        >
          {group && <Icon name={k === "pdf" ? "file" : "grid"} />}
          {busy === k
            ? "Menyiapkan…"
            : "Unduh " + (k === "pdf" ? "PDF" : "Excel")}
        </button>
      ))}
      {error && <span role="alert">File gagal dibuat. Coba lagi.</span>}
    </div>
  );
}
