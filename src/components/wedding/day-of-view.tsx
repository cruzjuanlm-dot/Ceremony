import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";

import { CoupleName } from "~/components/kit";
import { fromMin, toMin } from "~/components/wedding/timeline/time";
import type { Booking, DayOfMark, SubEvent, TimelineItem, Vendor, Wedding } from "~/data/types";
import {
  DELAY_STEP_MIN,
  MAX_DELAY_MIN,
  adjustDelay,
  alignClock,
  cueContact,
  dayOfFocus,
  delayWhenMarkedLate,
  scheduleOf,
  shiftLabel,
  shiftTimeline,
  type ShiftedCue,
} from "~/lib/day-of";
import { todayIso } from "~/lib/finance";
import { dateLong, time12 } from "~/lib/format";
import { SEGMENT_LABEL, SUB_EVENT_LABEL } from "~/lib/wedding";
import { cn } from "~/shared/libretto";

type Surface = "ink" | "paper";

const STATUS_WORD: Record<DayOfMark, string | null> = {
  upcoming: null,
  started: "Started",
  done: "Done",
  delayed: "Late",
};

interface LiveItem extends ShiftedCue {
  item: TimelineItem;
  dayStatus: DayOfMark;
}

export function DayOfView({
  wedding,
  items,
  vendors,
  bookings,
  subEvents,
  onPatch,
}: {
  wedding: Wedding;
  items: TimelineItem[];
  vendors: Vendor[];
  bookings: Booking[];
  subEvents: SubEvent[];
  onPatch: (id: string, patch: Partial<Pick<TimelineItem, "dayStatus" | "delayMin">>) => void;
}) {
  const [tick, setTick] = useState(() => new Date());
  const [demoMin, setDemoMin] = useState<number | null>(null);

  useEffect(() => {
    if (demoMin != null) return;
    const id = window.setInterval(() => setTick(new Date()), 15000);
    return () => window.clearInterval(id);
  }, [demoMin]);

  const phoneMin = tick.getHours() * 60 + tick.getMinutes();
  const clockMin = demoMin ?? phoneMin;
  const live = shiftTimeline(items.map(scheduleOf)).map((cue) => {
    const item = items.find((row) => row.id === cue.id)!;
    return { ...cue, item, dayStatus: item.dayStatus };
  });
  const focus = dayOfFocus(live, clockMin);
  const aligned = alignClock(clockMin, live);
  const nowCues = focus.nowIds.map((id) => live.find((cue) => cue.id === id)).filter((cue): cue is LiveItem => cue != null);
  const nextCue = focus.nextId ? live.find((cue) => cue.id === focus.nextId) ?? null : null;
  const rest = live.filter((cue) => !focus.nowIds.includes(cue.id) && cue.id !== focus.nextId);
  const later = rest.filter((cue) => cue.liveStartMin >= aligned);
  const earlier = rest.filter((cue) => cue.liveStartMin < aligned);
  const weddingDay = wedding.date != null && wedding.date === todayIso();

  return (
    <div className="day-of min-h-svh">
      <a
        href="#day-of-now"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-20 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:outline focus:outline-2 focus:outline-neutral-950"
      >
        Skip to now
      </a>
      <header className="sticky top-0 z-10 border-b-2 border-neutral-950 bg-[oklch(0.985_0.012_95)]">
        <div className="mx-auto flex w-full max-w-xl flex-col gap-1 px-4 py-3">
          <Link
            to="/weddings/$weddingId"
            params={{ weddingId: wedding.id }}
            search={{ tab: "timeline" }}
            className="inline-flex h-12 items-center gap-2 self-start text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
            Timeline
          </Link>
          <h1>
            <CoupleName className="text-3xl leading-tight">{wedding.title}</CoupleName>
          </h1>
          <p className="text-base text-neutral-800">
            <span className="text-2xl font-semibold tabular-nums text-neutral-950">{time12(fromMin(clockMin))}</span>
            <span className="ml-2">{demoMin == null ? "Phone clock" : "Demo clock"}</span>
          </p>
          <p className="text-base text-neutral-800">
            {wedding.date ? dateLong(wedding.date) : "Date not set"}
            {wedding.date && !weddingDay ? " · This clock is for trying the day." : ""}
            {weddingDay ? " · Wedding day" : ""}
          </p>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 py-4">
        <ClockControls
          clockMin={clockMin}
          onDemo={(minute) => setDemoMin(minute)}
          onPhone={() => setDemoMin(null)}
          onCeremony={() => setDemoMin(toMin(wedding.ceremonyTime ?? "17:00"))}
          usingPhone={demoMin == null}
          ceremonyOn={demoMin != null && demoMin === toMin(wedding.ceremonyTime ?? "17:00")}
        />

        {items.length === 0 ? (
          <section className="rounded-xl border-2 border-neutral-950 bg-white p-4">
            <h2 className="text-xl font-semibold">No timeline yet</h2>
            <p className="mt-2 text-base text-neutral-800">Build the run of show on the timeline. Day-of reads that list.</p>
            <Link
              to="/weddings/$weddingId"
              params={{ weddingId: wedding.id }}
              search={{ tab: "timeline" }}
              className="mt-4 inline-flex h-12 items-center rounded-md border-2 border-neutral-950 bg-neutral-950 px-4 text-base font-semibold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950"
            >
              Open the timeline
            </Link>
          </section>
        ) : (
          <>
            <div id="day-of-now" aria-live="polite" className="flex flex-col gap-4">
              {nowCues.length === 0 ? (
                <section className="rounded-xl border-2 border-neutral-950 bg-white p-4">
                  <h2 className="text-sm font-semibold">Now</h2>
                  <p className="mt-1 text-2xl font-semibold leading-tight">Nothing at this minute</p>
                </section>
              ) : (
                nowCues.map((cue) => (
                  <CueCard
                    key={cue.id}
                    heading="Now"
                    cue={cue}
                    surface="ink"
                    contact={cueContact(cue.item.owner, vendors, bookings, wedding.id)}
                    eventLabel={eventName(cue.item, subEvents)}
                    onPatch={onPatch}
                  />
                ))
              )}
              {nextCue && (
                <CueCard
                  heading="Next"
                  cue={nextCue}
                  surface="paper"
                  contact={cueContact(nextCue.item.owner, vendors, bookings, wedding.id)}
                  eventLabel={eventName(nextCue.item, subEvents)}
                  onPatch={onPatch}
                />
              )}
            </div>
            <CueList heading="Later" cues={later} vendors={vendors} bookings={bookings} subEvents={subEvents} weddingId={wedding.id} onPatch={onPatch} />
            <CueList heading="Earlier" cues={earlier} vendors={vendors} bookings={bookings} subEvents={subEvents} weddingId={wedding.id} onPatch={onPatch} />
          </>
        )}
      </main>
    </div>
  );
}

