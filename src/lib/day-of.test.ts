import { expect, test } from "bun:test";

import { toMin } from "~/components/wedding/timeline/time";
import type { Booking, Vendor } from "~/data/types";

import {
  adjustDelay,
  alignClock,
  cueContact,
  dayOfFocus,
  delayWhenMarkedLate,
  ownDelayMin,
  shiftLabel,
  shiftTimeline,
  type CueSchedule,
} from "./day-of";

function cue(partial: Partial<CueSchedule> & Pick<CueSchedule, "id" | "time">): CueSchedule {
  return {
    durationMin: 30,
    dayStatus: "upcoming",
    delayMin: 0,
    ...partial,
  };
}

test("repeated +15 steps accumulate delay, undo, and never rewrite the planned time", () => {
  const ceremony = cue({
    id: "ceremony",
    time: "17:30",
    durationMin: 35,
    dayStatus: "delayed",
    delayMin: delayWhenMarkedLate(0),
  });
  const photos = cue({ id: "photos", time: "18:05", durationMin: 25 });
  expect(ceremony.delayMin).toBe(15);

  const at15 = shiftTimeline([ceremony, photos]);
  expect(at15.find((c) => c.id === "ceremony")).toMatchObject({ plannedStart: "17:30", liveStart: "17:45", ownDelayMin: 15 });
  expect(at15.find((c) => c.id === "photos")).toMatchObject({ plannedStart: "18:05", liveStart: "18:20", shiftMin: 15 });

  let slip = adjustDelay(ceremony.delayMin, 15);
  expect(slip).toBe(30);
  const at30 = shiftTimeline([{ ...ceremony, delayMin: slip }, photos]);
  expect(at30.find((c) => c.id === "ceremony")).toMatchObject({ plannedStart: "17:30", liveStart: "18:00", ownDelayMin: 30 });
  expect(at30.find((c) => c.id === "photos")).toMatchObject({ plannedStart: "18:05", liveStart: "18:35", shiftMin: 30 });

  slip = adjustDelay(slip, -15);
  expect(slip).toBe(15);
  const back = shiftTimeline([{ ...ceremony, delayMin: slip }, photos]);
  expect(back.find((c) => c.id === "photos")).toMatchObject({ liveStart: "18:20", shiftMin: 15 });
  expect(back.every((c) => c.plannedStart === (c.id === "ceremony" ? "17:30" : "18:05"))).toBe(true);
});

test("a late cue moves itself and every cue after it", () => {
  const live = shiftTimeline([
    cue({ id: "a", time: "16:00", durationMin: 30 }),
    cue({ id: "b", time: "16:30", durationMin: 60, dayStatus: "delayed", delayMin: 15 }),
    cue({ id: "c", time: "17:30", durationMin: 10 }),
  ]);

  expect(live.map((c) => [c.id, c.liveStart, c.liveEnd, c.shiftMin, c.ownDelayMin])).toEqual([
    ["a", "16:00", "16:30", 0, 0],
    ["b", "16:45", "17:45", 15, 15],
    ["c", "17:45", "17:55", 15, 0],
  ]);
  expect(shiftLabel(live[1]!)).toBe("15 min late");
  expect(shiftLabel(live[2]!)).toBe("Moved 15 min");
  expect(shiftLabel(live[0]!)).toBeNull();
});

test("two late cues stack, and marking one done keeps the slip", () => {
  const live = shiftTimeline([
    cue({ id: "a", time: "16:00", durationMin: 30, dayStatus: "done", delayMin: 10 }),
    cue({ id: "b", time: "16:30", durationMin: 20, dayStatus: "delayed", delayMin: 15 }),
    cue({ id: "c", time: "17:00", durationMin: 10, dayStatus: "started", delayMin: 0 }),
  ]);

  expect(live.find((c) => c.id === "a")?.shiftMin).toBe(10);
  expect(live.find((c) => c.id === "b")).toMatchObject({ liveStart: "16:55", shiftMin: 25, ownDelayMin: 15 });
  expect(live.find((c) => c.id === "c")?.liveStart).toBe("17:25");
  expect(shiftLabel(live.find((c) => c.id === "b")!)).toBe("15 min late, 25 min from the plan");
});

test("an upcoming cue does not apply a leftover delay", () => {
  const live = shiftTimeline([
    cue({ id: "a", time: "16:00", dayStatus: "upcoming", delayMin: 40 }),
    cue({ id: "b", time: "16:30" }),
  ]);
  expect(ownDelayMin({ dayStatus: "upcoming", delayMin: 40 })).toBe(0);
  expect(live.map((c) => c.shiftMin)).toEqual([0, 0]);
  expect(live[1]?.liveStart).toBe("16:30");
});

test("cues are ordered by planned time, longer one first when the minute matches", () => {
  const live = shiftTimeline([
    cue({ id: "short", time: "18:00", durationMin: 10 }),
    cue({ id: "long", time: "18:00", durationMin: 40, dayStatus: "delayed", delayMin: 5 }),
  ]);
  expect(live.map((c) => c.id)).toEqual(["long", "short"]);
  expect(live[1]?.shiftMin).toBe(5);
});

