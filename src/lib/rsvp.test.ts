import { expect, test } from "bun:test";

import { DEFAULT_MEAL_OPTIONS, type Dataset, type Guest, type Household, type SubEvent, type Wedding } from "~/data/types";

import {
  applyHouseholdRsvp,
  lookupHousehold,
  migrateHouseholds,
  rollupSubEvent,
  type RsvpSubmission,
} from "./rsvp";

const wedding: Wedding = {
  id: "wed_1",
  clientId: null,
  title: "Camila & Andrés",
  date: "2026-12-26",
  ceremonyTime: "17:30",
  venueId: null,
  ceremonyVenueId: null,
  city: "Dorado, PR",
  guestEstimate: 110,
  budgetTarget: 95000,
  ceremonyType: "symbolic",
  destination: true,
  style: "",
  importantNotes: "",
  rainPlan: "",
  mealOptions: [...DEFAULT_MEAL_OPTIONS],
  createdAt: "2026-01-01",
};

const events: SubEvent[] = [
  { id: "sub_reh", weddingId: "wed_1", kind: "rehearsal", date: "2026-12-25", time: "17:00", location: "Parish" },
  { id: "sub_cer", weddingId: "wed_1", kind: "ceremony", date: "2026-12-26", time: "17:30", location: "Lawn" },
  { id: "sub_rec", weddingId: "wed_1", kind: "reception", date: "2026-12-26", time: "19:15", location: "Ballroom" },
  { id: "sub_bru", weddingId: "wed_1", kind: "brunch", date: "2026-12-27", time: "11:00", location: "Terrace" },
];

function household(patch: Partial<Household> & Pick<Household, "id" | "name" | "inviteCode">): Household {
  return {
    weddingId: "wed_1",
    invitedSubEventIds: events.map((event) => event.id),
    plusOneLimit: 0,
    plusOneNamed: true,
    childrenPolicy: "adults_only",
    childrenLimit: null,
    notes: "",
    songRequest: "",
    accessibilityNotes: "",
    lastSubmittedAt: null,
    demoHint: "",
    ...patch,
  };
}

function guest(patch: Partial<Guest> & Pick<Guest, "id" | "firstName" | "lastName" | "householdId" | "household">): Guest {
  return {
    weddingId: "wed_1",
    side: "partner1",
    list: "A",
    rsvp: "pending",
    meal: null,
    dietary: "",
    isPlusOne: false,
    isChild: false,
    role: "",
    table: null,
    email: "",
    attendance: {},
    dietaryPresets: [],
    accessibility: "",
    age: null,
    ...patch,
  };
}

function tables(patch: Partial<Dataset["tables"]> = {}): Dataset["tables"] {
  return {
    clients: [],
    weddings: [wedding],
    subEvents: events,
    vendors: [],
    bookings: [],
    budgetLines: [],
    gratuities: [],
    payments: [],
    linePayments: [],
    tasks: [],
    timeline: [],
    guests: [],
    households: [],
    roomBlocks: [],
    appointments: [],
    emails: [],
    documents: [],
    portalShares: [],
    ...patch,
  };
}

test("lookup matches invite code, email, full name, and last name without regard to case or spaces", () => {
  const rivera = household({ id: "hh_r", name: "The Rivera family", inviteCode: "RIVERA" });
  const guests = [
    guest({
      id: "g1",
      householdId: "hh_r",
      household: rivera.name,
      firstName: "María",
      lastName: "Rivera",
      email: "maria.rivera@mail.example",
    }),
  ];

  expect(lookupHousehold("  rivera  ", "wed_1", [rivera], guests)).toMatchObject({ status: "found", household: { id: "hh_r" } });
  expect(lookupHousehold("MARIA.RIVERA@MAIL.EXAMPLE", "wed_1", [rivera], guests).status).toBe("found");
  expect(lookupHousehold("maria   rivera", "wed_1", [rivera], guests).status).toBe("found");
  expect(lookupHousehold("The Rivera family", "wed_1", [rivera], guests).status).toBe("found");
  expect(lookupHousehold("nobody", "wed_1", [rivera], guests)).toEqual({ status: "none" });
});

