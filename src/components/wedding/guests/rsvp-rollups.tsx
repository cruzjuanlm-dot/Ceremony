import { Panel, StatTile } from "~/components/kit";
import type { Guest, Household, SubEvent } from "~/data/types";
import { rollupWedding } from "~/lib/rsvp";
import { MEAL_LABEL } from "~/lib/wedding";
import type { MealChoice } from "~/data/types";

/** Planner headcount, meals, dietary, and accessibility for each sub-event. */
export function RsvpRollups({
  weddingId,
  events,
  households,
  guests,
}: {
  weddingId: string;
  events: SubEvent[];
  households: Household[];
  guests: Guest[];
}) {
  const rollups = rollupWedding(weddingId, events, households, guests);
  if (rollups.length === 0) return null;

  return (
    <Panel title="Replies by sub-event" subtitle="Counts only the households invited to that part of the weekend.">
      <div className="grid gap-4">
        {rollups.map((rollup) => (
          <section key={rollup.subEventId} className="rounded-lg border p-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-medium">{rollup.label}</h3>
              <p className="text-xs text-muted-foreground">{rollup.invited} invited</p>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <StatTile label="Attending" value={rollup.attending} tone="good" />
              <StatTile label="Awaiting" value={rollup.pending} tone={rollup.pending ? "warn" : "muted"} />
              <StatTile label="Declined" value={rollup.declined} tone={rollup.declined ? "bad" : "muted"} />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">
              {(Object.keys(MEAL_LABEL) as MealChoice[])
                .filter((meal) => rollup.meals[meal])
                .map((meal) => `${MEAL_LABEL[meal]} ${rollup.meals[meal]}`)
                .join(" · ") || "No meals chosen yet"}
            </p>
            {rollup.dietary.length > 0 && (
              <ul className="mt-2 grid gap-1 text-sm">
                {rollup.dietary.map((row) => (
                  <li key={row.guestId} className="flex justify-between gap-2">
                    <span>{row.name}</span>
                    <span className="text-amber-700 dark:text-amber-400">{row.dietary}</span>
                  </li>
                ))}
              </ul>
            )}
            {rollup.accessibility.length > 0 && (
              <ul className="mt-2 grid gap-1 text-sm">
                {rollup.accessibility.map((row) => (
                  <li key={row.guestId} className="flex justify-between gap-2">
                    <span>{row.name}</span>
                    <span className="text-muted-foreground">{row.note}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        ))}
      </div>
    </Panel>
  );
}
