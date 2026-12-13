import { Link, createFileRoute } from "@tanstack/react-router";

import { DayOfView } from "~/components/wedding/day-of-view";
import { useRows, useUpdate, useWedding, useWeddingRows } from "~/data/hooks";

export const Route = createFileRoute("/day-of/$weddingId")({
  component: DayOfPage,
});

function DayOfPage() {
  const { weddingId } = Route.useParams();
  const wedding = useWedding(weddingId);
  const items = useWeddingRows("timeline", weddingId);
  const subEvents = useWeddingRows("subEvents", weddingId);
  const bookings = useWeddingRows("bookings", weddingId);
  const vendors = useRows("vendors");
  const { mutate } = useUpdate("timeline");

  if (!wedding) {
    return (
      <main className="day-of flex min-h-svh flex-col items-center justify-center px-6 text-center">
        <h1 className="text-3xl font-semibold">Wedding not found</h1>
        <p className="mt-2 max-w-sm text-base text-neutral-800">It may have been removed, or the link is from another workspace.</p>
        <Link
          to="/dashboard"
          className="mt-6 inline-flex h-12 items-center rounded-md border-2 border-neutral-950 bg-neutral-950 px-4 text-base font-semibold text-white"
        >
          Dashboard
        </Link>
      </main>
    );
  }

  return (
    <DayOfView
      wedding={wedding}
      items={items}
      subEvents={subEvents}
      bookings={bookings}
      vendors={vendors}
      onPatch={(id, patch) => mutate({ id, patch })}
    />
  );
}
