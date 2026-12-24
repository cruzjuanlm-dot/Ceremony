import { createFileRoute } from "@tanstack/react-router";

import { GuestRsvpPage } from "~/components/rsvp/guest-rsvp";
import { useRows, useWedding, useWeddingRows } from "~/data/hooks";

export const Route = createFileRoute("/rsvp/$weddingId")({
  component: RsvpRoute,
});

function RsvpRoute() {
  const { weddingId } = Route.useParams();
  const wedding = useWedding(weddingId);
  const households = useWeddingRows("households", weddingId);
  const guests = useWeddingRows("guests", weddingId);
  const subEvents = useRows("subEvents").filter((event) => event.weddingId === weddingId);

  if (!wedding) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center px-6 text-center">
        <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">This wedding is not on this device</h1>
        <p className="mt-2 max-w-sm text-sm text-muted-foreground">Open the RSVP link in the browser where the wedding is saved.</p>
      </main>
    );
  }

  return <GuestRsvpPage wedding={wedding} households={households} guests={guests} subEvents={subEvents} />;
}
