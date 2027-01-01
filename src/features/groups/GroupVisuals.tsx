const shapes = {
  edit: "M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-6 2zM14 6l4 4",
  chart: "M10 3a9 9 0 1 0 11 11H10zM14 2v8h8a9 9 0 0 0-8-8",
  undo: "M3 4v6h6M3 10a9 9 0 1 1 1 7",
  trash: "M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7",
  grid: "M3 4h18v16H3zM3 10h18M3 15h18M10 4v16",
  file: "M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6",
  calendar:
    "M4 5h16v16H4z M4 10h16 M8 3v4m8-4v4 M8 14h1m3 0h1m3 0h1M8 17h1m3 0h1",
  people:
    "M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21v-2a7 6 0 0 1 14 0v2M17 4a4 4 0 0 1 0 7m1 3q4 1 4 7",
  share:
    "M8 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0M21 19a3 3 0 1 1-6 0 3 3 0 0 1 6 0M8 11l7-5M8 13l7 5",
  plus: "M12 5v14M5 12h14",
  back: "m15 6-6 6 6 6",
  next: "m9 6 6 6-6 6",
  down: "m6 9 6 6 6-6",
  bell: "M18 10a6 6 0 0 0-12 0q0 5-3 7h18q-3-2-3-7M10 20q2 3 4 0",
  car: "M4 11l3-6h10l3 6M3 11h18v7H3zM5 18v2m14-2v2M6 14h1m10 0h1",
  hotel: "M2 19v-7h20v7M4 12V5h16v7M4 9h16m-8-4v4M2 17h20",
  food: "M5 3v6q0 4 6 0V3M8 3v18M18 21V3q-5 4-4 10h4",
  settle:
    "M3 14l6 6 8-4 4-5q-1-2-4 0l-3 2H9m-5 2 4-5h6q2 2 0 3M16 5a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  receipt: "M5 3h14v18l-4-2-3 2-3-2-4 2zM9 8h6m-6 4h6",
};
export function Icon({ name }: { name: keyof typeof shapes }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="19"
      height="19"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={shapes[name]} />
    </svg>
  );
}
export function category(n: string) {
  if (/mobil|taksi|grab|transport|ojek|bensin/i.test(n)) return "car";
  if (/hotel|vila|villa|inap/i.test(n)) return "hotel";
  if (/makan|minum|kopi|resto|sarapan/i.test(n)) return "food";
  return "receipt";
}
export const shortDate = (d: string, year = false) =>
  new Date(d + "T12:00:00").toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
    year: year ? "numeric" : undefined,
  });
export function periodLabel(a: string, b: string) {
  if (!a || !b) return "Tanpa batas";
  if (a === b) return shortDate(a, true);
  return (
    (a.slice(0, 7) === b.slice(0, 7)
      ? String(Number(a.slice(8)))
      : shortDate(a, a.slice(0, 4) !== b.slice(0, 4))) +
    " – " +
    shortDate(b, true)
  );
}
