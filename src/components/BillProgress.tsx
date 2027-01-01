"use client";
import { useLayoutEffect, useRef } from "react";
let lastStep = 0;
export default function BillProgress({
  step,
  label,
}: {
  step: number;
  label: string;
}) {
  const fill = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const from = Math.abs(lastStep - step) === 1 ? lastStep : step - 1;
    fill.current?.style.setProperty("--from-progress", from * 25 + "%");
    lastStep = step;
  }, [step]);
  return (
    <section className="bill-progress" aria-label="Progres tagihan">
      <div>
        <strong>{label}</strong>
        <span>{step} dari 4</span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={step}
        aria-valuemin={0}
        aria-valuemax={4}
      >
        <i ref={fill} style={{ width: step * 25 + "%" }} />
      </div>
    </section>
  );
}
