/**
 * Ceremony's domain model. Shaped like the Supabase tables it will become: every row has a
 * string `id`, foreign keys are `<thing>Id`, money is a plain number of dollars, dates are
 * ISO strings (`YYYY-MM-DD` for days, full ISO for instants).
 *
 * Mapping to Libretto (deliberate, so ideas port both ways):
 *   wedding          ≈ event          (the atomic unit — owns its budget, guests, day-of)
 *   budgetLines      ≈ expense_lines  (estimate AND actual on every line)
 *   bookings         ≈ vendor pipeline rows on an event
 *   timeline         ≈ schedule / day sheet
 *   roomBlocks       ≈ hospitality hotels
 */

export type Plan = "pro" | "diy";

export interface Workspace {
  plan: Plan;
  /** Pro: the planning business ("Brisa Weddings"). DIY: the couple ("Ana & Luis"). */
  name: string;
  ownerName: string;
  ownerEmail: string;
  city: string;
}

export type ClientStatus = "inquiry" | "proposal" | "booked" | "completed" | "lost";
export type ServiceLevel = "full" | "partial" | "day_of";

/**
 * How the planner bills the couple. The dollar amount is never stored — `plannerFee()`
 * in finance.ts computes it, so a percent stays tied to the wedding's budget target.
 * Any input left blank stays null. Blank is not zero.
 */
export type FeeModel = "flat" | "percent" | "hybrid" | "hourly";

export interface FeeTerms {
  feeModel: FeeModel;
  /** Flat package, or the flat base of a hybrid. */
  feeFlat: number | null;
  /** Percent of the couple's budget target. 12 means 12%. */
  feePercent: number | null;
  /** Hours on an hourly engagement. */
  feeHours: number | null;
  /** Dollars per hour. */
  feeRate: number | null;
}

/** Pro only — the couple as the planner's customer. DIY workspaces have no clients. */
export interface Client extends FeeTerms {
  id: string;
  partner1: string;
  partner2: string;
  email: string;
  phone: string;
  status: ClientStatus;
  serviceLevel: ServiceLevel;
  source: string;
  language: "en" | "es";
  notes: string;
  createdAt: string;
}

export type CeremonyType = "catholic" | "civil" | "christian" | "jewish" | "interfaith" | "symbolic";

export interface Wedding {
  id: string;
  /** Pro: the client this wedding belongs to. DIY: null. */
  clientId: string | null;
  /** Display name — usually "Partner & Partner". */
  title: string;
  date: string | null;
  ceremonyTime: string | null;
  venueId: string | null;
  ceremonyVenueId: string | null;
  city: string;
  guestEstimate: number;
  /** The couple's target all-in budget. Lines can exceed it — that's the point of tracking. */
  budgetTarget: number;
  ceremonyType: CeremonyType;
  destination: boolean;
  style: string;
  /** Free-form "important notes" — surfaced on the dashboard grid. */
  importantNotes: string;
  /** Rain plan / contingencies. Florida + Puerto Rico weddings are outdoors a lot. */
  rainPlan: string;
  /**
   * Meals a guest can pick when attending a seated meal.
   * An empty list means the default set. Blank is not "no meal".
   */
  mealOptions: MealChoice[];
  createdAt: string;
}

/**
 * One part of the wedding weekend. The wedding row stays the ceremony day;
 * these rows are welcome, rehearsal, cocktail, reception, and the rest.
 * A missing date or time stays null. Blank is not zero.
 */
export type SubEventKind =
  | "welcome"
  | "rehearsal"
  | "ceremony"
  | "cocktail"
  | "reception"
  | "after_party"
  | "brunch";

export interface SubEvent {
  id: string;
  weddingId: string;
  kind: SubEventKind;
  date: string | null;
  /** "HH:MM". Null until someone sets a start. */
  time: string | null;
  location: string;
}

export type VendorCategory =
  | "venue"
  | "catering"
  | "photography"
  | "videography"
  | "florals"
  | "music"
  | "officiant"
  | "beauty"
  | "attire"
  | "cake"
  | "rentals"
  | "lighting"
  | "stationery"
  | "transportation"
  | "accommodation"
  | "planning"
  | "other";