function ClockControls({
  clockMin,
  onDemo,
  onPhone,
  onCeremony,
  usingPhone,
  ceremonyOn,
}: {
  clockMin: number;
  onDemo: (minute: number) => void;
  onPhone: () => void;
  onCeremony: () => void;
  usingPhone: boolean;
  ceremonyOn: boolean;
}) {
  return (
    <section className="rounded-xl border-2 border-neutral-950 bg-white p-4">
      <h2 className="text-sm font-semibold">Clock</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button type="button" className={paperButton(ceremonyOn)} aria-pressed={ceremonyOn} onClick={onCeremony}>
          Ceremony
        </button>
        <button type="button" className={paperButton(usingPhone)} aria-pressed={usingPhone} onClick={onPhone}>
          Phone clock
        </button>
      </div>
      <label className="mt-3 block">
        <span className="text-base font-semibold">Demo time</span>
        <input
          type="time"
          value={fromMin(clockMin)}
          onChange={(event) => {
            if (!event.target.value) return;
            onDemo(toMin(event.target.value));
          }}
          className="mt-1 h-12 w-full rounded-md border-2 border-neutral-950 bg-white px-3 text-lg tabular-nums text-neutral-950 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-950"
        />
      </label>
    </section>
  );
}

function CueList({
  heading,
  cues,
  vendors,
  bookings,
  subEvents,
  weddingId,
  onPatch,
}: {
  heading: string;
  cues: LiveItem[];
  vendors: Vendor[];
  bookings: Booking[];
  subEvents: SubEvent[];
  weddingId: string;
  onPatch: (id: string, patch: Partial<Pick<TimelineItem, "dayStatus" | "delayMin">>) => void;
}) {
  if (cues.length === 0) return null;
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{heading}</h2>
      {cues.map((cue) => (
        <CueCard
          key={cue.id}
          cue={cue}
          surface="paper"
          contact={cueContact(cue.item.owner, vendors, bookings, weddingId)}
          eventLabel={eventName(cue.item, subEvents)}
          onPatch={onPatch}
        />
      ))}
    </section>
  );
}

