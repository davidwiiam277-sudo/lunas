"use client";
import { useState, useRef } from "react";
import type { Participant } from "@/app/bill/components/ParticipantsScreen";
export type PeopleProps = { initialPeople: Participant[]; accountName: string };
export function usePeople(initial: Participant[], accountName: string) {
  const [owner, rename] = useState(
    initial.find((x) => x.isOrganizer)?.name || accountName.slice(0, 32),
  );
  const [members, update] = useState(initial.filter((x) => !x.isOrganizer));
  const others = members.map((x) => x.name);
  function set(names: string[]) {
    update(
      names.map(
        (name) =>
          members.find((x) => x.name === name) || {
            id: crypto.randomUUID(),
            name,
            isOrganizer: false,
          },
      ),
    );
  }
  const [pending, type] = useState("");
  const [key] = useState(() => crypto.randomUUID());
  const people = [
    {
      id: initial.find((x) => x.isOrganizer)?.id || key,
      name: owner.trim(),
      isOrganizer: true,
    },
    ...members,
  ];
  return {
    owner,
    rename,
    others,
    set,
    pending,
    type,
    people,
    valid: () => {
      if (pending.trim()) {
        window.alert("Tekan Enter atau koma untuk menambahkan nama terakhir.");
        return false;
      }
      if (
        !owner.trim() ||
        others.length === 0 ||
        others.some((x) => x.toLowerCase() === owner.trim().toLowerCase())
      ) {
        window.alert(
          "Isi nama penagih dan minimal satu peserta dengan nama berbeda.",
        );
        return false;
      }
      return true;
    },
  };
}
export function Names({
  values,
  set,
  pending,
  type,
  commitOnBlur = true,
}: {
  commitOnBlur?: boolean;
  values: string[];
  set: (a: string[]) => void;
  pending: string;
  type: (v: string) => void;
}) {
  function enter(v: string, finish = false) {
    const parts = v.split(/[,\n]/),
      tail = finish ? "" : parts.pop() || "";
    const next = values.slice();
    for (const p of parts) {
      const name = p.trim();
      if (!name) continue;
      if (
        name.length > 32 ||
        next.some((x) => x.toLowerCase() === name.toLowerCase())
      ) {
        type(v.replace(/,+$/, ""));
        return;
      }
      next.push(name);
    }
    set(next);
    type(tail);
  }
  return (
    <div className="people-names">
      <strong>Peserta lain</strong>
      <div>
        {values.map((n) => (
          <button
            key={n}
            type="button"
            aria-label={"Hapus " + n}
            onClick={() => set(values.filter((x) => x !== n))}
          >
            {n} ×
          </button>
        ))}
        <input
          aria-label="Peserta lain"
          autoComplete="off"
          placeholder={values.length ? "" : "Nara, Raka"}
          value={pending}
          onChange={(e) => enter(e.target.value)}
          onBlur={() => {
            if (commitOnBlur && pending.trim()) enter(pending, true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              enter(pending, true);
            }
          }}
        />
      </div>
      <small>
        {pending
          .split(",")
          .some(
            (n) =>
              n.trim().length > 32 ||
              values.some((x) => x.toLowerCase() === n.trim().toLowerCase()),
          )
          ? "Gunakan nama berbeda, maksimal 32 karakter."
          : commitOnBlur
            ? "Pisahkan dengan koma atau Enter."
            : "Pisahkan nama dengan koma atau Enter. Nama terakhir ikut tersimpan."}
      </small>
    </div>
  );
}
export function Team({ team: t, even, toggle }: {
  team: ReturnType<typeof usePeople>;
  even?: boolean;
  toggle?: () => void;
}) {
  return (
    <div className="team-editor">
      <label>
        Nama kamu (penagih)
        <input
          required
          maxLength={32}
          value={t.owner}
          onChange={(e) => t.rename(e.target.value)}
        />
      </label>
      <Names values={t.others} set={t.set} pending={t.pending} type={t.type} />
      {toggle && (
        <button className="even-choice" type="button" role="switch"
          aria-checked={!!even} onClick={toggle}>
          Bagi rata untuk semua peserta <span aria-hidden="true"/>
        </button>
      )}
    </div>
  );
}
export function Picker({
  title,
  people,
  selected,
  save,
}: {
  title: string;
  people: { name: string; id: string }[];
  selected: string[];
  save: (ids: string[]) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    [draft, set] = useState<string[]>([]),
    [query, search] = useState("");
  const names = people
    .filter((p) => selected.includes(p.id))
    .map((p) => p.name);
  const toggle = (ids: string[], id: string) =>
    ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id];
  if (people.length <= 5)
    return (
      <div className="pick-inline">
        {people.map((p) => (
          <button
            type="button"
            key={p.id}
            aria-pressed={selected.includes(p.id)}
            onClick={() => save(toggle(selected, p.id))}
          >
            {p.name}
          </button>
        ))}
      </div>
    );
  return (
    <>
      <button
        type="button"
        className="pick-open"
        onClick={() => {
          set(selected);
          search("");
          ref.current?.showModal();
        }}
      >
        {names.slice(0, 2).join(", ") || "Pilih peserta"}
        {names.length > 2 ? " +" + (names.length - 2) : ""} · Ubah
      </button>
      <dialog ref={ref} aria-label="Pilih peserta" className="pick-dialog">
        <h3>{title || "Pilih peserta"}</h3>
        <input
          type="search"
          placeholder="Cari peserta"
          aria-label="Cari peserta"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
        />
        <button
          type="button"
          onClick={() =>
            set(draft.length === people.length ? [] : people.map((p) => p.id))
          }
        >
          {draft.length === people.length ? "Kosongkan" : "Pilih semua"}
        </button>
        <div className="pick-options">
          {people
            .filter((p) => p.name.toLowerCase().includes(query.toLowerCase()))
            .map((p) => (
              <button
                key={p.id}
                type="button"
                aria-pressed={draft.includes(p.id)}
                onClick={() => set(toggle(draft, p.id))}
              >
                {p.name}
              </button>
            ))}
        </div>
        <footer>
          <button type="button" onClick={() => ref.current?.close()}>
            Batal
          </button>
          <button
            type="button"
            onClick={() => {
              save(people.filter((p) => draft.includes(p.id)).map((p) => p.id));
              ref.current?.close();
            }}
          >
            Simpan ({draft.length})
          </button>
        </footer>
      </dialog>
    </>
  );
}