test("an ambiguous last name asks the guest to pick a household and hides private details", () => {
  const a = household({ id: "hh_a", name: "The Rivera family", inviteCode: "RIVERA" });
  const b = household({ id: "hh_b", name: "Luis Rivera", inviteCode: "LRIVERA" });
  const guests = [
    guest({ id: "g1", householdId: "hh_a", household: a.name, firstName: "María", lastName: "Rivera", email: "secret-a@mail.example" }),
    guest({ id: "g2", householdId: "hh_b", household: b.name, firstName: "Luis", lastName: "Rivera", email: "secret-b@mail.example" }),
  ];

  const result = lookupHousehold("Rivera", "wed_1", [a, b], guests);
  expect(result.status).toBe("choose");
  if (result.status !== "choose") throw new Error("expected a choice");
  expect(result.households).toEqual([
    { id: "hh_a", name: "The Rivera family", firstNames: ["María"] },
    { id: "hh_b", name: "Luis Rivera", firstNames: ["Luis"] },
  ]);
  expect(JSON.stringify(result)).not.toContain("secret-");
});

test("a plus-one cannot be added when the household disallows it or is already at the cap", () => {
  const hh = household({ id: "hh_s", name: "Luis Soto", inviteCode: "SOTO", plusOneLimit: 0 });
  const solo = guest({ id: "g_s", householdId: "hh_s", household: hh.name, firstName: "Luis", lastName: "Soto" });
  const data = tables({ households: [hh], guests: [solo] });
  const draft: RsvpSubmission = {
    householdId: "hh_s",
    notes: "",
    songRequest: "",
    accessibilityNotes: "",
    guests: [
      {
        id: "g_s",
        firstName: "Luis",
        lastName: "Soto",
        isPlusOne: false,
        isChild: false,
        age: null,
        attendance: { sub_cer: "attending", sub_rec: "attending", sub_reh: "declined", sub_bru: "declined" },
        meal: "fish",
        dietaryPresets: [],
        dietaryNote: "",
        accessibility: "",
      },
      {
        firstName: "Alex",
        lastName: "Soto",
        isPlusOne: true,
        isChild: false,
        age: null,
        attendance: { sub_cer: "attending", sub_rec: "attending" },
        meal: "beef",
        dietaryPresets: [],
        dietaryNote: "",
        accessibility: "",
      },
    ],
  };
  expect(applyHouseholdRsvp(data, "wed_1", draft)).toEqual({ ok: false, reason: "plus-one-disallowed" });

  const allowed = { ...hh, plusOneLimit: 1, plusOneNamed: false };
  const over = applyHouseholdRsvp(tables({ households: [allowed], guests: [solo] }), "wed_1", {
    ...draft,
    guests: [
      draft.guests[0]!,
      draft.guests[1]!,
      { ...draft.guests[1]!, firstName: "Sam" },
    ],
  });
  expect(over).toEqual({ ok: false, reason: "plus-one-over-cap" });
});