function CueCard({
  heading,
  cue,
  surface,
  contact,
  eventLabel,
  onPatch,
}: {
  heading?: string;
  cue: LiveItem;
  surface: Surface;
  contact: ReturnType<typeof cueContact>;
  eventLabel: string | null;
  onPatch: (id: string, patch: Partial<Pick<TimelineItem, "dayStatus" | "delayMin">>) => void;
}) {
  const item = cue.item;
  const moved = shiftLabel(cue);
  const soft = surface === "ink" ? "text-neutral-200" : "text-neutral-800";
  const status = STATUS_WORD[item.dayStatus];
  const where = [SEGMENT_LABEL[item.segment], eventLabel].filter(Boolean).join(" · ");
  return (
    <article className={cn("rounded-xl border-2 border-neutral-950 p-4", surface === "ink" ? "bg-neutral-950 text-white" : "bg-white")}>
      {heading && <h2 className="text-sm font-semibold">{heading}</h2>}
      <p className={cn("text-sm font-medium", heading && "mt-2", soft)}>
        {where}
        {status ? ` · ${status}` : ""}
      </p>
      <h3 className={cn("font-semibold leading-tight", heading ? "mt-1 text-3xl" : "mt-1 text-2xl")}>{item.title}</h3>
      <p className="mt-2 text-lg font-semibold tabular-nums">
        {item.durationMin > 0 ? `${time12(cue.liveStart)}–${time12(cue.liveEnd)}` : time12(cue.liveStart)}
      </p>
      {cue.shiftMin > 0 && (
        <p className={cn("mt-1 text-base", soft)}>
          <span className="line-through decoration-2">was {time12(cue.plannedStart)}</span>
          {moved ? ` · ${moved}` : ""}
        </p>
      )}
      <p className="mt-3 text-base">
        <span className="font-semibold">{contact.role}</span>
        {contact.contactName ? ` · ${contact.contactName}` : ""}
        {contact.vendorName ? ` · ${contact.vendorName}` : ""}
      </p>
      {contact.phone && <p className={cn("text-base tabular-nums", soft)}>{contact.phone}</p>}
      {item.location.trim() && <p className="mt-2 text-base">{item.location}</p>}
      {item.notes.trim() && <p className={cn("mt-2 text-base", soft)}>{item.notes}</p>}
      <MarkControls item={item} surface={surface} onPatch={onPatch} />
    </article>
  );
}

