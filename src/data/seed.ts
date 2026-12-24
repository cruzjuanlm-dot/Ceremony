import type {
  Appointment,
  BudgetCategory,
  BudgetLine,
  Booking,
  BookingStage,
  CeremonyType,
  Client,
  Dataset,
  FeeTerms,
  DocumentRecord,
  Email,
  Gratuity,
  Guest,
  Household,
  MealChoice,
  Payment,
  Plan,
  RoomBlock,
  ServiceLevel,
  ClientStatus,
  SubEvent,
  SubEventKind,
  Task,
  TimelineItem,
  Vendor,
  VendorCategory,
  Wedding,
} from "./types";
import { DEFAULT_MEAL_OPTIONS, blankApproval, blankGuestRsvp } from "./types";
import { attendanceForInvite, blankHousehold, formatDietary, inviteCodeFrom } from "~/lib/rsvp";
import { plannerFee, splitAmount, splitContract, suggestedTip } from "~/lib/finance";
import { jurisdictionOf, subEventKindForBudgetLine, subEventKindForSegment, subEventKindForVendor } from "~/lib/wedding";

/**
 * Demo seed. Every date is an OFFSET from "today" (the moment the dataset is first created),
 * so the prototype always shows a wedding this week, overdue payments, RSVPs trickling in —
 * never a stale snapshot. A seeded PRNG keeps the output identical for the same day.
 *
 * All businesses and people are fictional.
 */

/* ---------- helpers ------------------------------------------------------------------ */

function prng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const iso = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

function addDays(base: Date, n: number) {
  const d = new Date(base.getFullYear(), base.getMonth(), base.getDate());
  d.setDate(d.getDate() + n);
  return d;
}

/** Weddings land on Saturdays. */
function saturdayNear(base: Date, n: number) {
  const d = addDays(base, n);
  const shift = (6 - d.getDay() + 7) % 7;
  return addDays(d, shift);
}

function at(day: Date, hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const d = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
  return d.toISOString();
}