test("the clock picks now and next from the live window", () => {
  const items = [
    cue({ id: "ready", time: "16:00", durationMin: 30 }),
    cue({ id: "vows", time: "16:30", durationMin: 30 }),
    cue({ id: "dinner", time: "17:30", durationMin: 60 }),
  ];
  const live = withStatus(items);

  expect(dayOfFocus(live, toMin("16:10"))).toEqual({ nowIds: ["ready"], nextId: "vows" });
  expect(dayOfFocus(live, toMin("16:30"))).toEqual({ nowIds: ["vows"], nextId: "dinner" });
  expect(dayOfFocus(live, toMin("15:00"))).toEqual({ nowIds: [], nextId: "ready" });
  expect(dayOfFocus(live, toMin("19:00"))).toEqual({ nowIds: [], nextId: null });
});

test("a done cue is not now, and a started cue stays now after its window", () => {
  const items = [
    cue({ id: "ready", time: "16:00", durationMin: 30, dayStatus: "done" }),
    cue({ id: "vows", time: "16:30", durationMin: 20, dayStatus: "started" }),
    cue({ id: "dinner", time: "18:00", durationMin: 30 }),
  ];
  const live = withStatus(items);

  expect(dayOfFocus(live, toMin("16:10"))).toEqual({ nowIds: ["vows"], nextId: "dinner" });
  expect(dayOfFocus(live, toMin("17:10"))).toEqual({ nowIds: ["vows"], nextId: "dinner" });
});

test("overlapping cues can both be now", () => {
  const items = [
    cue({ id: "photos", time: "18:00", durationMin: 40 }),
    cue({ id: "cocktails", time: "18:10", durationMin: 50 }),
  ];
  const live = shiftTimeline(items).map((c) => ({ ...c, dayStatus: "upcoming" as const }));
  expect(dayOfFocus(live, toMin("18:20")).nowIds).toEqual(["photos", "cocktails"]);
});

test("a clock after midnight still lands inside a cue that crossed midnight", () => {
  const items = [cue({ id: "out", time: "23:30", durationMin: 90 })];
  const live = shiftTimeline(items).map((c) => ({ ...c, dayStatus: "upcoming" as const }));
  expect(live[0]).toMatchObject({ liveStart: "23:30", liveEnd: "01:00" });
  expect(alignClock(toMin("00:30"), live)).toBe(toMin("00:30") + 1440);
  expect(dayOfFocus(live, toMin("00:30"))).toEqual({ nowIds: ["out"], nextId: null });
  expect(dayOfFocus(live, toMin("10:00")).nowIds).toEqual([]);
});

function withStatus(items: CueSchedule[]) {
  return shiftTimeline(items).map((c) => ({
    ...c,
    dayStatus: items.find((it) => it.id === c.id)!.dayStatus,
  }));
}

test("delay steps stay between on time and three hours", () => {
  expect(adjustDelay(15, 15)).toBe(30);
  expect(adjustDelay(10, -15)).toBe(0);
  expect(adjustDelay(170, 15)).toBe(180);
  expect(delayWhenMarkedLate(0)).toBe(15);
  expect(delayWhenMarkedLate(30)).toBe(30);
});

function vendor(partial: Partial<Vendor> & Pick<Vendor, "id" | "name" | "category" | "contactName">): Vendor {
  return {
    email: "",
    phone: "(787) 555-0100",
    city: "San Juan, PR",
    instagram: "",
    preferred: false,
    notes: "",
    ...partial,
  };
}

function booking(vendorId: string, stage: Booking["stage"]): Booking {
  return {
    id: `bkg_${vendorId}`,
    weddingId: "wed_1",
    vendorId,
    stage,
    amount: null,
    arrivalTime: null,
    subEventId: null,
    notes: "",
  };
}

test("a role finds the booked vendor contact and ignores a vendor that is not booked", () => {
  const photo = vendor({
    id: "ven_photo",
    name: "Luz de Tarde Photography",
    category: "photography",
    contactName: "Gabriela Rosado",
    phone: "(787) 555-0148",
  });
  const quoted = vendor({
    id: "ven_other",
    name: "Hartwell Studio",
    category: "photography",
    contactName: "Ben Hartwell",
  });
  const beauty = vendor({
    id: "ven_beauty",
    name: "Glam Isla Beauty",
    category: "beauty",
    contactName: "Yamilet Ortiz",
    phone: "(787) 555-0160",
  });
  const bookings = [booking("ven_other", "quoted"), booking("ven_photo", "booked"), booking("ven_beauty", "booked")];
  const vendors = [photo, quoted, beauty];

  expect(cueContact("Photographer", vendors, bookings, "wed_1")).toEqual({
    role: "Photographer",
    contactName: "Gabriela Rosado",
    vendorName: "Luz de Tarde Photography",
    phone: "(787) 555-0148",
  });
  expect(cueContact("Hair & makeup", vendors, bookings, "wed_1").contactName).toBe("Yamilet Ortiz");
  expect(cueContact("Maid of honor", vendors, bookings, "wed_1")).toEqual({
    role: "Maid of honor",
    contactName: null,
    vendorName: null,
    phone: null,
  });
  expect(cueContact("  ", vendors, bookings, "wed_1").role).toBe("—");
});

test("a declined vendor is not the day-of contact", () => {
  const dj = vendor({ id: "ven_dj", name: "DJ Marea", category: "music", contactName: "Carlos Marrero" });
  expect(cueContact("DJ / MC", [dj], [booking("ven_dj", "declined")], "wed_1")).toEqual({
    role: "DJ / MC",
    contactName: null,
    vendorName: null,
    phone: null,
  });
});