test("an unnamed plus-one is kept when the invitation allows it", () => {
  const hh = household({ id: "hh_s", name: "Luis Soto", inviteCode: "SOTO", plusOneLimit: 1, plusOneNamed: false });
  const solo = guest({ id: "g_s", householdId: "hh_s", household: hh.name, firstName: "Luis", lastName: "Soto" });
  const result = applyHouseholdRsvp(
    tables({ households: [hh], guests: [solo] }),
    "wed_1",
    {
      householdId: "hh_s",
      notes: "",
      songRequest: "",
      accessibilityNotes: "",
      guests: [
        {
          id: "g_s",
          firstName: "Luis",
          lastName: "Soto",
          isPlusOne: false,
          isChild: false,
          age: null,
          attendance: { sub_cer: "attending", sub_rec: "attending", sub_reh: "pending", sub_bru: "pending" },
          meal: "chicken",
          dietaryPresets: [],
          dietaryNote: "",
          accessibility: "",
        },
        {
          firstName: "",
          lastName: "",
          isPlusOne: true,
          isChild: false,
          age: null,
          attendance: { sub_cer: "attending", sub_rec: "attending", sub_reh: "declined", sub_bru: "declined" },
          meal: "vegetarian",
          dietaryPresets: [],
          dietaryNote: "",
          accessibility: "",
        },
      ],
    },
    "2026-12-01T12:00:00.000Z",
    () => "gst_plus",
  );
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("expected success");
  const plus = result.tables.guests.find((row) => row.id === "gst_plus");
  expect(plus).toMatchObject({ firstName: "Guest", isPlusOne: true, meal: "vegetarian", rsvp: "attending" });
  expect(result.tables.households[0]?.lastSubmittedAt).toBe("2026-12-01T12:00:00.000Z");
});

test("children cannot be added to an adults-only household", () => {
  const hh = household({ id: "hh_c", name: "Emma Chen", inviteCode: "CHEN", childrenPolicy: "adults_only" });
  const solo = guest({ id: "g_c", householdId: "hh_c", household: hh.name, firstName: "Emma", lastName: "Chen" });
  const result = applyHouseholdRsvp(tables({ households: [hh], guests: [solo] }), "wed_1", {
    householdId: "hh_c",
    notes: "",
    songRequest: "",
    accessibilityNotes: "",
    guests: [
      {
        id: "g_c",
        firstName: "Emma",
        lastName: "Chen",
        isPlusOne: false,
        isChild: false,
        age: null,
        attendance: { sub_rec: "attending" },
        meal: "fish",
        dietaryPresets: [],
        dietaryNote: "",
        accessibility: "",
      },
      {
        firstName: "Mia",
        lastName: "Chen",
        isPlusOne: false,
        isChild: true,
        age: 6,
        attendance: { sub_rec: "attending" },
        meal: "kids",
        dietaryPresets: [],
        dietaryNote: "",
        accessibility: "",
      },
    ],
  });
  expect(result).toEqual({ ok: false, reason: "children-disallowed" });
});

test("a guest cannot RSVP to a sub-event the household was not invited to", () => {
  const hh = household({
    id: "hh_m",
    name: "The Morales family",
    inviteCode: "MORALES",
    invitedSubEventIds: ["sub_cer", "sub_rec", "sub_bru"],
    childrenPolicy: "allowed",
    childrenLimit: 3,
  });
  const adult = guest({ id: "g_m", householdId: "hh_m", household: hh.name, firstName: "Carmen", lastName: "Morales" });
  const result = applyHouseholdRsvp(tables({ households: [hh], guests: [adult] }), "wed_1", {
    householdId: "hh_m",
    notes: "",
    songRequest: "",
    accessibilityNotes: "",
    guests: [
      {
        id: "g_m",
        firstName: "Carmen",
        lastName: "Morales",
        isPlusOne: false,
        isChild: false,
        age: null,
        attendance: { sub_cer: "attending", sub_rec: "attending", sub_bru: "attending", sub_reh: "attending" },
        meal: "beef",
        dietaryPresets: [],
        dietaryNote: "",
        accessibility: "",
      },
    ],
  });
  expect(result).toEqual({ ok: false, reason: "not-invited" });
});