export interface Vendor {
  id: string;
  name: string;
  category: VendorCategory;
  contactName: string;
  email: string;
  phone: string;
  city: string;
  instagram: string;
  /** Pro: the planner's preferred-vendor list. */
  preferred: boolean;
  notes: string;
  /** Venue-only extras. */
  capacity?: number;
  indoorOutdoor?: "indoor" | "outdoor" | "both";
  address?: string;
}

export type BookingStage = "researching" | "contacted" | "quoted" | "booked" | "declined";

/**
 * Couple approval on one wedding item.
 * none → the planner has not asked.
 * pending → the couple can approve or request changes.
 * approved → the couple said yes.
 * changes → the couple asked for a change and left a comment.
 */
export const APPROVAL_STATUSES = ["none", "pending", "approved", "changes"] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/** A new row the planner has not sent to the couple. */
export function blankApproval(): { approval: "none"; approvalComment: "" } {
  return { approval: "none", approvalComment: "" };
}

/** A vendor's involvement in one wedding — the per-wedding vendor pipeline. */
export interface Booking {
  id: string;
  weddingId: string;
  vendorId: string;
  stage: BookingStage;
  /** Agreed (or quoted) total. Booking a vendor is what makes this a real cost. */
  amount: number | null;
  /** Day-of arrival, "HH:MM". Feeds the vendor call sheet. */
  arrivalTime: string | null;
  /** Which part of the weekend this vendor is booked for. Null means the whole wedding. */
  subEventId: string | null;
  notes: string;
  /** Couple approval. "none" means the planner has not asked. */
  approval: ApprovalStatus;
  /** The couple's note on this decision. Empty until they write one. */
  approvalComment: string;
}

export type BudgetCategory =
  | "Venue & catering"
  | "Photo & video"
  | "Florals & decor"
  | "Music & entertainment"
  | "Attire & beauty"
  | "Ceremony"
  | "Stationery"
  | "Rentals & lighting"
  | "Cake & desserts"
  | "Transportation"
  | "Guest experience"
  | "Planning"
  | "Rings"
  | "Gratuities"
  | "Other";

/** One budget line. Every line carries estimate AND actual (Libretto's rule). */
export interface BudgetLine {
  id: string;
  weddingId: string;
  category: BudgetCategory;
  description: string;
  estimate: number | null;
  actual: number | null;
  bookingId: string | null;
  /** Which part of the weekend this line belongs to. Null means the whole wedding. */
  subEventId: string | null;
  /** Who's paying — common for parents/padrinos to cover specific items. */
  paidBy: "couple" | "family" | "other";
  /**
   * Mandatory service charge on this contract, as a percent (20 means 20%).
   * Typical for a venue or caterer, about 18–22. Not a tip. Null means none is set.
   */
  serviceChargePct: number | null;
  /**
   * Sales tax percent. Applied to the contract plus the service charge.
   * Null means tax is not set. Blank is not zero.
   */
  taxPct: number | null;
  /** Couple approval. "none" means the planner has not asked. */
  approval: ApprovalStatus;
  /** The couple's note on this decision. Empty until they write one. */
  approvalComment: string;
}

/** Who physically hands over a tip envelope. */
export type TipHandover = "planner" | "couple" | "family";

/**
 * One vendor's tip envelope. The dollars live on a Gratuities budget line
 * (`budgetLineId`) so estimate and actual stay in the one money model.
 * This row is the envelope itself: cash vs. added to the bill, and who hands it over.
 */
export interface Gratuity {
  id: string;
  weddingId: string;
  bookingId: string;
  /** Null until an amount is set — a blank envelope is not a $0 budget line. */
  budgetLineId: string | null;
  /** True: cash in an envelope. False: added to the vendor's bill. */
  cash: boolean;
  handedBy: TipHandover;
}

export type PaymentDirection = "incoming" | "outgoing";

/**
 * A scheduled payment. `incoming` = couple → planner (Pro only: the planner's fee
 * installments). `outgoing` = couple/planner → vendor (deposits, milestones, final balance).
 */