function MarkControls({
  item,
  surface,
  onPatch,
}: {
  item: TimelineItem;
  surface: Surface;
  onPatch: (id: string, patch: Partial<Pick<TimelineItem, "dayStatus" | "delayMin">>) => void;
}) {
  const showSlip = item.dayStatus === "delayed" || item.delayMin > 0;
  return (
    <div className="mt-4">
      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          className={markClass(surface, item.dayStatus === "started", "started")}
          aria-pressed={item.dayStatus === "started"}
          onClick={() => onPatch(item.id, { dayStatus: "started" })}
        >
          {item.dayStatus === "started" ? "Started" : "Start"}
        </button>
        <button
          type="button"
          className={markClass(surface, item.dayStatus === "done", "done")}
          aria-pressed={item.dayStatus === "done"}
          onClick={() => onPatch(item.id, { dayStatus: "done" })}
        >
          Done
        </button>
        <button
          type="button"
          className={markClass(surface, item.dayStatus === "delayed", "delayed")}
          aria-pressed={item.dayStatus === "delayed"}
          onClick={() => onPatch(item.id, { dayStatus: "delayed", delayMin: delayWhenMarkedLate(item.delayMin) })}
        >
          Late
        </button>
      </div>
      {showSlip && (
        <div className="mt-2 grid grid-cols-[4.5rem_1fr_4.5rem] items-center gap-2">
          <button
            type="button"
            className={markClass(surface, false, "started")}
            aria-label="15 minutes less late"
            disabled={item.delayMin <= 0}
            onClick={() => nudge(item, -DELAY_STEP_MIN, onPatch)}
          >
            −15
          </button>
          <p className="text-center text-base font-semibold tabular-nums">{item.delayMin} min late</p>
          <button
            type="button"
            className={markClass(surface, false, "started")}
            aria-label="15 minutes more late"
            disabled={item.delayMin >= MAX_DELAY_MIN}
            onClick={() => nudge(item, DELAY_STEP_MIN, onPatch)}
          >
            +15
          </button>
        </div>
      )}
      {item.delayMin > 0 && (
        <button type="button" className={cn(markClass(surface, false, "started"), "mt-2 w-full")} onClick={() => clearSlip(item, onPatch)}>
          On time
        </button>
      )}
    </div>
  );
}

function nudge(
  item: TimelineItem,
  delta: number,
  onPatch: (id: string, patch: Partial<Pick<TimelineItem, "dayStatus" | "delayMin">>) => void,
) {
  const delayMin = adjustDelay(item.delayMin, delta);
  if (delayMin === 0) {
    clearSlip(item, onPatch);
    return;
  }
  onPatch(item.id, {
    delayMin,
    dayStatus: item.dayStatus === "upcoming" ? "delayed" : item.dayStatus,
  });
}

function clearSlip(
  item: TimelineItem,
  onPatch: (id: string, patch: Partial<Pick<TimelineItem, "dayStatus" | "delayMin">>) => void,
) {
  onPatch(item.id, {
    delayMin: 0,
    dayStatus: item.dayStatus === "delayed" ? "upcoming" : item.dayStatus,
  });
}

function eventName(item: TimelineItem, subEvents: SubEvent[]): string | null {
  if (!item.subEventId) return null;
  const event = subEvents.find((row) => row.id === item.subEventId);
  if (!event) return null;
  const label = SUB_EVENT_LABEL[event.kind];
  if (label === SEGMENT_LABEL[item.segment]) return null;
  return label;
}

function paperButton(pressed: boolean) {
  return cn(markClass("paper", pressed, "started"), "w-full");
}

function markClass(surface: Surface, pressed: boolean, kind: "started" | "done" | "delayed") {
  const base =
    "inline-flex h-12 min-h-12 items-center justify-center rounded-md border-2 px-2 text-base font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-40";
  const focus = surface === "ink" ? "focus-visible:outline-white" : "focus-visible:outline-neutral-950";
  if (!pressed) {
    const idle = surface === "ink" ? "border-white bg-transparent text-white" : "border-neutral-950 bg-white text-neutral-950";
    return cn(base, focus, idle);
  }
  if (surface === "ink") {
    if (kind === "done") return cn(base, focus, "border-emerald-300 bg-emerald-300 text-neutral-950");
    if (kind === "delayed") return cn(base, focus, "border-amber-300 bg-amber-300 text-neutral-950");
    return cn(base, focus, "border-white bg-white text-neutral-950");
  }
  if (kind === "done") return cn(base, focus, "border-emerald-900 bg-emerald-900 text-white");
  if (kind === "delayed") return cn(base, focus, "border-amber-800 bg-amber-800 text-white");
  return cn(base, focus, "border-neutral-950 bg-neutral-950 text-white");
}
