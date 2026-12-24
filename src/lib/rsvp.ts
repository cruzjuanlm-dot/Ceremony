import {
  DEFAULT_MEAL_OPTIONS,
  DIETARY_PRESETS,
  type ChildrenPolicy,
  type Dataset,
  type DietaryPreset,
  type Guest,
  type Household,
  type MealChoice,
  type RsvpStatus,
  type SubEvent,
  type SubEventKind,
  type Wedding,
} from "~/data/types";

import { MEAL_LABEL, SUB_EVENT_LABEL, SUB_EVENT_ORDER } from "./wedding";

/**
 * Household RSVP rules. Lookup, validation, the submission reducer, and planner
 * rollups live here so a screen cannot invent a plus-one or count a meal the
 * household was never invited to choose.
 */

export const SEATED_MEAL_KINDS: readonly SubEventKind[] = ["welcome", "rehearsal", "reception", "brunch"];

export const DIETARY_LABEL: Record<DietaryPreset, string> = {
  gluten_free: "Gluten-free",
  nut_allergy: "Nut allergy",
  shellfish: "Shellfish allergy",
  vegan: "Vegan",
  vegetarian: "Vegetarian",
  dairy_free: "Dairy-free",
};

const RSVP_OK = new Set<RsvpStatus>(["pending", "attending", "declined"]);
const PRESET_OK = new Set<string>(DIETARY_PRESETS);
const MEAL_OK = new Set<string>(DEFAULT_MEAL_OPTIONS);

export function mealOptionsFor(wedding: Pick<Wedding, "mealOptions"> | null | undefined): MealChoice[] {
  const picked = (wedding?.mealOptions ?? []).filter((meal): meal is MealChoice => MEAL_OK.has(meal));
  return picked.length ? picked : [...DEFAULT_MEAL_OPTIONS];
}

export function defaultMealFor(guest: Pick<Guest, "isChild">, options: readonly MealChoice[]): MealChoice | null {
  if (guest.isChild && options.includes("kids")) return "kids";
  return options.find((meal) => meal !== "kids") ?? options[0] ?? null;
}

export function isSeatedMeal(kind: SubEventKind): boolean {
  return (SEATED_MEAL_KINDS as readonly string[]).includes(kind);
}