export interface Payment {
  id: string;
  weddingId: string;
  direction: PaymentDirection;
  /** outgoing: the vendor's booking. incoming: null. */
  bookingId: string | null;
  label: string;
  amount: number;
  dueDate: string;
  paidDate: string | null;
  method: string | null;
}

/**
 * A demo record that the couple marked money paid toward one budget line.
 * It is not a card charge and it does not move the installment schedule.
 */
export interface LinePayment {
  id: string;
  weddingId: string;
  budgetLineId: string;
  amount: number;
  /** YYYY-MM-DD. */
  paidOn: string;
  memo: string;
}

export type TaskOwner = "planner" | "couple" | "vendor";

export interface Task {
  id: string;
  weddingId: string | null;
  title: string;
  dueDate: string | null;
  done: boolean;
  owner: TaskOwner;
  /** Checklist phase — e.g. "12+ months", "6 months", "Week of". */
  phase: string;
  /** A short note the couple can leave on a task assigned to them. */
  coupleNote: string;
}

export type TimelineSegment =
  | "getting_ready"
  | "ceremony"
  | "photos"
  | "cocktail"
  | "reception"
  | "after";

/** Day-of progress for one cue. The planned time stays on `time`. */
export const DAY_OF_MARKS = ["upcoming", "started", "done", "delayed"] as const;
export type DayOfMark = (typeof DAY_OF_MARKS)[number];

/** One line of the wedding-day run of show. */
export interface TimelineItem {
  id: string;
  weddingId: string;
  time: string; // "HH:MM"
  durationMin: number;
  title: string;
  segment: TimelineSegment;
  /** Which sub-event this cue belongs to. Null means it is not tied to one. */
  subEventId: string | null;
  location: string;
  /** Who runs it — a vendor booking or a free-text person ("Maid of honor"). */
  owner: string;
  notes: string;
  /**
   * Day-of mark. "upcoming" is the plan, untouched.
   * A delay is stored beside this and does not rewrite `time`.
   */
  dayStatus: DayOfMark;
  /**
   * Minutes this cue runs late. Zero is on time.
   * Later cues move by the sum. A blank older save becomes zero.
   */
  delayMin: number;
}

export type RsvpStatus = "pending" | "attending" | "declined";
export type MealChoice = "beef" | "fish" | "chicken" | "vegetarian" | "kids";

export const DEFAULT_MEAL_OPTIONS: readonly MealChoice[] = ["beef", "fish", "chicken", "vegetarian", "kids"];

export const DIETARY_PRESETS = ["gluten_free", "nut_allergy", "shellfish", "vegan", "vegetarian", "dairy_free"] as const;
export type DietaryPreset = (typeof DIETARY_PRESETS)[number];

export type ChildrenPolicy = "allowed" | "adults_only";

/**
 * One invitation grouping. Guests still carry the household label for the planner table;
 * this row is the RSVP rules: who is invited where, plus-ones, children, and the last reply.
 */
export interface Household {
  id: string;
  weddingId: string;
  /** Display label — "The Rivera family", or one guest's name. */
  name: string;
  /** Short code a guest can type instead of a name. Unique within the wedding. */
  inviteCode: string;
  /** Sub-events this household may RSVP to. Empty means none are open yet. */
  invitedSubEventIds: string[];
  /** How many plus-ones this household may add. Zero means none. */
  plusOneLimit: number;
  /** True: a plus-one must be named. False: an unnamed slot is allowed. */
  plusOneNamed: boolean;
  childrenPolicy: ChildrenPolicy;
  /** Cap on child guests. Null means no extra cap when children are allowed. */
  childrenLimit: number | null;
  notes: string;
  songRequest: string;
  accessibilityNotes: string;
  /** Instant of the last guest RSVP. Null until someone submits. */
  lastSubmittedAt: string | null;
  /** Demo lookup hint. Empty on ordinary households. */
  demoHint: string;
}

