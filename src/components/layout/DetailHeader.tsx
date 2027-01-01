"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "@/features/groups/GroupVisuals";
import s from "@/features/groups/Groups.module.css";

type DetailHeaderProps = {
  kind: "grup" | "tagihan";
  title: string;
  stage: "active" | "settlement" | "done";
  status: string;
  date: string;
  people: string;
  description?: string;
  onBack: () => void;
  sharing: boolean;
  onShare: () => void;
  optionsOpen: boolean;
  onOptions: () => void;
  extraAction?: ReactNode;
  children?: ReactNode;
};

export function DetailHeader({
  kind, title, stage, status, date, people, description, onBack,
  sharing, onShare, optionsOpen, onOptions, extraAction, children,
}: DetailHeaderProps) {
  return (
    <header className={s.groupHead}>
      <button type="button" className="flow-back" onClick={onBack}>
        <Icon name="back" />
        <span>Kembali</span>
      </button>
      <div className={s.heading}>
        <h1>{title}</h1>
        <span className={s.badge} data-stage={stage}>{status}</span>
      </div>
      <div className={s.meta}>
        <Icon name="calendar" /> {date}
        <span>·</span>
        <Icon name="people" /> {people}
      </div>
      {description && <p className={s.description}>{description}</p>}
      <div className={s.commands}>
        <button type="button" aria-expanded={sharing} aria-haspopup="dialog" onClick={onShare}>
          <Icon name="share" /> Bagikan
        </button>
        {extraAction}
        <button type="button" aria-label={"Opsi " + kind} aria-haspopup="dialog"
          aria-expanded={optionsOpen} onClick={onOptions}>
          •••
        </button>
      </div>
      {children}
    </header>
  );
}

export function Sheet({ title, close, children }: {
  title: string; close: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className={s.sheet} aria-label={title}
      onCancel={close} onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className={s.panel}>
        <div className={s.line}>
          <h2>{title}</h2>
          <button type="button" aria-label="Tutup" onClick={close}>×</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
