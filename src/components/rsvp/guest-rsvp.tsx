import { useMemo, useState } from "react";

import { Button } from "@libretto-ui/button";
import { Checkbox } from "@libretto-ui/checkbox";
import { Input } from "@libretto-ui/input";
import { Label } from "@libretto-ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@libretto-ui/select";
import { Textarea } from "@libretto-ui/textarea";

import { Chip, CoupleName, Panel } from "~/components/kit";
import { useHouseholdRsvp } from "~/data/hooks";
import {
  DIETARY_PRESETS,
  type Guest,
  type Household,
  type MealChoice,
  type RsvpStatus,
  type SubEvent,
  type Wedding,
} from "~/data/types";
import { dateLong, time12 } from "~/lib/format";
import {
  DIETARY_LABEL,
  defaultMealFor,
  guestFullName,
  invitedEvents,
  isSeatedMeal,
  lookupHousehold,
  mealOptionsFor,
  rsvpMessage,
  type LookupHousehold,
  type RsvpGuestDraft,
  type RsvpSubmission,
} from "~/lib/rsvp";
import { MEAL_LABEL, SUB_EVENT_LABEL } from "~/lib/wedding";
import { cn } from "~/shared/libretto";

type Step = "lookup" | "form" | "review" | "done";

export function GuestRsvpPage({
  wedding,
  households,
  guests,
  subEvents,
}: {
  wedding: Wedding;
  households: Household[];
  guests: Guest[];
  subEvents: SubEvent[];
}) {
  const write = useHouseholdRsvp(wedding.id);
  const [step, setStep] = useState<Step>("lookup");
  const [query, setQuery] = useState("");
  const [choices, setChoices] = useState<LookupHousehold[] | null>(null);
  const [lookupError, setLookupError] = useState("");
  const [household, setHousehold] = useState<Household | null>(null);
  const [draft, setDraft] = useState<RsvpSubmission | null>(null);
  const [formError, setFormError] = useState("");

  const demoHouseholds = households.filter((row) => row.weddingId === wedding.id && row.demoHint);
  const meals = mealOptionsFor(wedding);

  function openHousehold(next: Household) {
    setHousehold(next);
    setDraft(draftFromHousehold(next, guests, invitedEvents(next, subEvents), meals));
    setChoices(null);
    setLookupError("");
    setFormError("");
    setStep("form");
  }

  function find(value = query) {
    const result = lookupHousehold(value, wedding.id, households, guests);
    if (result.status === "found") {
      openHousehold(result.household);
      return;
    }
    if (result.status === "choose") {
      setChoices(result.households);
      setLookupError("");
      return;
    }
    setChoices(null);
    setLookupError("We could not find that invitation. Try a last name, a full name, an email, or the invite code.");
  }

  async function submit() {
    if (!draft || !household) return;
    setFormError("");
    try {
      await write.mutateAsync(draft);
      setStep("done");
    } catch (error) {
      setFormError(error instanceof Error ? error.message : rsvpMessage("unknown-household"));
    }
  }

  return (
    <div className="min-h-svh bg-background text-foreground">
      <header className="border-b">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="font-display text-xl font-semibold tracking-tight">Ceremony</div>
          <Chip tone="muted">Guest RSVP</Chip>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
        <section className="rounded-xl bg-card p-5 elevate sm:p-6">
          <p className="text-xs text-muted-foreground">You are invited</p>
          <h1 className="mt-1">
            <CoupleName className="text-3xl leading-tight sm:text-4xl">{wedding.title}</CoupleName>
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {dateLong(wedding.date)}
            {wedding.city ? ` · ${wedding.city}` : ""}
          </p>
        </section>

        {step === "lookup" && (
          <div className="mt-6 grid gap-4">
            <Panel title="Find your invitation" subtitle="Use a name, email, or the code on your invitation.">
              <form
                className="grid gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  find();
                }}
              >
                <div className="grid gap-1.5">
                  <Label htmlFor="rsvp-lookup">Name, email, or invite code</Label>
                  <Input
                    id="rsvp-lookup"
                    autoFocus
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    placeholder="Name, email, or code"
                    className="h-11"
                  />
                </div>
                {lookupError && <p className="text-sm text-red-700 dark:text-red-400">{lookupError}</p>}
                <Button type="submit" className="min-h-11 w-full sm:w-auto">
                  Continue
                </Button>
              </form>
              {choices && (
                <ul className="mt-4 grid gap-2">
                  <li className="text-sm text-muted-foreground">Several households share that name. Pick yours.</li>
                  {choices.map((choice) => (
                    <li key={choice.id}>
                      <Button
                        type="button"
                        variant="outline"
                        className="min-h-11 w-full justify-start"
                        onClick={() => {
                          const row = households.find((item) => item.id === choice.id);
                          if (row) openHousehold(row);
                        }}
                      >
                        <span className="font-medium">{choice.name}</span>
                        {choice.firstNames.length > 0 && (
                          <span className="ml-2 text-muted-foreground">{choice.firstNames.join(", ")}</span>
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            {demoHouseholds.length > 0 && (
              <Panel title="Demo households" subtitle="One tap opens each RSVP case in this browser.">
                <ul className="grid gap-2">
                  {demoHouseholds.map((row) => (
                    <li key={row.id}>
                      <Button
                        type="button"
                        variant="outline"
                        className="h-auto min-h-11 w-full flex-col items-start gap-0.5 whitespace-normal py-2 text-left"
                        onClick={() => openHousehold(row)}
                      >
                        <span className="font-medium">{row.name}</span>
                        <span className="text-xs font-normal text-muted-foreground">
                          {row.demoHint} · code {row.inviteCode}
                        </span>
                      </Button>
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
          </div>
        )}

        {step === "form" && household && draft && (
          <RsvpForm
            household={household}
            draft={draft}
            events={invitedEvents(household, subEvents)}
            meals={meals}
            error={formError}
            onChange={setDraft}
            onBack={() => setStep("lookup")}
            onReview={() => {
              const missingMeal = draft.guests.find((guest) =>
                invitedEvents(household, subEvents).some(
                  (event) => isSeatedMeal(event.kind) && guest.attendance[event.id] === "attending" && !guest.meal,
                ),
              );
              if (missingMeal) {
                setFormError("Please choose a meal for each guest who is coming to a meal.");
                return;
              }
              setFormError("");
              setStep("review");
            }}
          />
        )}

        {step === "review" && household && draft && (
          <ReviewStep
            household={household}
            draft={draft}
            events={invitedEvents(household, subEvents)}
            busy={write.isPending}
            error={formError}
            onBack={() => setStep("form")}
            onSubmit={() => void submit()}
          />
        )}

        {step === "done" && household && draft && (
          <Panel title="Your reply is saved" subtitle="You can change it from this same link.">
            <Summary household={household} draft={draft} events={invitedEvents(household, subEvents)} />
            <div className="mt-4 flex flex-col gap-2 sm:flex-row">
              <Button type="button" className="min-h-11" onClick={() => setStep("form")}>
                Edit reply
              </Button>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => {
                  setStep("lookup");
                  setHousehold(null);
                  setDraft(null);
                  setQuery("");
                }}
              >
                Look up another household
              </Button>
            </div>
          </Panel>
        )}
      </main>
    </div>
  );
}

function draftFromHousehold(
  household: Household,
  guests: Guest[],
  events: SubEvent[],
  meals: MealChoice[],
): RsvpSubmission {
  const members = guests.filter((guest) => guest.householdId === household.id);
  return {
    householdId: household.id,
    notes: household.notes,
    songRequest: household.songRequest,
    accessibilityNotes: household.accessibilityNotes,
    guests: members.map((guest) => ({
      id: guest.id,
      firstName: guest.firstName,
      lastName: guest.lastName,
      isPlusOne: guest.isPlusOne,
      isChild: guest.isChild,
      age: guest.age,
      attendance: Object.fromEntries(events.map((event) => [event.id, guest.attendance[event.id] ?? guest.rsvp ?? "pending"])),
      meal: guest.meal ?? (guest.rsvp === "attending" ? defaultMealFor(guest, meals) : null),
      dietaryPresets: guest.dietaryPresets ?? [],
      dietaryNote: guest.dietaryPresets?.length ? "" : guest.dietary,
      accessibility: guest.accessibility ?? "",
    })),
  };
}

function RsvpForm({
  household,
  draft,
  events,
  meals,
  error,
  onChange,
  onBack,
  onReview,
}: {
  household: Household;
  draft: RsvpSubmission;
  events: SubEvent[];
  meals: MealChoice[];
  error: string;
  onChange: (draft: RsvpSubmission) => void;
  onBack: () => void;
  onReview: () => void;
}) {
  const plusOnes = draft.guests.filter((guest) => guest.isPlusOne).length;
  const children = draft.guests.filter((guest) => guest.isChild).length;
  const canAddPlusOne = household.plusOneLimit > plusOnes;
  const canAddChild = household.childrenPolicy === "allowed" && (household.childrenLimit == null || children < household.childrenLimit);

  function patchGuest(index: number, patch: Partial<RsvpGuestDraft>) {
    onChange({
      ...draft,
      guests: draft.guests.map((guest, i) => (i === index ? { ...guest, ...patch } : guest)),
    });
  }

  function addGuest(kind: "plus" | "child") {
    const last = draft.guests[0];
    onChange({
      ...draft,
      guests: [
        ...draft.guests,
        {
          firstName: "",
          lastName: last?.lastName ?? "",
          isPlusOne: kind === "plus",
          isChild: kind === "child",
          age: kind === "child" ? 6 : null,
          attendance: Object.fromEntries(events.map((event) => [event.id, "pending" as RsvpStatus])),
          meal: kind === "child" && meals.includes("kids") ? "kids" : null,
          dietaryPresets: [],
          dietaryNote: "",
          accessibility: "",
        },
      ],
    });
  }

  return (
    <div className="mt-6 grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold">{household.name}</h2>
          <p className="text-sm text-muted-foreground">
            {household.lastSubmittedAt || draft.guests.some((guest) => Object.values(guest.attendance).some((status) => status !== "pending"))
              ? "You already replied. Update anything that changed."
              : "Reply for everyone on this invitation."}
          </p>
        </div>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onBack}>
          Different household
        </Button>
      </div>

      {draft.guests.map((guest, index) => (
        <GuestCard
          key={guest.id ?? `new-${index}`}
          guest={guest}
          events={events}
          meals={meals}
          namedPlusOne={household.plusOneNamed}
          onChange={(patch) => patchGuest(index, patch)}
          onRemove={
            guest.isPlusOne || (guest.isChild && !guest.id)
              ? () => onChange({ ...draft, guests: draft.guests.filter((_, i) => i !== index) })
              : undefined
          }
        />
      ))}

      <div className="flex flex-col gap-2 sm:flex-row">
        {canAddPlusOne && (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => addGuest("plus")}>
            Add plus-one
          </Button>
        )}
        {canAddChild && (
          <Button type="button" variant="outline" className="min-h-11" onClick={() => addGuest("child")}>
            Add child
          </Button>
        )}
      </div>
      {household.plusOneLimit === 0 && <p className="text-sm text-muted-foreground">This invitation does not include a plus-one.</p>}
      {household.childrenPolicy === "adults_only" && <p className="text-sm text-muted-foreground">This invitation is for adults.</p>}

      <Panel title="Household notes">
        <div className="grid gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="rsvp-song">Song request</Label>
            <Input
              id="rsvp-song"
              value={draft.songRequest}
              onChange={(event) => onChange({ ...draft, songRequest: event.target.value })}
              className="h-11"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="rsvp-access">Accessibility notes</Label>
            <Textarea
              id="rsvp-access"
              value={draft.accessibilityNotes}
              onChange={(event) => onChange({ ...draft, accessibilityNotes: event.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="rsvp-notes">Anything else we should know</Label>
            <Textarea id="rsvp-notes" value={draft.notes} onChange={(event) => onChange({ ...draft, notes: event.target.value })} />
          </div>
        </div>
      </Panel>

      {error && (
        <p role="alert" className="text-sm text-red-700 dark:text-red-400">
          {error}
        </p>
      )}
      <Button type="button" className="min-h-11" onClick={onReview}>
        Review reply
      </Button>
    </div>
  );
}

function GuestCard({
  guest,
  events,
  meals,
  namedPlusOne,
  onChange,
  onRemove,
}: {
  guest: RsvpGuestDraft;
  events: SubEvent[];
  meals: MealChoice[];
  namedPlusOne: boolean;
  onChange: (patch: Partial<RsvpGuestDraft>) => void;
  onRemove?: () => void;
}) {
  const attendingMeal = events.some((event) => isSeatedMeal(event.kind) && guest.attendance[event.id] === "attending");
  const title = guest.firstName.trim() || (guest.isPlusOne ? "Plus-one" : guest.isChild ? "Child" : "Guest");

  return (
    <Panel
      title={title}
      subtitle={[guest.isPlusOne ? "Plus-one" : "", guest.isChild ? "Child" : ""].filter(Boolean).join(" · ") || undefined}
      actions={
        onRemove ? (
          <Button type="button" variant="ghost" className="min-h-11" onClick={onRemove}>
            Remove
          </Button>
        ) : undefined
      }
    >
      {(guest.isPlusOne || guest.isChild || !guest.id) && (
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label>First name</Label>
            <Input
              value={guest.firstName}
              onChange={(event) => onChange({ firstName: event.target.value })}
              placeholder={guest.isPlusOne && !namedPlusOne ? "Optional" : "First name"}
              className="h-11"
            />
          </div>
          <div className="grid gap-1.5">
            <Label>Last name</Label>
            <Input value={guest.lastName} onChange={(event) => onChange({ lastName: event.target.value })} className="h-11" />
          </div>
          {guest.isChild && (
            <div className="grid gap-1.5">
              <Label>Age</Label>
              <Input
                type="number"
                min={0}
                max={17}
                value={guest.age ?? ""}
                onChange={(event) => onChange({ age: event.target.value === "" ? null : Number(event.target.value) })}
                className="h-11"
              />
            </div>
          )}
        </div>
      )}

      <ul className="grid gap-2">
        {events.map((event) => {
          const status = guest.attendance[event.id] ?? "pending";
          return (
            <li key={event.id} className="rounded-lg border px-3 py-3">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-medium">{SUB_EVENT_LABEL[event.kind]}</div>
                  <div className="text-xs text-muted-foreground">
                    {[dateLong(event.date), time12(event.time), event.location].filter((part) => part && part !== "—").join(" · ")}
                  </div>
                </div>
                <div className="flex gap-1">
                  {(["attending", "declined"] as const).map((value) => (
                    <Button
                      key={value}
                      type="button"
                      size="sm"
                      variant={status === value ? "secondary" : "ghost"}
                      aria-pressed={status === value}
                      className={cn("min-h-11", status === value && "ring-1 ring-border")}
                      onClick={() => onChange({ attendance: { ...guest.attendance, [event.id]: value } })}
                    >
                      {value === "attending" ? "Joyfully" : "Regretfully"}
                    </Button>
                  ))}
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      {attendingMeal && (
        <div className="mt-4 grid gap-1.5">
          <Label>Meal</Label>
          <Select value={guest.meal ?? ""} onValueChange={(value) => onChange({ meal: value as MealChoice })}>
            <SelectTrigger className="h-11">
              <SelectValue placeholder="Choose a meal" />
            </SelectTrigger>
            <SelectContent>
              {meals
                .filter((meal) => (guest.isChild ? true : meal !== "kids"))
                .map((meal) => (
                  <SelectItem key={meal} value={meal}>
                    {MEAL_LABEL[meal]}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>
      )}

      <fieldset className="mt-4 grid gap-2">
        <legend className="text-sm font-medium">Dietary needs</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {DIETARY_PRESETS.map((preset) => {
            const checked = guest.dietaryPresets.includes(preset);
            return (
              <label key={preset} className="flex min-h-11 items-center gap-2 text-sm">
                <Checkbox
                  checked={checked}
                  onCheckedChange={(on) =>
                    onChange({
                      dietaryPresets: on
                        ? [...guest.dietaryPresets, preset]
                        : guest.dietaryPresets.filter((item) => item !== preset),
                    })
                  }
                />
                {DIETARY_LABEL[preset]}
              </label>
            );
          })}
        </div>
        <Input
          value={guest.dietaryNote}
          onChange={(event) => onChange({ dietaryNote: event.target.value })}
          placeholder="Other allergy or note"
          className="h-11"
        />
      </fieldset>

      <div className="mt-4 grid gap-1.5">
        <Label>Accessibility</Label>
        <Input
          value={guest.accessibility}
          onChange={(event) => onChange({ accessibility: event.target.value })}
          placeholder="Ramp, aisle seat, quiet space…"
          className="h-11"
        />
      </div>
    </Panel>
  );
}

function ReviewStep({
  household,
  draft,
  events,
  busy,
  error,
  onBack,
  onSubmit,
}: {
  household: Household;
  draft: RsvpSubmission;
  events: SubEvent[];
  busy: boolean;
  error: string;
  onBack: () => void;
  onSubmit: () => void;
}) {
  return (
    <div className="mt-6 grid gap-4">
      <Panel title="Review your reply" subtitle={household.name}>
        <Summary household={household} draft={draft} events={events} />
        {error && <p className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
            Back
          </Button>
          <Button type="button" className="min-h-11" disabled={busy} onClick={onSubmit}>
            {household.lastSubmittedAt ? "Update reply" : "Send reply"}
          </Button>
        </div>
      </Panel>
    </div>
  );
}

function Summary({
  draft,
  events,
}: {
  household: Household;
  draft: RsvpSubmission;
  events: SubEvent[];
}) {
  const lines = useMemo(
    () =>
      draft.guests.map((guest) => {
        const attending = events.filter((event) => guest.attendance[event.id] === "attending").map((event) => SUB_EVENT_LABEL[event.kind]);
        return {
          name: guest.firstName.trim()
            ? guestFullName(guest)
            : guest.isPlusOne
              ? "Unnamed plus-one"
              : guestFullName(guest) || "Guest",
          attending,
          meal: guest.meal ? MEAL_LABEL[guest.meal] : null,
        };
      }),
    [draft.guests, events],
  );

  return (
    <ul className="grid gap-3">
      {lines.map((line) => (
        <li key={line.name} className="text-sm">
          <div className="font-medium">{line.name}</div>
          <div className="text-muted-foreground">
            {line.attending.length ? `Attending ${line.attending.join(", ")}` : "Not attending"}
            {line.meal ? ` · ${line.meal}` : ""}
          </div>
        </li>
      ))}
      {draft.songRequest && <li className="text-sm text-muted-foreground">Song request: {draft.songRequest}</li>}
    </ul>
  );
}