test("attending a seated meal fills a default when the wedding has no menu, and rollups count only invitees", () => {
  const hh = household({
    id: "hh_v",
    name: "The Vega household",
    inviteCode: "VEGA",
    invitedSubEventIds: ["sub_cer", "sub_rec"],
  });
  const other = household({ id: "hh_x", name: "Other", inviteCode: "OTHER", invitedSubEventIds: ["sub_rec"] });
  const vega = guest({
    id: "g_v",
    householdId: "hh_v",
    household: hh.name,
    firstName: "Rosa",
    lastName: "Vega",
  });
  const stranger = guest({
    id: "g_x",
    householdId: "hh_x",
    household: other.name,
    firstName: "Pat",
    lastName: "Other",
    attendance: { sub_rec: "attending" },
    meal: "beef",
    rsvp: "attending",
  });
  const bareWedding = { ...wedding, mealOptions: [] };
  const result = applyHouseholdRsvp(
    tables({ weddings: [bareWedding], households: [hh, other], guests: [vega, stranger] }),
    "wed_1",
    {
      householdId: "hh_v",
      notes: "Need a quiet table",
      songRequest: "La Vida Es Un Carnaval",
      accessibilityNotes: "Wheelchair access",
      guests: [
        {
          id: "g_v",
          firstName: "Rosa",
          lastName: "Vega",
          isPlusOne: false,
          isChild: false,
          age: null,
          attendance: { sub_cer: "attending", sub_rec: "attending" },
          meal: null,
          dietaryPresets: ["nut_allergy"],
          dietaryNote: "severe",
          accessibility: "Wheelchair",
        },
      ],
    },
    "2026-12-02T00:00:00.000Z",
  );
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error("expected success");
  const saved = result.tables.guests.find((row) => row.id === "g_v");
  expect(saved?.meal).toBe("beef");
  expect(saved?.dietary).toBe("Nut allergy, severe");
  expect(saved?.attendance).toEqual({ sub_cer: "attending", sub_rec: "attending" });

  const reception = events.find((event) => event.id === "sub_rec")!;
  const rollup = rollupSubEvent(reception, result.tables.households, result.tables.guests);
  expect(rollup.attending).toBe(2);
  expect(rollup.meals.beef).toBe(2);
  expect(rollup.dietary).toEqual([{ guestId: "g_v", name: "Rosa Vega", dietary: "Nut allergy, severe" }]);
  expect(rollup.accessibility).toEqual([{ guestId: "g_v", name: "Rosa Vega", note: "Wheelchair" }]);

  const rehearsal = events.find((event) => event.id === "sub_reh")!;
  expect(rollupSubEvent(rehearsal, result.tables.households, result.tables.guests).invited).toBe(0);
});

test("migrating older guests builds households and copies the headline RSVP onto invited sub-events", () => {
  const legacy = tables({
    households: undefined as unknown as Household[],
    guests: [
      {
        id: "g_old",
        weddingId: "wed_1",
        household: "The Rivera family",
        firstName: "José",
        lastName: "Rivera",
        side: "partner1",
        list: "A",
        rsvp: "attending",
        meal: "fish",
        dietary: "Nut allergy",
        isPlusOne: false,
        isChild: false,
        role: "",
        table: 2,
        email: "jose@mail.example",
      } as Guest,
    ],
  });
  const weddings = [{ ...wedding, mealOptions: undefined as unknown as Wedding["mealOptions"] }];
  legacy.weddings = weddings;

  expect(migrateHouseholds(legacy)).toBe(true);
  expect(legacy.households).toHaveLength(1);
  expect(legacy.households[0]?.name).toBe("The Rivera family");
  expect(legacy.households[0]?.invitedSubEventIds).toEqual(events.map((event) => event.id));
  expect(legacy.guests[0]?.householdId).toBe(legacy.households[0]?.id);
  expect(legacy.guests[0]?.attendance.sub_rec).toBe("attending");
  expect(legacy.guests[0]?.dietaryPresets).toContain("nut_allergy");
  expect(legacy.weddings[0]?.mealOptions).toEqual([...DEFAULT_MEAL_OPTIONS]);

  expect(migrateHouseholds(legacy)).toBe(false);
});
