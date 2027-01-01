import { Heading, Skeleton } from "@/components/layout/Surface";

export default function ParticipantLoading({ title }: { title: string }) {
  return (
    <main className="lb-page">
      <div className="lb-container">
        <Heading title={title} description="" />
        <Skeleton rows={1} />
        {title === "Bagian kamu" && <h2>Tujuan pembayaran</h2>}
        <Skeleton rows={2} />
      </div>
    </main>
  );
}