const minutesToHHMM = (mins: number) => {
  const m = ((mins % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};
const hhmmToMinutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
};

const round50 = (n: number) => Math.round(n / 50) * 50;

let counter = 0;
const id = (p: string) => `${p}_${(++counter).toString(36).padStart(4, "0")}`;

/* ---------- vendor directory --------------------------------------------------------- */

type VendorSeed = Omit<Vendor, "id">;

const V = (
  name: string,
  category: VendorCategory,
  contactName: string,
  city: string,
  extra: Partial<VendorSeed> = {},
): VendorSeed => {
  const handle = name.toLowerCase().replace(/[^a-z0-9]+/g, "");
  return {
    name,
    category,
    contactName,
    email: `${contactName.split(" ")[0].toLowerCase()}@${handle.slice(0, 18)}.example`,
    phone: city.includes("FL")
      ? `(305) 555-${String(1000 + handle.length * 37).slice(-4)}`
      : `(787) 555-${String(1000 + handle.length * 41).slice(-4)}`,
    city,
    instagram: `@${handle.slice(0, 20)}`,
    preferred: false,
    notes: "",
    ...extra,
  };
};

const PRO_VENDORS: VendorSeed[] = [
  V("Hacienda Las Palmas", "venue", "Rosa Méndez", "Dorado, PR", {
    preferred: true,
    capacity: 250,
    indoorOutdoor: "both",
    address: "Carr. 693 Km 8.2, Dorado, PR",
    notes: "Covered terrace is the rain plan. Generator on site. Load-in via service road only.",
  }),
  V("Casa Coralina Old San Juan", "venue", "Álvaro Pagán", "San Juan, PR", {
    preferred: true,
    capacity: 180,
    indoorOutdoor: "both",
    address: "Calle del Cristo, Viejo San Juan, PR",
    notes: "Courtyard fits 180 seated. Street parking is impossible — book valet or shuttles.",
  }),
  V("Villa Marbella Rincón", "venue", "Kelsey Ward", "Rincón, PR", {
    capacity: 120,
    indoorOutdoor: "outdoor",
    address: "Sector Puntas, Rincón, PR",
    notes: "Sunset ceremonies on the lawn. Tent required Jun–Nov (hurricane season).",
  }),
  V("Hacienda Monte Alto", "venue", "Luis Ortega", "Ponce, PR", {
    capacity: 300,
    indoorOutdoor: "both",
    address: "Carr. 14, Ponce, PR",
  }),
  V("The Bayfront Estate", "venue", "Melissa Grant", "Miami, FL", {
    preferred: true,
    capacity: 220,
    indoorOutdoor: "both",
    address: "Biscayne Bay, Miami, FL",
    notes: "Noise curfew 11pm. Requires $2M liability COI from every vendor.",
  }),
  V("Magnolia House St. Augustine", "venue", "Grace Holloway", "St. Augustine, FL", {
    capacity: 150,
    indoorOutdoor: "both",
  }),
  V("Sabor Isleño Catering", "catering", "Chef Ramón Vélez", "San Juan, PR", {
    preferred: true,
    notes: "Lechón station is the crowd favorite. Needs final headcount 10 days out.",
  }),
  V("Coastal Table Co.", "catering", "Priya Shah", "Miami, FL"),
  V("Luz de Tarde Photography", "photography", "Gabriela Rosado", "San Juan, PR", {
    preferred: true,
  }),
  V("Hartwell Studio", "photography", "Ben Hartwell", "Miami, FL"),
  V("Reel Isla Films", "videography", "Tomás Acevedo", "Carolina, PR"),
  V("Flor y Canto Florals", "florals", "Daniela Cruz", "Guaynabo, PR", { preferred: true }),
  V("Petal & Palm", "florals", "Hannah Lee", "Fort Lauderdale, FL"),
  V("Orquesta Tropicana", "music", "Héctor Rivera", "Bayamón, PR", {
    notes: "12-piece salsa orchestra. Needs a 20×16 stage and 2 dedicated circuits.",
  }),
  V("DJ Marea", "music", "Carlos Marrero", "San Juan, PR", { preferred: true }),
  V("Padre Miguel Santana", "officiant", "Padre Miguel Santana", "San Juan, PR", {
    notes: "Requires Pre-Cana certificate and baptismal records 3 months ahead.",
  }),
  V("Rev. Linda Moore", "officiant", "Linda Moore", "Miami, FL"),
  V("Glam Isla Beauty", "beauty", "Yamilet Ortiz", "San Juan, PR", { preferred: true }),
  V("La Dulcería Cakes", "cake", "Maribel Soto", "Caguas, PR"),
  V("Isla Event Rentals", "rentals", "Pedro Nazario", "Toa Baja, PR", { preferred: true }),
  V("Lumen Lighting PR", "lighting", "José Figueroa", "San Juan, PR"),
  V("Papel Fino Stationery", "stationery", "Andrea Vidal", "San Juan, PR"),
  V("Caribe Shuttle & Limo", "transportation", "Rafael Quiñones", "Carolina, PR"),
  V("Dorado Bay Resort", "accommodation", "Group Sales", "Dorado, PR"),
];

const DIY_VENDORS: VendorSeed[] = [
  V("Hacienda Monte Alto", "venue", "Luis Ortega", "Ponce, PR", {
    capacity: 300,
    indoorOutdoor: "both",
    address: "Carr. 14, Ponce, PR",
    notes: "Includes tables, chairs and a coordinator for the day. Rain plan: the old coffee barn.",
  }),
  V("Sabor Isleño Catering", "catering", "Chef Ramón Vélez", "San Juan, PR"),
  V("Luz de Tarde Photography", "photography", "Gabriela Rosado", "San Juan, PR"),
  V("Reel Isla Films", "videography", "Tomás Acevedo", "Carolina, PR"),
  V("Flor y Canto Florals", "florals", "Daniela Cruz", "Guaynabo, PR"),
  V("DJ Marea", "music", "Carlos Marrero", "San Juan, PR"),
  V("Parroquia San Antonio (Ponce)", "officiant", "Oficina parroquial", "Ponce, PR"),
  V("Glam Isla Beauty", "beauty", "Yamilet Ortiz", "San Juan, PR"),
  V("La Dulcería Cakes", "cake", "Maribel Soto", "Caguas, PR"),
  V("Papel Fino Stationery", "stationery", "Andrea Vidal", "San Juan, PR"),
  V("Caribe Shuttle & Limo", "transportation", "Rafael Quiñones", "Carolina, PR"),
];

/* ---------- templates ---------------------------------------------------------------- */

/**
 * Typical share of a US wedding budget by line (blend of WeddingWire / Joy / WalletHub — see
 * docs/WEDDING_INDUSTRY_RESEARCH.md). These shares sum to 0.97 of the target (gratuities
 * are envelopes, below); real couples also keep a
 * 5–10% unassigned buffer, which is why seeded projections land near, not on, the target.
 * Gratuities are not in this split: once a vendor is booked, an envelope is seeded from
 * suggestedTip() and written as its own Gratuities budget line.
 */
const BUDGET_SPLIT: { category: BudgetCategory; lines: [string, number][] }[] = [
  { category: "Venue & catering", lines: [["Venue rental", 0.3], ["Catering & bar", 0.17]] },
  { category: "Photo & video", lines: [["Photography", 0.065], ["Videography", 0.045]] },
  { category: "Florals & decor", lines: [["Florals", 0.09]] },
  { category: "Music & entertainment", lines: [["DJ / band", 0.07]] },
  { category: "Attire & beauty", lines: [["Wedding attire", 0.05], ["Hair & makeup", 0.02]] },
  { category: "Planning", lines: [["Planner / coordinator", 0.06]] },
  { category: "Rentals & lighting", lines: [["Rentals & lighting", 0.03]] },
  { category: "Stationery", lines: [["Save-the-dates & invitations", 0.02]] },
  { category: "Rings", lines: [["Wedding bands", 0.02]] },
  { category: "Cake & desserts", lines: [["Wedding cake", 0.01]] },
  { category: "Transportation", lines: [["Guest shuttles", 0.01]] },
  { category: "Ceremony", lines: [["Officiant / church & license", 0.01]] },
];

/** Payment installments by vendor type: [label, share of contract, days before wedding | "signing"]. */
const PAYMENT_PLAN: Partial<Record<VendorCategory, [string, number, number | "signing"][]>> = {
  venue: [["Deposit", 0.5, "signing"], ["Second payment", 0.25, 180], ["Final balance", 0.25, 30]],
  catering: [["Deposit", 0.3, "signing"], ["Second payment", 0.4, 90], ["Final balance", 0.3, 14]],
  photography: [["Retainer", 0.4, "signing"], ["Final balance", 0.6, 14]],
  videography: [["Retainer", 0.4, "signing"], ["Final balance", 0.6, 14]],
  beauty: [["Retainer", 0.3, "signing"], ["Balance (day of)", 0.7, 0]],
};
const DEFAULT_PLAN: [string, number, number | "signing"][] = [
  ["Deposit", 0.5, "signing"],
  ["Second payment", 0.25, 60],
  ["Final balance", 0.25, 14],
];

/**
 * Venue and catering contracts carry a service charge (research §1.8, about 18–22%)
 * and sales tax. Puerto Rico's IVU is 11.5%. Florida uses a typical combined 7%.
 * This is not a gratuity.
 */
function contractCharge(
  description: string,
  city: string,
): { serviceChargePct: number; taxPct: number | null } | null {
  if (description !== "Venue rental" && description !== "Catering & bar") return null;
  const place = jurisdictionOf(city);
  return {
    serviceChargePct: description === "Catering & bar" ? 20 : 18,
    taxPct: place === "FL" ? 7 : place === "PR" ? 11.5 : null,
  };
}

const LINE_VENDOR: Record<string, VendorCategory> = {
  "Venue rental": "venue",
  "Catering & bar": "catering",
  Photography: "photography",
  Videography: "videography",
  Florals: "florals",
  "DJ / band": "music",
  "Hair & makeup": "beauty",
  "Rentals & lighting": "rentals",
  "Officiant / church & license": "officiant",
  "Save-the-dates & invitations": "stationery",
  "Wedding cake": "cake",
  "Guest shuttles": "transportation",
};

/** When each vendor typically gets booked, in days before the wedding. */
const BOOK_LEAD: Record<string, number> = {
  venue: 400,
  catering: 330,
  photography: 320,
  videography: 280,
  music: 260,
  officiant: 240,
  florals: 210,
  beauty: 180,
  rentals: 150,
  stationery: 170,
  cake: 120,
  transportation: 100,
};

const CHECKLIST: { phase: string; daysBefore: number; title: string; owner: Task["owner"] }[] = [
  { phase: "12+ months", daysBefore: 400, title: "Set the budget and top three priorities", owner: "couple" },
  { phase: "12+ months", daysBefore: 390, title: "Draft the guest list (A and B lists)", owner: "couple" },
  { phase: "12+ months", daysBefore: 380, title: "Book the venue", owner: "planner" },
  { phase: "12+ months", daysBefore: 360, title: "Choose the wedding party and padrinos", owner: "couple" },
  { phase: "9–12 months", daysBefore: 330, title: "Book photographer and videographer", owner: "planner" },
  { phase: "9–12 months", daysBefore: 320, title: "Book caterer and schedule a tasting", owner: "planner" },
  { phase: "9–12 months", daysBefore: 300, title: "Reserve hotel room blocks", owner: "planner" },
  { phase: "9–12 months", daysBefore: 290, title: "Launch the wedding website", owner: "couple" },
  { phase: "6–9 months", daysBefore: 250, title: "Book band or DJ", owner: "planner" },
  { phase: "6–9 months", daysBefore: 240, title: "Confirm officiant or church; start Pre-Cana if Catholic", owner: "couple" },
  { phase: "6–9 months", daysBefore: 220, title: "Send save-the-dates", owner: "couple" },
  { phase: "6–9 months", daysBefore: 210, title: "Book florist and finalize the design", owner: "planner" },
  { phase: "6–9 months", daysBefore: 190, title: "Order the dress and attire", owner: "couple" },
  { phase: "4–6 months", daysBefore: 170, title: "Book hair and makeup trial", owner: "couple" },
  { phase: "4–6 months", daysBefore: 150, title: "Book rentals and lighting", owner: "planner" },
  { phase: "4–6 months", daysBefore: 130, title: "Order the cake after a tasting", owner: "couple" },
  { phase: "4–6 months", daysBefore: 120, title: "Plan the rehearsal dinner and welcome party", owner: "planner" },
  { phase: "2–4 months", daysBefore: 100, title: "Book guest transportation", owner: "planner" },
  { phase: "2–4 months", daysBefore: 70, title: "Buy the rings", owner: "couple" },
  { phase: "2–4 months", daysBefore: 60, title: "Mail invitations", owner: "couple" },
  { phase: "2–4 months", daysBefore: 50, title: "Gather marriage license documents", owner: "couple" },
  { phase: "1–2 months", daysBefore: 35, title: "RSVP deadline — chase missing replies", owner: "couple" },
  { phase: "1–2 months", daysBefore: 28, title: "Draft the day-of timeline and share with vendors", owner: "planner" },
  { phase: "1–2 months", daysBefore: 21, title: "Finalize the seating chart", owner: "couple" },
  { phase: "Final weeks", daysBefore: 12, title: "Send the final headcount and meals to the caterer", owner: "planner" },
  { phase: "Final weeks", daysBefore: 10, title: "Confirm every vendor's arrival time", owner: "planner" },
  { phase: "Final weeks", daysBefore: 7, title: "Prepare tip envelopes and final payments", owner: "planner" },
  { phase: "Week of", daysBefore: 3, title: "Pack the day-of emergency kit", owner: "planner" },
  { phase: "Week of", daysBefore: 1, title: "Run the rehearsal", owner: "planner" },
];

const TIMELINE: { offset: number; dur: number; title: string; segment: TimelineItem["segment"]; location: string; owner: string }[] = [
  { offset: -300, dur: 180, title: "Hair and makeup begins", segment: "getting_ready", location: "Bridal suite", owner: "Hair & makeup" },
  { offset: -210, dur: 30, title: "Photographer arrives; detail shots", segment: "getting_ready", location: "Bridal suite", owner: "Photographer" },
  { offset: -150, dur: 30, title: "Florist delivers bouquets and boutonnieres", segment: "getting_ready", location: "Bridal suite", owner: "Florist" },
  { offset: -120, dur: 30, title: "Getting dressed", segment: "getting_ready", location: "Bridal suite", owner: "Maid of honor" },
  { offset: -90, dur: 20, title: "First look", segment: "photos", location: "Garden", owner: "Photographer" },
  { offset: -65, dur: 30, title: "Wedding party and padrinos photos", segment: "photos", location: "Garden", owner: "Photographer" },
  { offset: -30, dur: 30, title: "Guests arrive; prelude music", segment: "ceremony", location: "Ceremony site", owner: "Musicians" },
  { offset: 0, dur: 35, title: "Ceremony", segment: "ceremony", location: "Ceremony site", owner: "Officiant" },
  { offset: 35, dur: 25, title: "Family formal photos", segment: "photos", location: "Ceremony site", owner: "Photographer" },
  { offset: 45, dur: 60, title: "Cocktail hour", segment: "cocktail", location: "Terrace", owner: "Caterer" },
  { offset: 105, dur: 10, title: "Grand entrance", segment: "reception", location: "Ballroom", owner: "DJ / MC" },
  { offset: 115, dur: 8, title: "First dance", segment: "reception", location: "Ballroom", owner: "DJ / MC" },
  { offset: 125, dur: 60, title: "Dinner service and toasts", segment: "reception", location: "Ballroom", owner: "Caterer" },
  { offset: 195, dur: 10, title: "Parent dances", segment: "reception", location: "Ballroom", owner: "DJ / MC" },
  { offset: 210, dur: 10, title: "Cake cutting", segment: "reception", location: "Ballroom", owner: "Caterer" },
  { offset: 225, dur: 30, title: "Hora loca", segment: "reception", location: "Ballroom", owner: "DJ / MC" },
  { offset: 330, dur: 15, title: "Last dance and sparkler send-off", segment: "after", location: "Front drive", owner: "Planner" },
  { offset: 345, dur: 90, title: "Vendor breakdown and load-out", segment: "after", location: "Venue", owner: "Planner" },
];

const FIRST_ES = ["María", "José", "Carmen", "Luis", "Ana", "Carlos", "Lucía", "Javier", "Elena", "Miguel", "Rosa", "Pedro", "Isabel", "Rafael", "Gloria", "Fernando", "Marta", "Héctor", "Teresa", "Ángel", "Paola", "Ricardo", "Yolanda", "Manuel", "Adriana", "Jorge", "Beatriz", "Alejandro", "Diana", "Eduardo"];
const LAST_ES = ["Rivera", "Rodríguez", "Colón", "Torres", "Ortiz", "Vázquez", "Santiago", "Díaz", "Cruz", "Morales", "Ramos", "Rosario", "Figueroa", "Medina", "Nieves", "Pagán", "Acevedo", "Quiñones", "Soto", "Maldonado"];
const FIRST_EN = ["Emma", "Liam", "Olivia", "Noah", "Ava", "James", "Sophia", "Benjamin", "Mia", "Lucas", "Charlotte", "Henry", "Amelia", "Jack", "Harper", "Owen", "Ella", "Wyatt", "Grace", "Leo"];
const LAST_EN = ["Smith", "Johnson", "Miller", "Davis", "Wilson", "Anderson", "Taylor", "Thomas", "Moore", "Martin", "Clark", "Lewis", "Walker", "Hall", "Young", "King"];

const ROLES = ["Maid of honor", "Best man", "Madrina", "Padrino", "Padrino de arras", "Madrina de lazo", "Bridesmaid", "Groomsman", "Flower girl", "Ring bearer"];

/* ---------- per-wedding generators --------------------------------------------------- */

interface WeddingSpec {
  wedding: Omit<Wedding, "id" | "createdAt">;
  daysOut: number; // negative = already happened
  client?: Omit<Client, "id" | "createdAt">;
  englishGuests?: boolean;
  /** Vendors for this wedding: category → vendor name in the directory. */
  vendors: Partial<Record<VendorCategory, string>>;
  roomBlock?: Omit<RoomBlock, "id" | "weddingId" | "cutoffDate"> & { cutoffDaysBefore: number };
  /** Force a few vendors into an earlier pipeline stage for realism. */
  stageOverrides?: Partial<Record<VendorCategory, BookingStage>>;
}

function build(plan: Plan, specs: WeddingSpec[], vendorSeeds: VendorSeed[], today: Date, rand: () => number): Dataset {
  counter = 0;
  const vendors: Vendor[] = vendorSeeds.map((v) => ({ ...v, id: id("ven") }));
  const byName = new Map(vendors.map((v) => [v.name, v]));

  const t: Dataset["tables"] = {
    clients: [],
    weddings: [],
    subEvents: [],
    vendors,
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
  };

  for (const spec of specs) {
    const wDate = spec.daysOut === Infinity ? null : saturdayNear(today, spec.daysOut);
    const daysOut = wDate ? Math.round((wDate.getTime() - addDays(today, 0).getTime()) / 86400000) : 9999;
    const created = addDays(today, -Math.min(420, Math.max(30, 420 - Math.max(daysOut, 0))));

    let clientId: string | null = null;
    if (spec.client) {
      const c: Client = { ...spec.client, id: id("cli"), createdAt: iso(created) };
      t.clients.push(c);
      clientId = c.id;
    }

    const venue = spec.vendors.venue ? byName.get(spec.vendors.venue) : undefined;
    const ceremonyVenue = spec.vendors.officiant && spec.wedding.ceremonyType === "catholic"
      ? undefined
      : venue;
    const w: Wedding = {
      ...spec.wedding,
      id: id("wed"),
      clientId,
      date: wDate ? iso(wDate) : null,
      venueId: venue?.id ?? null,
      ceremonyVenueId: ceremonyVenue?.id ?? venue?.id ?? null,
      mealOptions: [...DEFAULT_MEAL_OPTIONS],
      createdAt: iso(created),
    };
    t.weddings.push(w);
    if (!wDate) continue; // an undated inquiry has no plan yet

    const day = (n: number) => addDays(wDate, -n);
    const isPast = (d: Date) => d.getTime() < today.getTime();
    const ceremonyMin = hhmmToMinutes(w.ceremonyTime ?? "17:00");
    // Sub-events follow what this seed already describes. A day-of timeline
    // (inside ~6 months) names cocktail, reception, and a send-off. Earlier
    // weddings have a ceremony and a venue, and blank times where the run of
    // show does not exist yet. Welcome, rehearsal, and brunch are not seeded.
    const dayOf = daysOut < 200;
    const atOffset = (offset: number) => minutesToHHMM(ceremonyMin + offset);
    const venueName = venue?.name ?? "";
    const subEventRows: SubEvent[] = [
      {
        id: id("sub"),
        weddingId: w.id,
        kind: "ceremony",
        date: w.date,
        time: w.ceremonyTime,
        location: w.ceremonyType === "catholic" ? "Parish" : venueName || "Ceremony site",
      },
      {
        id: id("sub"),
        weddingId: w.id,
        kind: "cocktail",
        date: w.date,
        time: dayOf ? atOffset(45) : null,
        location: dayOf ? "Terrace" : venueName,
      },
      {
        id: id("sub"),
        weddingId: w.id,
        kind: "reception",
        date: w.date,
        time: dayOf ? atOffset(105) : null,
        location: dayOf ? "Ballroom" : venueName,
      },
    ];
    if (dayOf) {
      subEventRows.push({
        id: id("sub"),
        weddingId: w.id,
        kind: "after_party",
        date: w.date,
        time: atOffset(330),
        location: "Front drive",
      });
    }
    // The two demo weddings used to try household RSVP also carry the rest of the weekend.
    const rsvpDemo = w.title === "Camila & Andrés" || w.title === "Ana & Luis";
    if (rsvpDemo) {
      subEventRows.unshift(
        {
          id: id("sub"),
          weddingId: w.id,
          kind: "welcome",
          date: iso(addDays(wDate, -2)),
          time: "19:00",
          location: venueName || "Welcome drinks",
        },
        {
          id: id("sub"),
          weddingId: w.id,
          kind: "rehearsal",
          date: iso(addDays(wDate, -1)),
          time: "17:00",
          location: w.ceremonyType === "catholic" ? "Parish" : venueName || "Ceremony site",
        },
      );
      subEventRows.push({
        id: id("sub"),
        weddingId: w.id,
        kind: "brunch",
        date: iso(addDays(wDate, 1)),
        time: "11:00",
        location: venueName || "Brunch",
      });
    }
    t.subEvents.push(...subEventRows);
    const kindId = new Map<SubEventKind, string>(subEventRows.map((e) => [e.kind, e.id]));
    const linked = (kind: SubEventKind | null) => (kind ? (kindId.get(kind) ?? null) : null);

    /* bookings + budget + payments */
    const bookingByCat = new Map<VendorCategory, Booking>();
    for (const [cat, name] of Object.entries(spec.vendors) as [VendorCategory, string][]) {
      const v = byName.get(name);
      if (!v) continue;
      const lead = BOOK_LEAD[cat] ?? 200;
      let stage: BookingStage =
        daysOut < lead - 25 ? "booked" : daysOut < lead + 30 ? "quoted" : "researching";
      if (spec.stageOverrides?.[cat]) stage = spec.stageOverrides[cat]!;
      const b: Booking = {
        id: id("bkg"),
        weddingId: w.id,
        vendorId: v.id,
        stage,
        amount: null,
        arrivalTime: null,
        subEventId: linked(subEventKindForVendor(cat)),
        notes: "",
        ...blankApproval(),
      };
      t.bookings.push(b);
      bookingByCat.set(cat, b);
    }

    for (const group of BUDGET_SPLIT) {
      for (const [desc, share] of group.lines) {
        // DIY couples rarely hire a full planner — their line is a day-of coordinator.
        const planningLine = desc === "Planner / coordinator";
        // 0.93: couples keep a 5–10% unassigned buffer, so lines sum to ~93% of the target.
        let estimate = round50(spec.wedding.budgetTarget * 0.93 * share * (planningLine && plan === "diy" ? 0.4 : 1));
        // A Pro client's planning fee is known from day one — it IS the estimate.
        const agreed = spec.client && (spec.client.status === "booked" || spec.client.status === "completed");
        const fee = spec.client ? plannerFee(spec.client, spec.wedding.budgetTarget) : null;
        if (planningLine && plan === "pro" && fee != null) estimate = fee;
        // The category share is the couple's all-in number. Venue and catering contracts
        // are stored as the base, with service charge and tax beside them, so the total
        // stays the share. The charge is not a tip.
        const charge = contractCharge(desc, spec.wedding.city);
        const plannedAllIn = estimate;
        if (charge) estimate = splitContract(plannedAllIn, charge.serviceChargePct, charge.taxPct).base;
        const vCat = LINE_VENDOR[desc];
        const booking = vCat ? bookingByCat.get(vCat) : undefined;
        let actual: number | null = null;
        if (booking && (booking.stage === "booked" || booking.stage === "quoted")) {
          const quotedAllIn = round50(plannedAllIn * (0.84 + rand() * 0.26));
          if (charge) {
            const split = splitContract(quotedAllIn, charge.serviceChargePct, charge.taxPct);
            booking.amount = split.total;
            if (booking.stage === "booked") actual = split.base;
          } else {
            booking.amount = quotedAllIn;
            if (booking.stage === "booked") actual = quotedAllIn;
          }
        }
        if (!booking && daysOut < 0) {
          const spent = round50(plannedAllIn * (0.9 + rand() * 0.2));
          actual = charge ? splitContract(spent, charge.serviceChargePct, charge.taxPct).base : spent;
        }
        if (desc === "Wedding attire" && daysOut < 190) actual = round50(estimate * (0.95 + rand() * 0.25));
        if (desc === "Wedding bands" && daysOut < 70) actual = round50(estimate * (0.9 + rand() * 0.3));
        if (planningLine && plan === "pro" && fee != null && agreed) actual = fee;
        t.budgetLines.push({
          id: id("bud"),
          weddingId: w.id,
          category: group.category,
          description: plan === "diy" && planningLine ? "Day-of coordinator" : desc,
          estimate,
          actual,
          bookingId: booking?.id ?? null,
          subEventId: linked(subEventKindForBudgetLine({ category: group.category, description: desc })),
          paidBy: desc === "Catering & bar" && spec.wedding.ceremonyType === "catholic" ? "family" : "couple",
          serviceChargePct: charge?.serviceChargePct ?? null,
          taxPct: charge?.taxPct ?? null,
          ...blankApproval(),
        });
      }
    }

    // Arrival times feed the call sheet.
    const arrivals: Partial<Record<VendorCategory, number>> = {
      beauty: -300, photography: -210, videography: -210, florals: -240, rentals: -420,
      lighting: -360, catering: -240, music: -120, officiant: -45, cake: -150, transportation: -60, venue: -480,
    };
    for (const [cat, b] of bookingByCat) {
      if (b.stage !== "booked") continue;
      const off = arrivals[cat];
      if (off !== undefined) b.arrivalTime = minutesToHHMM(ceremonyMin + off);
      const lead = BOOK_LEAD[cat] ?? 200;
      const bookedOn = day(Math.max(lead - 30, 20));
      const amount = b.amount ?? 0;
      const schedule = (PAYMENT_PLAN[cat] ?? DEFAULT_PLAN).map(
        ([label, share, when]) => [label, share, when === "signing" ? bookedOn : day(when)] as const,
      );
      let scheduled = 0;
      for (const [i, [label, pct, due]] of schedule.entries()) {
        // The last installment takes the exact remainder, so rounding never over/underpays.
        const share = i === schedule.length - 1 ? amount - scheduled : round50(amount * pct);
        scheduled += share;
        // One deliberately overdue payment per near-term wedding, so the Financials
        // "overdue" state has something real to show.
        const overdue = label === "Second payment" && cat === "florals" && daysOut < 50 && daysOut > 0;
        t.payments.push({
          id: id("pay"),
          weddingId: w.id,
          direction: "outgoing",
          bookingId: b.id,
          label,
          amount: share,
          dueDate: iso(due),
          paidDate: isPast(due) && !overdue ? iso(due) : null,
          method: isPast(due) && !overdue ? (rand() > 0.5 ? "ACH" : "Check") : null,
        });
      }
    }

    // Tip envelopes for booked contracts. Past weddings were handed over; upcoming ones are planned.
    for (const b of bookingByCat.values()) {
      if (b.stage !== "booked" || b.amount == null) continue;
      const vendor = vendors.find((v) => v.id === b.vendorId);
      if (!vendor) continue;
      const tip = suggestedTip(b.amount, vendor.category);
      if (tip == null) continue;
      const handed = daysOut < 0;
      const lineId = id("bud");
      t.budgetLines.push({
        id: lineId,
        weddingId: w.id,
        category: "Gratuities",
        description: `Tip · ${vendor.name}`,
        estimate: tip,
        actual: handed ? tip : null,
        bookingId: null,
        subEventId: null,
        paidBy: "couple",
        serviceChargePct: null,
        taxPct: null,
        ...blankApproval(),
      });
      const envelope: Gratuity = {
        id: id("tip"),
        weddingId: w.id,
        bookingId: b.id,
        budgetLineId: lineId,
        // Catering gratuity is usually on the bill, not a cash envelope.
        cash: vendor.category !== "catering",
        handedBy: plan === "diy" ? "couple" : "planner",
      };
      t.gratuities.push(envelope);
    }

    if (plan === "pro" && spec.client) {
      const fee = plannerFee(spec.client, spec.wedding.budgetTarget);
      if (fee != null) {
        const [retainer, midpoint, finalPart] = splitAmount(fee, [0.4, 0.3, 0.3]);
        const sched: [string, number, Date][] = [
          ["Retainer", retainer ?? 0, created],
          ["Midpoint installment", midpoint ?? 0, day(180)],
          ["Final installment", finalPart ?? 0, day(30)],
        ];
        for (const [label, amount, due] of sched) {
          const lateClient = label === "Final installment" && daysOut > 0 && daysOut < 30;
          t.payments.push({
            id: id("pay"),
            weddingId: w.id,
            direction: "incoming",
            bookingId: null,
            label,
            amount,
            dueDate: iso(due),
            paidDate: isPast(due) && !lateClient ? iso(due) : null,
            method: isPast(due) && !lateClient ? "Card" : null,
          });
        }
      }
    }

    /* checklist */
    for (const c of CHECKLIST) {
      const due = day(c.daysBefore);
      if (daysOut > 0 && due.getTime() < created.getTime() - 86400000 * 60) continue;
      t.tasks.push({
        id: id("tsk"),
        weddingId: w.id,
        title: c.title,
        dueDate: iso(due),
        // Recently-due tasks are sometimes still open; anything a month stale has been closed.
        done: daysOut < 0 || (isPast(due) && (due.getTime() < today.getTime() - 30 * 86400000 || rand() > 0.35)),
        owner: plan === "diy" && c.owner === "planner" ? "couple" : c.owner,
        phase: c.phase,
        coupleNote: "",
      });
    }

    /* day-of timeline — built once the wedding is inside ~6 months */
    if (daysOut < 200) {
      for (const it of TIMELINE) {
        if (plan === "diy" && it.owner === "Planner") continue;
        t.timeline.push({
          id: id("tml"),
          weddingId: w.id,
          time: minutesToHHMM(ceremonyMin + it.offset),
          durationMin: it.dur,
          title: it.title,
          segment: it.segment,
          subEventId: linked(subEventKindForSegment(it.segment)),
          location: it.location,
          owner: it.owner,
          notes: "",
          dayStatus: "upcoming",
          delayMin: 0,
        });
      }
    }

    /* guests */
    const firsts = spec.englishGuests ? FIRST_EN : FIRST_ES;
    const lasts = spec.englishGuests ? LAST_EN : LAST_ES;
    const invited = daysOut < 60;
    let made = 0;
    let roleIdx = 0;
    const tableSize = 10;
    while (made < spec.wedding.guestEstimate) {
      const last = lasts[Math.floor(rand() * lasts.length)];
      const size = Math.min(spec.wedding.guestEstimate - made, 1 + Math.floor(rand() * 4));
      const side: Guest["side"] = rand() < 0.48 ? "partner1" : rand() < 0.92 ? "partner2" : "both";
      const list: Guest["list"] = made > spec.wedding.guestEstimate * 0.88 ? "B" : "A";
      const responded = invited && rand() < (daysOut < 14 ? 0.95 : 0.72);
      const attending = responded && rand() < 0.86;
      for (let i = 0; i < size; i++) {
        const isChild = size >= 3 && i >= 2;
        const isPlusOne = size === 2 && i === 1 && rand() < 0.4;
        const meal: MealChoice | null = attending
          ? isChild
            ? "kids"
            : (["beef", "fish", "chicken", "vegetarian"] as const)[Math.floor(rand() * 4)]
          : null;
        const g: Guest = {
          id: id("gst"),
          weddingId: w.id,
          household: size > 1 ? `The ${last} family` : `${firsts[0]} ${last}`,
          firstName: firsts[Math.floor(rand() * firsts.length)],
          lastName: last,
          side,
          list,
          rsvp: !responded ? "pending" : attending ? "attending" : "declined",
          meal,
          dietary: attending && rand() < 0.08 ? (["Gluten-free", "Nut allergy", "Shellfish allergy", "Vegan"] as const)[Math.floor(rand() * 4)] : "",
          isPlusOne,
          isChild,
          role: roleIdx < ROLES.length && !isChild && list === "A" && rand() < 0.15 ? ROLES[roleIdx++] : "",
          table: attending && daysOut < 21 ? 1 + Math.floor(made / tableSize) : null,
          email: i === 0 ? `${last.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}${made}@mail.example` : "",
          ...blankGuestRsvp(),
        };
        if (size > 1) g.household = `The ${last} family`;
        else g.household = `${g.firstName} ${g.lastName}`;
        t.guests.push(g);
        made++;
      }
    }

    attachHouseholds(t, w.id);
    if (rsvpDemo) seedDemoHouseholds(t, w, subEventRows);

    /* room block */
    if (spec.roomBlock) {
      const { cutoffDaysBefore, ...rb } = spec.roomBlock;
      t.roomBlocks.push({ ...rb, id: id("rbk"), weddingId: w.id, cutoffDate: iso(day(cutoffDaysBefore)) });
    }

    /* documents */
    for (const [cat, b] of bookingByCat) {
      const v = vendors.find((x) => x.id === b.vendorId)!;
      if (b.stage === "booked" || b.stage === "quoted") {
        t.documents.push({
          id: id("doc"),
          weddingId: w.id,
          vendorId: v.id,
          clientId: null,
          kind: b.stage === "booked" ? "contract" : "proposal",
          title: `${v.name} — ${b.stage === "booked" ? "service agreement" : "quote"}`,
          status: b.stage === "booked" ? "signed" : "sent",
          amount: b.amount,
          // Signed when booked — never a date that hasn't happened yet.
          updatedAt: iso(new Date(Math.min(day(Math.max((BOOK_LEAD[cat] ?? 200) - 30, 20)).getTime(), today.getTime()))),
          url: "https://drive.example.com/contract",
          notes: "",
          ...blankApproval(),
        });
      }
    }
    if (spec.client && plan === "pro") {
      t.documents.push({
        id: id("doc"),
        weddingId: w.id,
        vendorId: null,
        clientId,
        // Only a booked couple has signed; a proposal-stage couple has a proposal out.
        kind: spec.client.status === "proposal" ? "proposal" : "contract",
        title: `${spec.client.status === "proposal" ? "Planning proposal" : "Planning agreement"} — ${w.title}`,
        status: spec.client.status === "proposal" ? "sent" : "signed",
        amount: plannerFee(spec.client, w.budgetTarget),
        updatedAt: iso(created),
        url: "https://drive.example.com/planning-agreement",
        notes: `${spec.client.serviceLevel === "full" ? "Full planning" : spec.client.serviceLevel === "partial" ? "Partial planning" : "Day-of coordination"} package.`,
        ...blankApproval(),
      });
    }
    if (daysOut > 0 && daysOut < 70) {
      t.documents.push({
        id: id("doc"),
        weddingId: w.id,
        vendorId: null,
        clientId,
        kind: "license",
        title: "Marriage license packet",
        status: daysOut < 20 ? "filed" : "draft",
        amount: null,
        updatedAt: iso(addDays(today, -3)),
        url: "",
        notes: "IDs, birth certificates, medical certificate (PR), officiant details.",
        ...blankApproval(),
      });
    }
    if (venue && daysOut > 0 && daysOut < 120) {
      t.documents.push({
        id: id("doc"),
        weddingId: w.id,
        vendorId: venue.id,
        clientId: null,
        kind: "insurance",
        title: "Event liability insurance (COI)",
        status: daysOut < 45 ? "filed" : "draft",
        amount: 285,
        updatedAt: iso(addDays(today, -10)),
        url: "",
        notes: `Venue requires the certificate naming ${venue.name} as additional insured.`,
        ...blankApproval(),
      });
      t.documents.push({
        id: id("doc"),
        weddingId: w.id,
        vendorId: venue.id,
        clientId: null,
        kind: "floor_plan",
        title: "Reception floor plan v2",
        status: "sent",
        amount: null,
        updatedAt: iso(addDays(today, -6)),
        url: "",
        notes: "",
        ...blankApproval(),
      });
    }

    /* appointments around today */
    if (daysOut > 0 && daysOut < 130) {
      const items: [string, Appointment["kind"], number, string, string][] = [];
      if (daysOut > 25) items.push([`Menu tasting — ${w.title}`, "tasting", 4, "18:00", venue?.name ?? "Caterer kitchen"]);
      if (daysOut > 10) items.push([`Final dress fitting — ${w.title}`, "fitting", Math.min(9, daysOut - 5), "11:00", "Atelier"]);
      items.push([`Venue walkthrough — ${w.title}`, "venue_visit", Math.min(12, Math.max(1, daysOut - 7)), "10:00", venue?.name ?? "Venue"]);
      if (daysOut < 14) items.push([`Rehearsal — ${w.title}`, "rehearsal", daysOut - 1, "17:30", w.ceremonyType === "catholic" ? "Church" : venue?.name ?? "Venue"]);
      for (const [title, kind, inDays, time, location] of items) {
        if (inDays < 0) continue;
        const d = addDays(today, inDays);
        const start = at(d, time);
        t.appointments.push({
          id: id("apt"),
          weddingId: w.id,
          title,
          kind,
          start,
          end: new Date(new Date(start).getTime() + (kind === "rehearsal" ? 90 : 60) * 60000).toISOString(),
          location,
        });
      }
    }
  }

  return { workspace: null as never, tables: t };
}

/** Group this wedding's generated guests into household rows and copy the headline RSVP. */
function attachHouseholds(t: Dataset["tables"], weddingId: string) {
  const events = t.subEvents.filter((event) => event.weddingId === weddingId);
  const eventIds = events.map((event) => event.id);
  const used = new Set(t.households.filter((household) => household.weddingId === weddingId).map((household) => household.inviteCode));
  const groups = new Map<string, Guest[]>();
  for (const guest of t.guests.filter((row) => row.weddingId === weddingId && !row.householdId)) {
    const list = groups.get(guest.household) ?? [];
    list.push(guest);
    groups.set(guest.household, list);
  }
  for (const [name, members] of groups) {
    const household = blankHousehold({
      id: id("hh"),
      weddingId,
      name,
      inviteCode: inviteCodeFrom(name, used),
      invitedSubEventIds: eventIds,
      plusOneLimit: members.filter((guest) => guest.isPlusOne).length,
      plusOneNamed: true,
      childrenPolicy: members.some((guest) => guest.isChild) ? "allowed" : "adults_only",
    });
    t.households.push(household);
    for (const guest of members) {
      guest.householdId = household.id;
      guest.attendance = attendanceForInvite(eventIds, guest.rsvp);
      if (guest.dietary) guest.dietaryPresets = [];
    }
  }
}

/**
 * Named households so every RSVP rule can be tried in one click:
 * a couple invited everywhere, a solo guest with an unnamed plus-one, a solo
 * guest with none, a family with children, and a household with dietary needs.
 */
function seedDemoHouseholds(t: Dataset["tables"], wedding: Wedding, events: SubEvent[]) {
  const allIds = events.map((event) => event.id);
  const familyIds = events.filter((event) => event.kind === "ceremony" || event.kind === "reception" || event.kind === "brunch").map((event) => event.id);
  const side: Guest["side"] = "both";

  const add = (
    spec: {
      name: string;
      code: string;
      hint: string;
      invited: string[];
      plusOneLimit: number;
      plusOneNamed: boolean;
      childrenPolicy: Household["childrenPolicy"];
      childrenLimit: number | null;
      members: Array<Partial<Guest> & Pick<Guest, "firstName" | "lastName">>;
    },
  ) => {
    const used = new Set(t.households.filter((row) => row.weddingId === wedding.id).map((row) => row.inviteCode));
    const inviteCode = used.has(spec.code) ? inviteCodeFrom(spec.code, used) : spec.code;
    const household = blankHousehold({
      id: id("hh"),
      weddingId: wedding.id,
      name: spec.name,
      inviteCode,
      invitedSubEventIds: spec.invited,
      plusOneLimit: spec.plusOneLimit,
      plusOneNamed: spec.plusOneNamed,
      childrenPolicy: spec.childrenPolicy,
      childrenLimit: spec.childrenLimit,
      demoHint: spec.hint,
    });
    if (spec.members.some((member) => (member.rsvp ?? "pending") !== "pending")) {
      household.lastSubmittedAt = `${wedding.date ?? "2026-01-01"}T12:00:00.000Z`;
    }
    t.households.push(household);
    for (const member of spec.members) {
      const rsvp = member.rsvp ?? "pending";
      t.guests.push({
        id: id("gst"),
        weddingId: wedding.id,
        household: spec.name,
        householdId: household.id,
        firstName: member.firstName,
        lastName: member.lastName,
        side,
        list: "A",
        rsvp,
        meal: member.meal ?? null,
        dietary: member.dietary ?? "",
        isPlusOne: member.isPlusOne ?? false,
        isChild: member.isChild ?? false,
        role: member.role ?? "",
        table: null,
        email: member.email ?? "",
        attendance: attendanceForInvite(spec.invited, rsvp),
        dietaryPresets: member.dietaryPresets ?? [],
        accessibility: member.accessibility ?? "",
        age: member.age ?? null,
      });
    }
  };

  add({
    name: "The Rivera couple",
    code: "RIVERA",
    hint: "Couple invited to every part of the weekend",
    invited: allIds,
    plusOneLimit: 0,
    plusOneNamed: true,
    childrenPolicy: "adults_only",
    childrenLimit: null,
    members: [
      { firstName: "Elena", lastName: "Rivera", email: "elena.rivera@mail.example", rsvp: "attending", meal: "fish" },
      { firstName: "Mateo", lastName: "Rivera", email: "mateo.rivera@mail.example", rsvp: "attending", meal: "beef" },
    ],
  });
  add({
    name: "Luis Soto",
    code: "SOTO",
    hint: "Solo guest — unnamed plus-one allowed",
    invited: allIds,
    plusOneLimit: 1,
    plusOneNamed: false,
    childrenPolicy: "adults_only",
    childrenLimit: null,
    members: [{ firstName: "Luis", lastName: "Soto", email: "luis.soto@mail.example" }],
  });
  add({
    name: "Emma Chen",
    code: "CHEN",
    hint: "Solo guest — no plus-one",
    invited: allIds,
    plusOneLimit: 0,
    plusOneNamed: true,
    childrenPolicy: "adults_only",
    childrenLimit: null,
    members: [{ firstName: "Emma", lastName: "Chen", email: "emma.chen@mail.example" }],
  });
  add({
    name: "The Morales family",
    code: "MORALES",
    hint: "Family with children — ceremony, reception, and brunch",
    invited: familyIds,
    plusOneLimit: 0,
    plusOneNamed: true,
    childrenPolicy: "allowed",
    childrenLimit: 3,
    members: [
      { firstName: "Carmen", lastName: "Morales", email: "carmen.morales@mail.example" },
      { firstName: "Diego", lastName: "Morales" },
      { firstName: "Lucía", lastName: "Morales", isChild: true, age: 8 },
      { firstName: "Pablo", lastName: "Morales", isChild: true, age: 5 },
    ],
  });
  add({
    name: "The Vega household",
    code: "VEGA",
    hint: "Dietary and accessibility needs",
    invited: allIds,
    plusOneLimit: 0,
    plusOneNamed: true,
    childrenPolicy: "adults_only",
    childrenLimit: null,
    members: [
      {
        firstName: "Rosa",
        lastName: "Vega",
        email: "rosa.vega@mail.example",
        rsvp: "attending",
        meal: "vegetarian",
        dietaryPresets: ["nut_allergy", "gluten_free"],
        dietary: formatDietary(["nut_allergy", "gluten_free"], "carries an epinephrine pen"),
        accessibility: "Wheelchair — needs a ramp and an aisle seat",
      },
      {
        firstName: "Héctor",
        lastName: "Vega",
        rsvp: "attending",
        meal: "chicken",
        dietaryPresets: ["shellfish"],
        dietary: formatDietary(["shellfish"], ""),
      },
    ],
  });
}

/* ---------- emails ------------------------------------------------------------------- */

function addEmails(d: Dataset, today: Date, plan: Plan) {
  const ws = d.workspace;
  const vendorById = new Map(d.tables.vendors.map((v) => [v.id, v]));
  const ago = (hours: number) => new Date(today.getTime() - hours * 3600000).toISOString();
  let n = 0;
  const push = (e: Omit<Email, "id">) => d.tables.emails.push({ ...e, id: `eml_${(++n).toString(36)}` });

  const upcoming = d.tables.weddings
    .filter((w) => w.date && w.date >= iso(today))
    .sort((a, b) => (a.date! < b.date! ? -1 : 1));

  for (const [wi, w] of upcoming.entries()) {
    const client = d.tables.clients.find((c) => c.id === w.clientId);
    const bookings = d.tables.bookings.filter((b) => b.weddingId === w.id);
    const pick = (cat: VendorCategory) => {
      const b = bookings.find((x) => vendorById.get(x.vendorId)?.category === cat);
      return b ? vendorById.get(b.vendorId) : undefined;
    };
    const thread = (k: string) => `thr_${w.id}_${k}`;

    const cater = pick("catering");
    if (cater) {
      push({
        threadId: thread("cat"), weddingId: w.id, vendorId: cater.id, clientId: null, direction: "in",
        fromName: cater.contactName, fromEmail: cater.email, to: ws.ownerEmail,
        subject: `Final headcount for ${w.title}`,
        body: `Hi ${ws.ownerName.split(" ")[0]},\n\nWe need the final guest count and meal selections 10 days before the event. Could you also confirm whether the kids' meals should be served with the first course?\n\nThanks,\n${cater.contactName}`,
        sentAt: ago(6 + wi * 5), read: wi > 0,
      });
    }
    const photo = pick("photography");
    if (photo) {
      push({
        threadId: thread("pho"), weddingId: w.id, vendorId: photo.id, clientId: null, direction: "out",
        fromName: ws.ownerName, fromEmail: ws.ownerEmail, to: photo.email,
        subject: `Shot list and family formals — ${w.title}`,
        body: `Hi ${photo.contactName.split(" ")[0]},\n\nAttached is the shot list. Family formals start right after the recessional. Abuela needs to be seated for hers. Please make sure the padrinos de arras are in the group shot.\n\n${ws.ownerName}`,
        sentAt: ago(30 + wi * 11), read: true,
      });
      push({
        threadId: thread("pho"), weddingId: w.id, vendorId: photo.id, clientId: null, direction: "in",
        fromName: photo.contactName, fromEmail: photo.email, to: ws.ownerEmail,
        subject: `Re: Shot list and family formals — ${w.title}`,
        body: `Got it! We'll have a second shooter on the family formals so we stay on time. Can you confirm golden hour portraits are at the end of cocktail hour?`,
        sentAt: ago(20 + wi * 9), read: wi > 1,
      });
    }
    const flor = pick("florals");
    if (flor) {
      push({
        threadId: thread("flo"), weddingId: w.id, vendorId: flor.id, clientId: null, direction: "in",
        fromName: flor.contactName, fromEmail: flor.email, to: ws.ownerEmail,
        subject: `Invoice reminder: second payment for ${w.title}`,
        body: `Hola! Just a reminder that the second payment for the floral package is due. We can't place the flower order with our grower until it's received. Gracias!`,
        sentAt: ago(50 + wi * 13), read: false,
      });
    }
    if (client && plan === "pro") {
      push({
        threadId: thread("cli"), weddingId: w.id, vendorId: null, clientId: client.id, direction: "in",
        fromName: client.partner1, fromEmail: client.email, to: ws.ownerEmail,
        subject: wi === 0 ? "Rain plan??" : "Quick question about the timeline",
        body: wi === 0
          ? `Hi! We saw the forecast shows afternoon showers. Should we move the ceremony under the terrace? What do we need to decide and by when?`
          : `Hi! Could we move the first dance before dinner so my grandparents don't miss it? Also, my mom wants to add 4 more guests. Is that ok with the venue capacity?`,
        sentAt: ago(3 + wi * 7), read: false,
      });
    }
  }

  if (plan === "pro") {
    const inquiry = d.tables.clients.find((c) => c.status === "inquiry");
    if (inquiry) {
      push({
        threadId: "thr_inquiry", weddingId: d.tables.weddings.find((w) => w.clientId === inquiry.id)?.id ?? null,
        vendorId: null, clientId: inquiry.id, direction: "in",
        fromName: inquiry.partner1, fromEmail: inquiry.email, to: ws.ownerEmail,
        subject: "Consulta: boda en Puerto Rico 2027",
        body: `¡Hola! Estamos comprometidos y buscamos una planificadora para una boda de unos 150 invitados en la playa, posiblemente en Rincón o Dorado. ¿Tienen disponibilidad para la primavera de 2027? ¿Cuáles son sus paquetes?`,
        sentAt: ago(2), read: false,
      });
    }
  }
}

/* ---------- datasets ----------------------------------------------------------------- */

function proSpecs(): WeddingSpec[] {
  const flat = (feeFlat: number): FeeTerms => ({ feeModel: "flat", feeFlat, feePercent: null, feeHours: null, feeRate: null });
  // Hourly rate below is a demo figure. The research names hourly billing and does not publish a rate.
  const hourly = (feeHours: number, feeRate: number): FeeTerms => ({
    feeModel: "hourly", feeFlat: null, feePercent: null, feeHours, feeRate,
  });
  const percent = (feePercent: number): FeeTerms => ({
    feeModel: "percent", feeFlat: null, feePercent, feeHours: null, feeRate: null,
  });
  const hybrid = (feeFlat: number, feePercent: number): FeeTerms => ({
    feeModel: "hybrid", feeFlat, feePercent, feeHours: null, feeRate: null,
  });
  const client = (
    partner1: string, partner2: string, status: ClientStatus, serviceLevel: ServiceLevel,
    fee: FeeTerms, source: string, language: "en" | "es", notes = "",
  ): Omit<Client, "id" | "createdAt"> => ({
    partner1, partner2, status, serviceLevel, ...fee, source, language, notes,
    email: `${partner1.split(" ")[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}.${partner2.split(" ")[0].toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")}@mail.example`,
    phone: language === "es" ? "(787) 555-0142" : "(305) 555-0187",
  });
  const wed = (
    title: string, ceremonyType: CeremonyType, city: string, guestEstimate: number, budgetTarget: number,
    style: string, extra: Partial<Wedding> = {},
  ): Omit<Wedding, "id" | "createdAt"> => ({
    title, ceremonyType, city, guestEstimate, budgetTarget, style,
    clientId: null, date: null, ceremonyTime: "17:00", venueId: null, ceremonyVenueId: null,
    destination: false, importantNotes: "", rainPlan: "", mealOptions: [...DEFAULT_MEAL_OPTIONS], ...extra,
  });

  const PR_FULL: Partial<Record<VendorCategory, string>> = {
    venue: "Hacienda Las Palmas", catering: "Sabor Isleño Catering", photography: "Luz de Tarde Photography",
    videography: "Reel Isla Films", florals: "Flor y Canto Florals", music: "DJ Marea",
    officiant: "Padre Miguel Santana", beauty: "Glam Isla Beauty", cake: "La Dulcería Cakes",
    rentals: "Isla Event Rentals", stationery: "Papel Fino Stationery", transportation: "Caribe Shuttle & Limo",
  };

  return [
    {
      daysOut: 2,
      client: client("Camila Reyes", "Andrés Torres", "booked", "partial", hybrid(2500, 5), "Instagram", "en",
        "Destination couple from Chicago. 60% of guests flying in. Prefer text over email."),
      wedding: wed("Camila & Andrés", "symbolic", "Dorado, PR", 110, 95000, "Modern tropical, white and green", {
        destination: true, ceremonyTime: "17:30",
        importantNotes: "Groom's father uses a wheelchair — ramp at the terrace, aisle seat row 1. Signed vendor COIs due to venue Friday.",
        rainPlan: "Move ceremony to the covered terrace; decision by 12:00 the day of.",
      }),
      vendors: { ...PR_FULL, music: "Orquesta Tropicana", officiant: undefined },
      roomBlock: { hotel: "Dorado Bay Resort", rate: 289, roomsHeld: 40, roomsBooked: 37, bookingLink: "https://hotel.example/camila-andres", cutoffDaysBefore: 30 },
    },
    {
      daysOut: 38,
      client: client("Sofía Martínez", "Diego Ortiz", "booked", "full", percent(14), "Referral — Hacienda Las Palmas", "es",
        "Mother of the bride (Carmen) is the main decision-maker on décor. Copy her on design emails."),
      wedding: wed("Sofía & Diego", "catholic", "San Juan, PR", 160, 68000, "Colonial romance, ivory and terracotta", {
        ceremonyTime: "16:00",
        importantNotes: "Catholic ceremony at the parish, reception at Casa Coralina. Pre-Cana certificate still missing. Arras and lazo in the ceremony.",
        rainPlan: "Courtyard tent is already contracted. No change needed.",
      }),
      vendors: { ...PR_FULL, venue: "Casa Coralina Old San Juan" },
      stageOverrides: { transportation: "quoted" },
    },
    {
      daysOut: 118,
      client: client("Emily Carter", "James Whitfield", "booked", "full", flat(14000), "The Knot", "en",
        "Interfaith (Jewish + Episcopal). Ketubah signing before the ceremony."),
      wedding: wed("Emily & James", "interfaith", "Miami, FL", 140, 120000, "Black tie on the bay", {
        ceremonyTime: "18:00",
        importantNotes: "Chuppah build needs a 3-hour setup window. Hora during the reception. Venue noise curfew is 11pm.",
        rainPlan: "Ballroom flip. The venue needs 90 minutes, so the call must be made by 2pm.",
      }),
      vendors: {
        venue: "The Bayfront Estate", catering: "Coastal Table Co.", photography: "Hartwell Studio",
        florals: "Petal & Palm", music: "DJ Marea", officiant: "Rev. Linda Moore", beauty: "Glam Isla Beauty",
        rentals: "Isla Event Rentals", stationery: "Papel Fino Stationery",
      },
      englishGuests: true,
    },
    {
      daysOut: 205,
      client: client("Valeria Santos", "Marco Russo", "booked", "day_of", flat(3200), "Google", "en",
        "Day-of coordination only. The couple booked their own vendors. Our job starts 6 weeks out."),
      wedding: wed("Valeria & Marco", "symbolic", "Rincón, PR", 80, 42000, "Barefoot sunset", {
        destination: true, ceremonyTime: "17:45",
        importantNotes: "Sunset is around 18:55. Ceremony timing is built around it.",
        rainPlan: "Tent on hold with Isla Event Rentals. Confirm 30 days out.",
      }),
      vendors: { venue: "Villa Marbella Rincón", photography: "Luz de Tarde Photography", music: "DJ Marea", florals: "Flor y Canto Florals", catering: "Sabor Isleño Catering" },
      roomBlock: { hotel: "Villa Marbella casitas", rate: 245, roomsHeld: 18, roomsBooked: 9, bookingLink: "https://hotel.example/valeria-marco", cutoffDaysBefore: 45 },
    },
    {
      daysOut: 300,
      client: client("Isabel Nieves", "Gabriel Colón", "booked", "full", hybrid(4000, 6), "Bridal expo — San Juan", "es"),
      wedding: wed("Isabel & Gabriel", "catholic", "Ponce, PR", 220, 75000, "Hacienda classic, live salsa", {
        ceremonyTime: "15:30",
        importantNotes: "220 guests. The orchestra needs a stage and dedicated power.",
      }),
      vendors: { ...PR_FULL, venue: "Hacienda Monte Alto", music: "Orquesta Tropicana" },
    },
    {
      daysOut: 400,
      client: client("Lauren Kim", "Daniel Park", "proposal", "partial", hourly(16, 250), "Website form", "en",
        "Proposal sent. Follow up next week. They're also talking to two other planners."),
      wedding: wed("Lauren & Daniel", "civil", "St. Augustine, FL", 120, 60000, "Garden party", {
        ceremonyTime: "16:30",
      }),
      vendors: { venue: "Magnolia House St. Augustine" },
      englishGuests: true,
    },
    {
      daysOut: Infinity,
      client: client("Natalia Ruiz", "Javier Medina", "inquiry", "full", percent(12), "Instagram DM", "es",
        "Beach wedding, about 150 guests, spring 2027. Prefers Spanish."),
      wedding: wed("Natalia & Javier", "catholic", "Rincón or Dorado, PR", 150, 70000, "Beach"),
      vendors: {},
    },
    {
      daysOut: -24,
      client: client("Olivia Brooks", "Ethan Hayes", "completed", "full", flat(11000), "Referral", "en",
        "Sent the thank-you gift. Ask for a review and their photos for the portfolio."),
      wedding: wed("Olivia & Ethan", "christian", "Miami, FL", 130, 88000, "Coastal chic", { ceremonyTime: "17:00" }),
      vendors: {
        venue: "The Bayfront Estate", catering: "Coastal Table Co.", photography: "Hartwell Studio",
        florals: "Petal & Palm", music: "DJ Marea", officiant: "Rev. Linda Moore",
      },
      englishGuests: true,
    },
  ];
}

function diySpecs(): WeddingSpec[] {
  return [
    {
      daysOut: 236,
      wedding: {
        title: "Ana & Luis",
        clientId: null,
        date: null,
        ceremonyTime: "16:00",
        venueId: null,
        ceremonyVenueId: null,
        city: "Ponce, PR",
        guestEstimate: 130,
        budgetTarget: 38000,
        ceremonyType: "catholic",
        destination: false,
        style: "Hacienda rustic, coffee and gold",
        importantNotes: "Church at 4pm, then the hacienda. Abuela Gloria needs a seat close to the front with shade.",
        rainPlan: "The coffee barn at the hacienda holds everyone.",
        mealOptions: [...DEFAULT_MEAL_OPTIONS],
      },
      vendors: {
        venue: "Hacienda Monte Alto", catering: "Sabor Isleño Catering", photography: "Luz de Tarde Photography",
        videography: "Reel Isla Films", florals: "Flor y Canto Florals", music: "DJ Marea",
        officiant: "Parroquia San Antonio (Ponce)", beauty: "Glam Isla Beauty", cake: "La Dulcería Cakes",
        stationery: "Papel Fino Stationery",
      },
      stageOverrides: { venue: "booked", photography: "booked", catering: "booked", officiant: "booked", videography: "quoted", florals: "contacted", music: "quoted" },
    },
  ];
}

export function seedDataset(plan: Plan, today: Date): Dataset {
  const rand = prng(20261007);
  const d =
    plan === "pro"
      ? build("pro", proSpecs(), PRO_VENDORS, today, rand)
      : build("diy", diySpecs(), DIY_VENDORS, today, rand);
  d.workspace =
    plan === "pro"
      ? { plan, name: "Brisa Wedding Co.", ownerName: "Marisol Vega", ownerEmail: "marisol@brisaweddings.example", city: "San Juan, PR" }
      : { plan, name: "Ana & Luis", ownerName: "Ana Rodríguez", ownerEmail: "ana.luis@mail.example", city: "Ponce, PR" };
  addEmails(d, today, plan);
  return d;
}
