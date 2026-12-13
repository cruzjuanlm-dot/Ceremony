import { fromMin, toMin } from "~/components/wedding/timeline/time";
import type { Booking, DayOfMark, TimelineItem, Vendor, VendorCategory } from "~/data/types";
import { VENDOR_CATEGORY_LABEL } from "~/lib/wedding";

/**
 * Day-of clock math for the master timeline.
 * The planned `time` on a cue never changes here. A late cue adds minutes,
 * and every cue after it starts that many minutes later. The screen draws
 * those live times. The planner's timeline still shows the plan.
 */

export const DEFAULT_DELAY_MIN = 15;
export const DELAY_STEP_MIN = 15;
export const MAX_DELAY_MIN = 180;

/** Fields for a cue nobody has marked yet. */
export const UNTOUCHED_CUE = { dayStatus: "upcoming" as const, delayMin: 0 };

export interface CueSchedule {
  id: string;
  time: string;
  durationMin: number;
  dayStatus: DayOfMark;
  delayMin: number;
}

export interface ShiftedCue {
  id: string;
  plannedStartMin: number;
  liveStartMin: number;
  liveEndMin: number;
  plannedStart: string;
  liveStart: string;
  liveEnd: string;
  /** Minutes the live start sits after the planned start. Zero means it did not move. */
  shiftMin: number;
  /** Minutes this cue itself is late. Later cues carry this forward. */
  ownDelayMin: number;
}

/**
 * Minutes this cue adds to everything after it.
 * An upcoming cue does not, even if a delay number was left on the row.
 * Done and started cues keep a delay that was already set, so marking
 * the cue done does not snap the rest of the day back.
 */
export function ownDelayMin(cue: Pick<CueSchedule, "dayStatus" | "delayMin">): number {
  if (cue.dayStatus === "upcoming") return 0;
  const n = cue.delayMin;
  if (typeof n !== "number" || !Number.isFinite(n) || n <= 0) return 0;
  return Math.min(MAX_DELAY_MIN, Math.round(n));
}

export function shiftTimeline(items: readonly CueSchedule[]): ShiftedCue[] {
  const sorted = [...items].sort(
    (a, b) => toMin(a.time) - toMin(b.time) || b.durationMin - a.durationMin || a.id.localeCompare(b.id),
  );
  let carried = 0;
  return sorted.map((it) => {
    const own = ownDelayMin(it);
    const shift = carried + own;
    const planned = toMin(it.time);
    const liveStart = planned + shift;
    const liveEnd = liveStart + Math.max(0, it.durationMin || 0);
    carried += own;
    return {
      id: it.id,
      plannedStartMin: planned,
      liveStartMin: liveStart,
      liveEndMin: liveEnd,
      plannedStart: fromMin(planned),
      liveStart: fromMin(liveStart),
      liveEnd: fromMin(liveEnd),
      shiftMin: shift,
      ownDelayMin: own,
    };
  });
}

/**
 * A wedding that runs past midnight stores the end as minutes after midnight
 * plus a day. A phone clock reading 12:40am is that same stretch, not the
 * morning before hair and makeup.
 */
export function alignClock(nowMin: number, cues: readonly Pick<ShiftedCue, "liveStartMin" | "liveEndMin">[]): number {
  if (cues.length === 0) return nowMin;
  const first = Math.min(...cues.map((c) => c.liveStartMin));
  const last = Math.max(...cues.map((c) => c.liveEndMin));
  if (last >= 1440 && nowMin < first && nowMin + 1440 <= last) return nowMin + 1440;
  return nowMin;
}

export function dayOfFocus(
  cues: readonly (ShiftedCue & { dayStatus: DayOfMark })[],
  nowMin: number,
): { nowIds: string[]; nextId: string | null } {
  const clock = alignClock(nowMin, cues);
  const nowIds = cues.filter((c) => isNow(c, clock)).map((c) => c.id);
  const now = new Set(nowIds);
  const next = cues.find((c) => c.dayStatus !== "done" && !now.has(c.id) && c.liveStartMin >= clock);
  return { nowIds, nextId: next?.id ?? null };
}

function isNow(cue: ShiftedCue & { dayStatus: DayOfMark }, clock: number): boolean {
  if (cue.dayStatus === "done") return false;
  if (cue.dayStatus === "started") return true;
  if (cue.liveEndMin === cue.liveStartMin) return clock === cue.liveStartMin;
  return clock >= cue.liveStartMin && clock < cue.liveEndMin;
}