export function normalizeLookup(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9@._+\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function guestFullName(guest: Pick<Guest, "firstName" | "lastName">): string {
  return `${guest.firstName} ${guest.lastName}`.trim();
}

export function formatDietary(presets: readonly DietaryPreset[], note: string): string {
  const labels = presets.map((preset) => DIETARY_LABEL[preset]);
  const extra = note.trim();
  if (extra) labels.push(extra);
  return labels.join(", ");
}

export function inviteCodeFrom(name: string, used: Set<string>): string {
  const base =
    normalizeLookup(name)
      .replace(/[^a-z0-9]+/g, "")
      .slice(0, 10)
      .toUpperCase() || "GUEST";
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  let n = 2;
  while (used.has(`${base}${n}`)) n += 1;
  const code = `${base}${n}`;
  used.add(code);
  return code;
}

export interface LookupHousehold {
  id: string;
  name: string;
  /** First names only, so an ambiguous last name does not leak emails or notes. */
  firstNames: string[];
}

export type HouseholdLookup =
  | { status: "found"; household: Household }
  | { status: "choose"; households: LookupHousehold[] }
  | { status: "none" };

function membersOf(householdId: string, guests: readonly Guest[]): Guest[] {
  return guests.filter((guest) => guest.householdId === householdId);
}

function publicChoice(household: Household, guests: readonly Guest[]): LookupHousehold {
  return {
    id: household.id,
    name: household.name,
    firstNames: membersOf(household.id, guests)
      .map((guest) => guest.firstName.trim())
      .filter(Boolean),
  };
}

/**
 * Find a household on one wedding. A unique match returns the household.
 * Several last-name matches return labels and first names only.
 */
export function lookupHousehold(
  query: string,
  weddingId: string,
  households: readonly Household[],
  guests: readonly Guest[],
): HouseholdLookup {
  const needle = normalizeLookup(query);
  if (!needle) return { status: "none" };

  const own = households.filter((household) => household.weddingId === weddingId);
  const ownGuests = guests.filter((guest) => guest.weddingId === weddingId);

  const byEmail = ownGuests.filter((guest) => guest.email && normalizeLookup(guest.email) === needle);
  const emailHouseholds = uniqueHouseholds(byEmail, own);
  if (emailHouseholds.length === 1 && emailHouseholds[0]) return { status: "found", household: emailHouseholds[0] };

  const byFullName = ownGuests.filter((guest) => normalizeLookup(guestFullName(guest)) === needle);
  const nameHouseholds = uniqueHouseholds(byFullName, own);
  if (nameHouseholds.length === 1 && nameHouseholds[0]) return { status: "found", household: nameHouseholds[0] };
  if (nameHouseholds.length > 1) {
    return { status: "choose", households: nameHouseholds.map((household) => publicChoice(household, ownGuests)) };
  }

  const byHouseholdName = own.filter((household) => normalizeLookup(household.name) === needle);
  if (byHouseholdName.length === 1 && byHouseholdName[0]) return { status: "found", household: byHouseholdName[0] };

  const byLast = ownGuests.filter((guest) => normalizeLookup(guest.lastName) === needle);
  const lastHouseholds = uniqueHouseholds(byLast, own);
  if (lastHouseholds.length === 1 && lastHouseholds[0]) return { status: "found", household: lastHouseholds[0] };
  if (lastHouseholds.length > 1) {
    return { status: "choose", households: lastHouseholds.map((household) => publicChoice(household, ownGuests)) };
  }

  const byCode = own.filter((household) => normalizeLookup(household.inviteCode) === needle);
  if (byCode.length === 1 && byCode[0]) return { status: "found", household: byCode[0] };

  return { status: "none" };
}

function uniqueHouseholds(matched: readonly Guest[], households: readonly Household[]): Household[] {
  const ids = [...new Set(matched.map((guest) => guest.householdId).filter(Boolean))];
  return ids.flatMap((id) => {
    const household = households.find((row) => row.id === id);
    return household ? [household] : [];
  });
}

export function invitedEvents(household: Household, events: readonly SubEvent[]): SubEvent[] {
  const allowed = new Set(household.invitedSubEventIds);
  return events
    .filter((event) => event.weddingId === household.weddingId && allowed.has(event.id))
    .slice()
    .sort((a, b) => {
      const byDate = (a.date ?? "9999-99-99").localeCompare(b.date ?? "9999-99-99");
      if (byDate !== 0) return byDate;
      return SUB_EVENT_ORDER.indexOf(a.kind) - SUB_EVENT_ORDER.indexOf(b.kind);
    });
}

export interface RsvpGuestDraft {
  id?: string;
  firstName: string;
  lastName: string;
  isPlusOne: boolean;
  isChild: boolean;
  age: number | null;
  attendance: Record<string, RsvpStatus>;
  meal: MealChoice | null;
  dietaryPresets: DietaryPreset[];
  dietaryNote: string;
  accessibility: string;
}

export interface RsvpSubmission {
  householdId: string;
  notes: string;
  songRequest: string;
  accessibilityNotes: string;
  guests: RsvpGuestDraft[];
}

export type RsvpDenial =
  | "unknown-wedding"
  | "unknown-household"
  | "other-wedding"
  | "plus-one-disallowed"
  | "plus-one-over-cap"
  | "plus-one-unnamed"
  | "children-disallowed"
  | "children-over-cap"
  | "not-invited"
  | "meal-required"
  | "meal-unknown"
  | "missing-guest"
  | "empty-name";

export type RsvpResult =
  | { ok: true; tables: Dataset["tables"] }
  | { ok: false; reason: RsvpDenial };

export function rsvpMessage(reason: RsvpDenial): string {
  switch (reason) {
    case "unknown-wedding":
    case "other-wedding":
      return "That invitation is not on this wedding.";
    case "unknown-household":
      return "We could not find that household.";
    case "plus-one-disallowed":
      return "This invitation does not include a plus-one.";
    case "plus-one-over-cap":
      return "This invitation has no more plus-one places.";
    case "plus-one-unnamed":
      return "Please name your plus-one.";
    case "children-disallowed":
      return "This invitation is for adults only.";
    case "children-over-cap":
      return "This invitation has no more places for children.";
    case "not-invited":
      return "That part of the weekend is not on this invitation.";
    case "meal-required":
      return "Please choose a meal for each guest who is coming to a meal.";
    case "meal-unknown":
      return "That meal is not on this wedding's menu.";
    case "missing-guest":
      return "Every invited guest needs a reply.";
    case "empty-name":
      return "Please give each added guest a name, or leave the plus-one unnamed if the invitation allows it.";
  }
}

function attendingSeatedMeal(draft: RsvpGuestDraft, events: readonly SubEvent[]): boolean {
  return events.some((event) => isSeatedMeal(event.kind) && draft.attendance[event.id] === "attending");
}

function cleanAttendance(
  draft: RsvpGuestDraft,
  invited: readonly SubEvent[],
): { attendance: Record<string, RsvpStatus>; denied: RsvpDenial | null } {
  const allowed = new Set(invited.map((event) => event.id));
  const attendance: Record<string, RsvpStatus> = {};
  for (const [eventId, status] of Object.entries(draft.attendance ?? {})) {
    if (!allowed.has(eventId)) return { attendance, denied: "not-invited" };
    if (!RSVP_OK.has(status)) continue;
    attendance[eventId] = status;
  }
  for (const event of invited) {
    if (!attendance[event.id]) attendance[event.id] = "pending";
  }
  return { attendance, denied: null };
}

export function headlineRsvp(attendance: Record<string, RsvpStatus>, invited: readonly SubEvent[]): RsvpStatus {
  const reception = invited.find((event) => event.kind === "reception");
  if (reception && attendance[reception.id]) return attendance[reception.id]!;
  const ceremony = invited.find((event) => event.kind === "ceremony");
  if (ceremony && attendance[ceremony.id]) return attendance[ceremony.id]!;
  const values = invited.map((event) => attendance[event.id] ?? "pending");
  if (values.some((status) => status === "attending")) return "attending";
  if (values.length && values.every((status) => status === "declined")) return "declined";
  return "pending";
}

function cleanPresets(presets: readonly string[] | undefined): DietaryPreset[] {
  return DIETARY_PRESETS.filter((preset) => (presets ?? []).includes(preset) && PRESET_OK.has(preset));
}

/**
 * Apply one household RSVP. The wedding id comes from the link, not from the form.
 * Plus-ones and children already on the household stay; new ones must fit the rules.
 */
export function applyHouseholdRsvp(
  tables: Dataset["tables"],
  weddingId: string,
  submission: RsvpSubmission,
  now = new Date().toISOString(),
  newGuestId: () => string = () => "",
): RsvpResult {
  const wedding = tables.weddings.find((row) => row.id === weddingId);
  if (!wedding) return { ok: false, reason: "unknown-wedding" };

  const household = tables.households.find((row) => row.id === submission.householdId);
  if (!household) return { ok: false, reason: "unknown-household" };
  if (household.weddingId !== weddingId) return { ok: false, reason: "other-wedding" };

  const invited = invitedEvents(household, tables.subEvents);
  const options = mealOptionsFor(wedding);
  const existing = tables.guests.filter((guest) => guest.householdId === household.id);

  for (const guest of existing.filter((row) => !row.isPlusOne)) {
    if (!submission.guests.some((draft) => draft.id === guest.id)) return { ok: false, reason: "missing-guest" };
  }

  const plusOnes = submission.guests.filter((draft) => draft.isPlusOne);
  if (plusOnes.length > 0 && household.plusOneLimit <= 0) return { ok: false, reason: "plus-one-disallowed" };
  if (plusOnes.length > household.plusOneLimit) return { ok: false, reason: "plus-one-over-cap" };

  const children = submission.guests.filter((draft) => draft.isChild);
  if (children.length > 0 && household.childrenPolicy === "adults_only") return { ok: false, reason: "children-disallowed" };
  if (household.childrenLimit != null && children.length > household.childrenLimit) {
    return { ok: false, reason: "children-over-cap" };
  }

  const nextGuests: Guest[] = [];
  const keptIds = new Set<string>();

  for (const draft of submission.guests) {
    const prior = draft.id ? existing.find((guest) => guest.id === draft.id) : undefined;
    if (draft.id && !prior) return { ok: false, reason: "missing-guest" };
    if (prior && prior.weddingId !== weddingId) return { ok: false, reason: "other-wedding" };
    if (!prior && !draft.isPlusOne && !draft.isChild) return { ok: false, reason: "missing-guest" };

    const isPlusOne = prior ? prior.isPlusOne : draft.isPlusOne;
    const isChild = prior ? prior.isChild : draft.isChild;
    if (isPlusOne && household.plusOneNamed && !draft.firstName.trim()) return { ok: false, reason: "plus-one-unnamed" };
    if (!isPlusOne && !draft.firstName.trim()) return { ok: false, reason: "empty-name" };

    const cleaned = cleanAttendance(draft, invited);
    if (cleaned.denied) return { ok: false, reason: cleaned.denied };

    const attendingMeal = attendingSeatedMeal({ ...draft, attendance: cleaned.attendance }, invited);
    if (draft.meal && !options.includes(draft.meal)) return { ok: false, reason: "meal-unknown" };
    let meal = draft.meal && options.includes(draft.meal) ? draft.meal : null;
    if (attendingMeal && !meal) {
      meal = defaultMealFor({ isChild }, options);
      if (!meal) return { ok: false, reason: "meal-required" };
    }
    if (!attendingMeal) meal = null;

    const presets = cleanPresets(draft.dietaryPresets);
    const dietaryNote = draft.dietaryNote.trim();
    const rsvp = headlineRsvp(cleaned.attendance, invited);
    const firstName = draft.firstName.trim() || (isPlusOne ? "Guest" : "");
    const lastName = draft.lastName.trim() || prior?.lastName || existing[0]?.lastName || "";

    const row: Guest = {
      id: prior?.id ?? newGuestId(),
      weddingId,
      household: household.name,
      householdId: household.id,
      firstName,
      lastName,
      side: prior?.side ?? existing[0]?.side ?? "both",
      list: prior?.list ?? existing[0]?.list ?? "A",
      rsvp,
      meal: rsvp === "attending" ? meal : null,
      dietary: formatDietary(presets, dietaryNote),
      isPlusOne,
      isChild,
      role: prior?.role ?? "",
      table: rsvp === "attending" ? (prior?.table ?? null) : null,
      email: prior?.email ?? "",
      attendance: cleaned.attendance,
      dietaryPresets: presets,
      accessibility: draft.accessibility.trim(),
      age: isChild && typeof draft.age === "number" && Number.isFinite(draft.age) ? Math.max(0, Math.round(draft.age)) : null,
    };
    nextGuests.push(row);
    keptIds.add(row.id);
  }

  const guests = [...tables.guests.filter((guest) => guest.householdId !== household.id), ...nextGuests];

  const households = tables.households.map((row) =>
    row.id === household.id
      ? {
          ...row,
          notes: submission.notes.trim(),
          songRequest: submission.songRequest.trim(),
          accessibilityNotes: submission.accessibilityNotes.trim(),
          lastSubmittedAt: now,
        }
      : row,
  );

  return { ok: true, tables: { ...tables, guests, households } };
}

export interface SubEventRollup {
  subEventId: string;
  kind: SubEventKind;
  label: string;
  invited: number;
  attending: number;
  declined: number;
  pending: number;
  meals: Partial<Record<MealChoice, number>>;
  dietary: { guestId: string; name: string; dietary: string }[];
  accessibility: { guestId: string; name: string; note: string }[];
}

export function rollupSubEvent(
  event: SubEvent,
  households: readonly Household[],
  guests: readonly Guest[],
): SubEventRollup {
  const invitedHouseholds = new Set(
    households.filter((household) => household.weddingId === event.weddingId && household.invitedSubEventIds.includes(event.id)).map((h) => h.id),
  );
  const rows = guests.filter((guest) => guest.weddingId === event.weddingId && invitedHouseholds.has(guest.householdId));
  const meals: Partial<Record<MealChoice, number>> = {};
  const dietary: SubEventRollup["dietary"] = [];
  const accessibility: SubEventRollup["accessibility"] = [];
  let attending = 0;
  let declined = 0;
  let pending = 0;
  for (const guest of rows) {
    const status = guest.attendance[event.id] ?? "pending";
    if (status === "attending") {
      attending += 1;
      if (guest.meal) meals[guest.meal] = (meals[guest.meal] ?? 0) + 1;
      if (guest.dietary.trim()) dietary.push({ guestId: guest.id, name: guestFullName(guest), dietary: guest.dietary });
      if (guest.accessibility.trim()) {
        accessibility.push({ guestId: guest.id, name: guestFullName(guest), note: guest.accessibility });
      }
    } else if (status === "declined") declined += 1;
    else pending += 1;
  }
  return {
    subEventId: event.id,
    kind: event.kind,
    label: SUB_EVENT_LABEL[event.kind],
    invited: rows.length,
    attending,
    declined,
    pending,
    meals,
    dietary,
    accessibility,
  };
}

export function rollupWedding(
  weddingId: string,
  events: readonly SubEvent[],
  households: readonly Household[],
  guests: readonly Guest[],
): SubEventRollup[] {
  return events
    .filter((event) => event.weddingId === weddingId)
    .slice()
    .sort((a, b) => SUB_EVENT_ORDER.indexOf(a.kind) - SUB_EVENT_ORDER.indexOf(b.kind))
    .map((event) => rollupSubEvent(event, households, guests));
}

export function attendanceForInvite(invitedIds: readonly string[], status: RsvpStatus): Record<string, RsvpStatus> {
  return Object.fromEntries(invitedIds.map((id) => [id, status]));
}

export function blankHousehold(input: {
  id?: string;
  weddingId: string;
  name: string;
  inviteCode: string;
  invitedSubEventIds: string[];
  plusOneLimit?: number;
  plusOneNamed?: boolean;
  childrenPolicy?: ChildrenPolicy;
  childrenLimit?: number | null;
  demoHint?: string;
}): Household {
  return {
    id: input.id ?? "",
    weddingId: input.weddingId,
    name: input.name,
    inviteCode: input.inviteCode,
    invitedSubEventIds: input.invitedSubEventIds,
    plusOneLimit: input.plusOneLimit ?? 0,
    plusOneNamed: input.plusOneNamed ?? true,
    childrenPolicy: input.childrenPolicy ?? "adults_only",
    childrenLimit: input.childrenLimit ?? null,
    notes: "",
    songRequest: "",
    accessibilityNotes: "",
    lastSubmittedAt: null,
    demoHint: input.demoHint ?? "",
  };
}

function dietaryFromLegacy(text: string): DietaryPreset[] {
  const needle = normalizeLookup(text);
  const found: DietaryPreset[] = [];
  if (/gluten/.test(needle)) found.push("gluten_free");
  if (/nut/.test(needle)) found.push("nut_allergy");
  if (/shellfish/.test(needle)) found.push("shellfish");
  if (/\bvegan\b/.test(needle)) found.push("vegan");
  if (/vegetarian/.test(needle)) found.push("vegetarian");
  if (/dairy/.test(needle)) found.push("dairy_free");
  return found;
}

function readAttendance(raw: unknown, invitedIds: readonly string[], fallback: RsvpStatus): Record<string, RsvpStatus> {
  const source = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const attendance: Record<string, RsvpStatus> = {};
  for (const id of invitedIds) {
    const value = source[id];
    attendance[id] = value === "attending" || value === "declined" || value === "pending" ? value : fallback;
  }
  return attendance;
}

/**
 * Build household rows from the older guest.household labels, and fill the
 * guest RSVP fields. Running it twice leaves a v12 save unchanged.
 */
export function migrateHouseholds(tables: Dataset["tables"]): boolean {
  let changed = false;
  if (!Array.isArray(tables.households)) {
    tables.households = [];
    changed = true;
  }
  if (!Array.isArray(tables.guests)) return changed;
  if (!Array.isArray(tables.subEvents)) tables.subEvents = [];
  if (!Array.isArray(tables.weddings)) tables.weddings = [];

  for (const wedding of tables.weddings) {
    if (!Array.isArray(wedding.mealOptions) || wedding.mealOptions.length === 0) {
      wedding.mealOptions = [...DEFAULT_MEAL_OPTIONS];
      changed = true;
    } else {
      const clean = mealOptionsFor(wedding);
      if (clean.length !== wedding.mealOptions.length || clean.some((meal, i) => meal !== wedding.mealOptions[i])) {
        wedding.mealOptions = clean;
        changed = true;
      }
    }
  }

  const weddingIds = new Set(tables.weddings.map((wedding) => wedding.id));
  const keptHouseholds: Household[] = [];
  for (const row of tables.households) {
    if (!row || typeof row !== "object" || typeof row.weddingId !== "string" || !weddingIds.has(row.weddingId)) {
      changed = true;
      continue;
    }
    const next = normalizeHousehold(row, tables.subEvents.filter((event) => event.weddingId === row.weddingId).map((event) => event.id));
    if (!sameHousehold(row, next)) changed = true;
    keptHouseholds.push(next);
  }
  if (keptHouseholds.length !== tables.households.length) changed = true;
  tables.households = keptHouseholds;

  const usedCodes = new Map<string, Set<string>>();
  for (const household of tables.households) {
    const used = usedCodes.get(household.weddingId) ?? new Set<string>();
    used.add(household.inviteCode);
    usedCodes.set(household.weddingId, used);
  }

  const byKey = new Map<string, Household>();
  for (const household of tables.households) {
    byKey.set(`${household.weddingId}::${household.name}`, household);
  }

  for (const guest of tables.guests) {
    const label = (guest.household || guestFullName(guest) || "Guest").trim();
    const key = `${guest.weddingId}::${label}`;
    let household = guest.householdId ? tables.households.find((row) => row.id === guest.householdId) : undefined;
    if (!household) household = byKey.get(key);
    if (!household) {
      const eventIds = tables.subEvents.filter((event) => event.weddingId === guest.weddingId).map((event) => event.id);
      const used = usedCodes.get(guest.weddingId) ?? new Set<string>();
      usedCodes.set(guest.weddingId, used);
      household = blankHousehold({
        id: `hh_${guest.weddingId}_${tables.households.length + 1}`,
        weddingId: guest.weddingId,
        name: label,
        inviteCode: inviteCodeFrom(label, used),
        invitedSubEventIds: eventIds,
      });
      tables.households.push(household);
      byKey.set(key, household);
      changed = true;
    }
    if (guest.householdId !== household.id) {
      guest.householdId = household.id;
      changed = true;
    }
    if (guest.household !== household.name) {
      guest.household = household.name;
      changed = true;
    }
  }

  // Household rules inferred from members that already exist on an older save.
  for (const household of tables.households) {
    const members = tables.guests.filter((guest) => guest.householdId === household.id);
    if (household.plusOneLimit === 0 && members.some((guest) => guest.isPlusOne)) {
      household.plusOneLimit = members.filter((guest) => guest.isPlusOne).length;
      household.plusOneNamed = members.filter((guest) => guest.isPlusOne).every((guest) => guest.firstName.trim().length > 0);
      changed = true;
    }
    if (household.childrenPolicy === "adults_only" && members.some((guest) => guest.isChild) && !household.demoHint) {
      household.childrenPolicy = "allowed";
      changed = true;
    }
  }

  for (const guest of tables.guests) {
    const household = tables.households.find((row) => row.id === guest.householdId);
    const invitedIds = household?.invitedSubEventIds ?? [];
    const fallback: RsvpStatus = guest.rsvp === "attending" || guest.rsvp === "declined" ? guest.rsvp : "pending";
    const attendance = readAttendance(guest.attendance, invitedIds, fallback);
    if (!sameAttendance(guest.attendance, attendance)) {
      guest.attendance = attendance;
      changed = true;
    }
    if (!Array.isArray(guest.dietaryPresets)) {
      guest.dietaryPresets = dietaryFromLegacy(guest.dietary ?? "");
      changed = true;
    } else {
      const presets = cleanPresets(guest.dietaryPresets);
      if (presets.length !== guest.dietaryPresets.length) {
        guest.dietaryPresets = presets;
        changed = true;
      }
    }
    if (typeof guest.accessibility !== "string") {
      guest.accessibility = "";
      changed = true;
    }
    if (guest.age !== null && (typeof guest.age !== "number" || !Number.isFinite(guest.age))) {
      guest.age = null;
      changed = true;
    }
    if (guest.age === undefined) {
      guest.age = null;
      changed = true;
    }
    if (typeof guest.dietary !== "string") {
      guest.dietary = "";
      changed = true;
    }
  }

  return changed;
}

function normalizeHousehold(row: Household, weddingEventIds: readonly string[]): Household {
  const allowed = new Set(weddingEventIds);
  const invited = Array.isArray(row.invitedSubEventIds) ? row.invitedSubEventIds.filter((id) => allowed.has(id)) : [...weddingEventIds];
  const plusOneLimit = typeof row.plusOneLimit === "number" && row.plusOneLimit >= 0 ? Math.round(row.plusOneLimit) : 0;
  const childrenPolicy: ChildrenPolicy = row.childrenPolicy === "allowed" ? "allowed" : "adults_only";
  const childrenLimit =
    typeof row.childrenLimit === "number" && Number.isFinite(row.childrenLimit) && row.childrenLimit >= 0
      ? Math.round(row.childrenLimit)
      : null;
  return {
    id: row.id || `hh_${row.weddingId}`,
    weddingId: row.weddingId,
    name: typeof row.name === "string" && row.name.trim() ? row.name : "Household",
    inviteCode: typeof row.inviteCode === "string" && row.inviteCode.trim() ? row.inviteCode.trim().toUpperCase() : "GUEST",
    invitedSubEventIds: invited,
    plusOneLimit,
    plusOneNamed: row.plusOneNamed !== false,
    childrenPolicy,
    childrenLimit: childrenPolicy === "adults_only" ? null : childrenLimit,
    notes: typeof row.notes === "string" ? row.notes : "",
    songRequest: typeof row.songRequest === "string" ? row.songRequest : "",
    accessibilityNotes: typeof row.accessibilityNotes === "string" ? row.accessibilityNotes : "",
    lastSubmittedAt: typeof row.lastSubmittedAt === "string" ? row.lastSubmittedAt : null,
    demoHint: typeof row.demoHint === "string" ? row.demoHint : "",
  };
}

function sameHousehold(row: Household, next: Household): boolean {
  return (
    row.id === next.id &&
    row.weddingId === next.weddingId &&
    row.name === next.name &&
    row.inviteCode === next.inviteCode &&
    row.plusOneLimit === next.plusOneLimit &&
    row.plusOneNamed === next.plusOneNamed &&
    row.childrenPolicy === next.childrenPolicy &&
    row.childrenLimit === next.childrenLimit &&
    row.notes === next.notes &&
    row.songRequest === next.songRequest &&
    row.accessibilityNotes === next.accessibilityNotes &&
    row.lastSubmittedAt === next.lastSubmittedAt &&
    row.demoHint === next.demoHint &&
    Array.isArray(row.invitedSubEventIds) &&
    row.invitedSubEventIds.length === next.invitedSubEventIds.length &&
    next.invitedSubEventIds.every((id, i) => id === row.invitedSubEventIds[i])
  );
}

function sameAttendance(raw: unknown, next: Record<string, RsvpStatus>): boolean {
  if (!raw || typeof raw !== "object") return false;
  const current = raw as Record<string, unknown>;
  const keys = Object.keys(next);
  if (Object.keys(current).length !== keys.length) return false;
  return keys.every((key) => current[key] === next[key]);
}

export function rsvpPath(weddingId: string): string {
  return `/rsvp/${weddingId}`;
}

export { MEAL_LABEL };
