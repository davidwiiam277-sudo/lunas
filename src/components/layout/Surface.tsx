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
      <p>{description}</p>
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
