export function Heading({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <header className="lunas-heading">
      <span>LUNAS</span>
      <h1>{title}</h1>
      {description&&<p>{description}</p>}
    </header>
  );
}
export function Skeleton({
  rows = 3,
  home = false,
}: {
  rows?: number;
  home?: boolean;
}) {
  return (
    <div
      className={home ? "skeleton boot" : "skeleton"}
      aria-busy="true"
      aria-label="Memuat data"
      role="status"
    >
      {home && (
        <>
          <i />
          <i />
        </>
      )}
      {Array.from({ length: rows }, (_, i) => (
        <div key={i}>
          <i />
          <span>
            <i />
            <i />
          </span>
          <i />
        </div>
      ))}
    </div>
  );
}
export function ProfileHeading({
  title,
  back,
}: {
  title: string;
  back: () => void;
}) {
  return (
    <header className="lunas-heading">
      <button
        className="profile-back"
        onClick={back}
        aria-label="Kembali ke Profil"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m14 6-6 6 6 6" />
        </svg>
        Profil
      </button>
      <h1>{title}</h1>
    </header>
  );
}