export interface Guest {
  id: string;
  weddingId: string;
  /** Invitations go to households ("The Rivera family"), not individuals. */
  household: string;
  /** The household row this guest belongs to. Blank only on a save that has not migrated. */
  householdId: string;
  firstName: string;
  lastName: string;
  side: "partner1" | "partner2" | "both";
  list: "A" | "B";
  rsvp: RsvpStatus;
  meal: MealChoice | null;
  dietary: string;
  isPlusOne: boolean;
  isChild: boolean;
  /** Wedding party / honor role: "Maid of honor", "Padrino de arras", "Flower girl"… */
  role: string;
  table: number | null;
  email: string;
  /** Per invited sub-event. Keys outside the household invitation are dropped. */
  attendance: Record<string, RsvpStatus>;
  dietaryPresets: DietaryPreset[];
  accessibility: string;
  /** Child's age in years. Null when unknown or the guest is not a child. */
  age: number | null;
}

/** Fields a newly added guest needs so an older insert path still type-checks after migration. */
export function blankGuestRsvp(): Pick<Guest, "householdId" | "attendance" | "dietaryPresets" | "accessibility" | "age"> {
  return { householdId: "", attendance: {}, dietaryPresets: [], accessibility: "", age: null };
}

export interface RoomBlock {
  id: string;
  weddingId: string;
  hotel: string;
  rate: number;
  roomsHeld: number;
  roomsBooked: number;
  cutoffDate: string;
  bookingLink: string;
}

export type AppointmentKind =
  | "consultation"
  | "venue_visit"
  | "tasting"
  | "fitting"
  | "meeting"
  | "rehearsal"
  | "call";

export interface Appointment {
  id: string;
  weddingId: string | null;
  title: string;
  kind: AppointmentKind;
  start: string; // ISO instant
  end: string;
  location: string;
}

export interface Email {
  id: string;
  threadId: string;
  weddingId: string | null;
  vendorId: string | null;
  clientId: string | null;
  direction: "in" | "out";
  fromName: string;
  fromEmail: string;
  to: string;
  subject: string;
  body: string;
  sentAt: string; // ISO instant
  read: boolean;
}

export type DocumentKind =
  | "contract"
  | "proposal"
  | "invoice"
  | "insurance"
  | "license"
  | "floor_plan"
  | "other";
export type DocumentStatus = "draft" | "sent" | "signed" | "paid" | "expired" | "filed";

/**
 * Sections a planner can show the couple. The overview (date, place, rain plan) stays
 * available whenever the view is on — it is the plan, not a module.
 */
export const PORTAL_MODULES = ["timeline", "tasks", "files", "budget", "payments", "vendors", "guests"] as const;
export type PortalModule = (typeof PORTAL_MODULES)[number];

/**
 * One wedding's couple view. The token is a demo id stored in this browser.
 * It is not a login, and the link does not work on another device.
 */
export interface PortalShare {
  id: string;
  weddingId: string;
  token: string;
  /** The planner can hide the whole view without losing which sections were on. */
  enabled: boolean;
  visible: PortalModule[];
}

export interface DocumentRecord {
  id: string;
  weddingId: string | null;
  vendorId: string | null;
  clientId: string | null;
  kind: DocumentKind;
  title: string;
  status: DocumentStatus;
  amount: number | null;
  updatedAt: string;
  /** External link (Drive, Dropbox, DocuSign…) — the prototype stores links, not files. */
  url: string;
  notes: string;
  /** Couple approval. "none" means the planner has not asked. */
  approval: ApprovalStatus;
  /** The couple's note on this decision. Empty until they write one. */
  approvalComment: string;
}

/** Everything the store holds, keyed by table name. */
export interface Tables {
  clients: Client;
  weddings: Wedding;
  subEvents: SubEvent;
  vendors: Vendor;
  bookings: Booking;
  budgetLines: BudgetLine;
  gratuities: Gratuity;
  payments: Payment;
  linePayments: LinePayment;
  tasks: Task;
  timeline: TimelineItem;
  guests: Guest;
  households: Household;
  roomBlocks: RoomBlock;
  appointments: Appointment;
  emails: Email;
  documents: DocumentRecord;
  portalShares: PortalShare;
}

export type TableName = keyof Tables;

export interface Dataset {
  workspace: Workspace;
  tables: { [K in TableName]: Tables[K][] };
}