/** The next delay after a +/− step. Zero clears the slip. */
export function adjustDelay(current: number, delta: number): number {
  const base = typeof current === "number" && Number.isFinite(current) ? current : 0;
  const next = Math.round(base + delta);
  if (next <= 0) return 0;
  return Math.min(MAX_DELAY_MIN, next);
}

/** Marking a cue late starts at 15 minutes when nobody has set a slip yet. */
export function delayWhenMarkedLate(current: number): number {
  if (typeof current === "number" && Number.isFinite(current) && current > 0) {
    return Math.min(MAX_DELAY_MIN, Math.round(current));
  }
  return DEFAULT_DELAY_MIN;
}

export interface CueContact {
  /** Who the timeline says is responsible. "—" when that line is blank. */
  role: string;
  /** Booked vendor's contact, when the role matches one. */
  contactName: string | null;
  /** Booked vendor's business, when it is a different name from the contact. */
  vendorName: string | null;
  /** Shown as text. Day-of mode does not place a call or send a message. */
  phone: string | null;
}

/**
 * Words the starter timeline already uses for a vendor category.
 * "Photographer" is not the category label "Photography", so the alias
 * is the bridge. A person's role ("Maid of honor") is not in this list.
 */
const ROLE_CATEGORY: Record<string, VendorCategory> = {
  "hair & makeup": "beauty",
  hmua: "beauty",
  photographer: "photography",
  florist: "florals",
  caterer: "catering",
  officiant: "officiant",
  musicians: "music",
  "dj / mc": "music",
  dj: "music",
  planner: "planning",
  coordinator: "planning",
  cake: "cake",
  venue: "venue",
};

function norm(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function categoryForRole(role: string): VendorCategory | null {
  const key = norm(role);
  if (ROLE_CATEGORY[key]) return ROLE_CATEGORY[key];
  const labeled = (Object.entries(VENDOR_CATEGORY_LABEL) as [VendorCategory, string][]).find(
    ([, label]) => norm(label) === key,
  );
  return labeled?.[0] ?? null;
}

/**
 * The person on the cue, plus the booked vendor contact when the role
 * names that vendor's category or the vendor itself. Declined and
 * not-yet-booked vendors stay off this card. Nothing is called or sent.
 */
export function cueContact(
  owner: string,
  vendors: readonly Pick<Vendor, "id" | "name" | "category" | "contactName" | "phone">[],
  bookings: readonly Pick<Booking, "weddingId" | "vendorId" | "stage">[],
  weddingId: string,
): CueContact {
  const role = owner.trim();
  const none: CueContact = { role: role || "—", contactName: null, vendorName: null, phone: null };
  const key = norm(role);
  if (!key) return none;

  const booked = bookings
    .filter((b) => b.weddingId === weddingId && b.stage === "booked")
    .map((b) => vendors.find((v) => v.id === b.vendorId))
    .filter((v): v is NonNullable<typeof v> => v != null);

  const named = booked.find((v) => norm(v.name) === key || norm(v.contactName) === key);
  const category = categoryForRole(role);
  const byCategory = category ? booked.find((v) => v.category === category) : undefined;
  const hit = named ?? byCategory;
  if (!hit) return none;

  const contact = hit.contactName.trim();
  const business = hit.name.trim();
  const phone = hit.phone.trim();
  const contactName = contact && norm(contact) !== key ? contact : !contact && business && norm(business) !== key ? business : null;
  const vendorName =
    business && norm(business) !== key && business !== contactName && business !== contact ? business : null;
  return {
    role,
    contactName,
    vendorName,
    phone: phone || null,
  };
}

/** One sentence for how far a cue has moved. Null when it is on the plan. */
export function shiftLabel(cue: Pick<ShiftedCue, "shiftMin" | "ownDelayMin">): string | null {
  if (cue.shiftMin <= 0) return null;
  if (cue.ownDelayMin <= 0) return `Moved ${cue.shiftMin} min`;
  if (cue.shiftMin === cue.ownDelayMin) return `${cue.ownDelayMin} min late`;
  return `${cue.ownDelayMin} min late, ${cue.shiftMin} min from the plan`;
}

export function scheduleOf(item: TimelineItem): CueSchedule {
  return {
    id: item.id,
    time: item.time,
    durationMin: item.durationMin,
    dayStatus: item.dayStatus,
    delayMin: item.delayMin,
  };
}
