import styles from "./BillDateInput.module.css";

type Props = {
  id: string;
  value: string;
  onChange: (date: string) => void;
};

export default function BillDateInput({ id, value, onChange }: Props) {
  // Keep the ISO date intact for the native picker and avoid timezone shifts.
  const display = value ? value.split("-").reverse().join("/") : "dd/mm/yyyy";

  return (
    <span className={styles.control}>
      <input
        type="date"
        id={id}
        required
        value={value}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      <span className={styles.display} aria-hidden="true">
        {display}
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
          stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <rect x="3" y="5" width="18" height="16" rx="2" />
          <path d="M7 3v4m10-4v4M3 10h18" />
        </svg>
      </span>
    </span>
  );
}
