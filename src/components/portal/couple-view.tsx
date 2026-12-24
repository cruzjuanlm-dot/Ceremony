import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { CloudRain, MapPin } from "lucide-react";

import { Button } from "@libretto-ui/button";
import { Checkbox } from "@libretto-ui/checkbox";
import { Input } from "@libretto-ui/input";
import { Textarea } from "@libretto-ui/textarea";

import { Chip, CoupleName, Panel, StatTile } from "~/components/kit";
import { ApprovalChip, DocStatusChip, PaymentChip, PhaseChip, RsvpChip } from "~/components/status";
import { APPROVAL_COMMENT_MAX, COUPLE_NOTE_MAX, PAYMENT_MEMO_MAX, type ApprovalTable } from "~/data/couple-access";
import { todayIso } from "~/lib/finance";
import { dateLong, dateShort, money, time12 } from "~/lib/format";
import { MEAL_LABEL } from "~/lib/wedding";
import type { OpenPortal, PortalApprovalRow, PortalBudgetLineRow, PortalPaymentSide, PortalTaskRow } from "~/lib/portal";
import { cn } from "~/shared/libretto";

export interface CouplePortalActions {
  busy: boolean;
  onTaskDone: (taskId: string, done: boolean) => void;
  onTaskNote: (taskId: string, note: string) => void;
  onApproval: (table: ApprovalTable, id: string, decision: "approved" | "changes", comment: string) => void;
  onPayment: (budgetLineId: string, amount: number, paidOn: string, memo: string) => void;
}

/** The couple's plan. It draws a projection and offers only the writes that projection names. */
export function CouplePortalView({
  view,
  actions,
  weddingId,
}: {
  view: OpenPortal;
  actions: CouplePortalActions;
  weddingId?: string;
}) {
  const brand = view.brand === view.title ? "Ceremony" : view.brand;
  return (
    <div className="min-h-svh bg-background text-foreground">
      <a
        href="#portal-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-10 focus:rounded-md focus:bg-card focus:px-3 focus:py-2 focus:shadow"
      >
        Skip to the plan
      </a>
      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6 lg:px-8">
          <div className="font-display text-xl font-semibold tracking-tight">{brand}</div>
          <Chip tone="muted">Your plan</Chip>
        </div>
      </header>
      <main id="portal-main" className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8 lg:px-8 lg:py-10">
        <Hero view={view} />
        <div className="mt-8 flex flex-col gap-6">
          {view.approvals.length > 0 && <ApprovalSection rows={view.approvals} actions={actions} />}
          {view.tasks && <TaskSection tasks={view.tasks} actions={actions} />}
          {view.timeline && <TimelineSection rows={view.timeline} />}
          {(view.budget || view.payments) && (
            <div className={cn("grid gap-6", view.budget && view.payments && "lg:grid-cols-2")}>
              {view.budget && <BudgetSection budget={view.budget} actions={actions} />}
              {view.payments && <PaymentsSection payments={view.payments} />}
            </div>
          )}
          {(view.vendors || view.files) && (
            <div className={cn("grid gap-6", view.vendors && view.files && "lg:grid-cols-2")}>
              {view.vendors && <VendorSection rows={view.vendors} />}
              {view.files && <FileSection rows={view.files} />}
            </div>
          )}
          {view.guests && <GuestSection guests={view.guests} weddingId={weddingId} />}
        </div>
      </main>
    </div>
  );
}

export function ClosedPortal({ reason }: { reason: "off" | "missing" }) {
  const copy =
    reason === "off"
      ? { title: "This view is turned off", detail: "The planner can turn it back on." }
      : { title: "This plan is not on this device", detail: "Open the link in the browser where the wedding is saved." };
  return (
    <main className="flex min-h-svh flex-col items-center justify-center px-6 text-center">
      <h1 className="font-display text-3xl font-semibold tracking-tight sm:text-4xl">{copy.title}</h1>
      <p className="mt-2 max-w-sm text-sm text-muted-foreground">{copy.detail}</p>
    </main>
  );
}

function Hero({ view }: { view: OpenPortal }) {
  return (
    <section className="rounded-xl bg-card p-5 elevate sm:p-6">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="min-w-0">
          <CoupleName className="text-3xl leading-tight sm:text-4xl lg:text-5xl">{view.title}</CoupleName>
        </h1>
        <PhaseChip phase={view.phase} />
        <span className="text-sm text-muted-foreground">{view.countdown}</span>
      </div>
      {view.style && <p className="mt-2 text-sm text-muted-foreground">{view.style}</p>}
      <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
        <Fact label="Date" value={dateLong(view.date)} />
        <Fact label="Ceremony" value={time12(view.ceremonyTime)} />
        <Fact label="City" value={view.city || "—"} />
        <Fact label="Ceremony type" value={view.ceremony} />
        <Fact label="Guests" value={`~${view.guestEstimate}`} />
        <div className="col-span-2 min-w-0 sm:col-span-1 lg:col-span-2">
          <dt className="text-xs text-muted-foreground">Venue</dt>
          <dd className="mt-0.5 break-words text-sm">
            {view.venueName ? (
              <span className="inline-flex items-start gap-1.5">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>
                  {view.venueName}
                  {view.venueAddress && <span className="mt-0.5 block text-muted-foreground">{view.venueAddress}</span>}
                </span>
              </span>
            ) : (
              "—"
            )}
          </dd>
        </div>
      </dl>
      {view.rainPlan && (
        <p className="mt-5 flex items-start gap-2 text-sm">
          <CloudRain className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>
            <span className="font-medium">Rain plan. </span>
            {view.rainPlan}
          </span>
        </p>
      )}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-sm">{value}</dd>
    </div>
  );
}

function TaskSection({ tasks, actions }: { tasks: PortalTaskRow[]; actions: CouplePortalActions }) {
  return (
    <Panel title="Your tasks" subtitle="Check off a task assigned to you, or leave a short note.">
      {tasks.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tasks for you yet.</p>
      ) : (
        <ul className="divide-y">
          {tasks.map((task) => (
            <TaskRow key={task.id} task={task} actions={actions} />
          ))}
        </ul>
      )}
    </Panel>
  );
}

function TaskRow({ task, actions }: { task: PortalTaskRow; actions: CouplePortalActions }) {
  const [note, setNote] = useState(task.coupleNote);
  const shown = note === task.coupleNote ? task.coupleNote : note;
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
        <div className="flex min-h-11 min-w-0 flex-1 items-start gap-3">
          <Checkbox
            className="mt-0.5 h-5 w-5"
            checked={task.done}
            disabled={actions.busy}
            aria-label={task.done ? `Mark "${task.title}" not done` : `Mark "${task.title}" done`}
            onCheckedChange={(value) => actions.onTaskDone(task.id, value === true)}
          />
          <button
            type="button"
            className="min-w-0 pt-0.5 text-left"
            disabled={actions.busy}
            onClick={() => actions.onTaskDone(task.id, !task.done)}
          >
            <span className={cn("block break-words text-sm font-medium", task.done && "text-muted-foreground line-through")}>{task.title}</span>
            <span className="text-xs text-muted-foreground">
              {task.phase}
              {task.dueDate ? ` · ${dateShort(task.dueDate)}` : ""}
            </span>
          </button>
        </div>
        <Chip tone={task.done ? "good" : task.overdue ? "bad" : "muted"}>{task.done ? "Done" : task.overdue ? "Overdue" : "Open"}</Chip>
      </div>
      <label className="mt-2 grid gap-1 pl-7 text-xs text-muted-foreground">
        Note
        <Textarea
          value={shown}
          maxLength={COUPLE_NOTE_MAX}
          rows={2}
          disabled={actions.busy}
          placeholder="A short note for your planner"
          aria-label={`Note on ${task.title}`}
          className="min-h-11 text-sm text-foreground"
          onChange={(event) => setNote(event.target.value)}
          onBlur={() => {
            const next = note.trim();
            if (next !== task.coupleNote) actions.onTaskNote(task.id, next);
          }}
        />
      </label>
    </li>
  );
}

function ApprovalSection({ rows, actions }: { rows: PortalApprovalRow[]; actions: CouplePortalActions }) {
  return (
    <Panel title="Approvals" subtitle="Your planner asked you to look at these.">
      <ul className="divide-y">
        {rows.map((row) => (
          <ApprovalRow key={`${row.table}:${row.id}`} row={row} actions={actions} />
        ))}
      </ul>
    </Panel>
  );
}

function ApprovalRow({ row, actions }: { row: PortalApprovalRow; actions: CouplePortalActions }) {
  const [comment, setComment] = useState(row.status === "pending" ? "" : row.comment);
  const waiting = row.status === "pending";
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="break-words text-sm font-medium">{row.title}</div>
          <div className="text-xs text-muted-foreground">{row.kind}</div>
        </div>
        <ApprovalChip status={row.status} />
      </div>
      {waiting ? (
        <div className="mt-3 grid gap-2">
          <label className="grid gap-1 text-xs text-muted-foreground">
            Comment
            <Textarea
              value={comment}
              maxLength={APPROVAL_COMMENT_MAX}
              rows={2}
              disabled={actions.busy}
              placeholder="Needed only if you want a change"
              aria-label={`Comment on ${row.title}`}
              className="min-h-11 text-sm text-foreground"
              onChange={(event) => setComment(event.target.value)}
            />
          </label>
          {row.comment && <p className="break-words text-xs text-muted-foreground">Last note: {row.comment}</p>}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="h-11 sm:w-auto"
              disabled={actions.busy}
              onClick={() => actions.onApproval(row.table, row.id, "approved", comment)}
            >
              Approve
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 sm:w-auto"
              disabled={actions.busy || comment.trim().length === 0}
              onClick={() => actions.onApproval(row.table, row.id, "changes", comment)}
            >
              Request changes
            </Button>
          </div>
        </div>
      ) : (
        row.comment && <p className="mt-2 break-words text-sm">{row.comment}</p>
      )}
    </li>
  );
}

function TimelineSection({ rows }: { rows: NonNullable<OpenPortal["timeline"]> }) {
  return (
    <Panel title="Timeline">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No timeline yet.</p>
      ) : (
        <ol className="divide-y">
          {rows.map((row) => (
            <li key={row.id} className="flex gap-3 py-3">
              <time dateTime={row.time} className="w-16 shrink-0 pt-0.5 text-sm tabular-nums text-muted-foreground">
                {time12(row.time)}
              </time>
              <div className="min-w-0">
                <div className="break-words text-sm font-medium">{row.title}</div>
                <div className="break-words text-xs text-muted-foreground">
                  {row.segment} · {row.location} · {row.owner} · <span className="whitespace-nowrap">{row.durationMin} min</span>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function BudgetSection({ budget, actions }: { budget: NonNullable<OpenPortal["budget"]>; actions: CouplePortalActions }) {
  const leftLabel = budget.leftToPay != null && budget.leftToPay < 0 ? "Over recorded" : "Left to pay";
  return (
    <Panel title="Budget" subtitle="A recorded payment is a demo note. Nothing is charged.">
      <div className="grid grid-cols-2 gap-3">
        <StatTile label="Projected" value={money(budget.projected)} tone={budget.projected == null ? "muted" : "info"} />
        <StatTile label="Paid" value={budget.lines.length === 0 ? "—" : money(budget.paid)} tone={budget.paid > 0 ? "good" : "muted"} />
        <StatTile
          label={leftLabel}
          value={budget.leftToPay == null ? "—" : money(Math.abs(budget.leftToPay))}
          tone={budget.leftToPay == null ? "muted" : budget.leftToPay < 0 ? "bad" : "good"}
        />
        <StatTile
          label={budget.overBudget ? "Over target" : "Under target"}
          value={budget.remaining == null ? "—" : money(Math.abs(budget.remaining))}
          tone={budget.remaining == null ? "muted" : budget.overBudget ? "bad" : "muted"}
        />
      </div>
      {budget.lines.length > 0 && <PaymentForm lines={budget.lines} actions={actions} />}
      {budget.lines.length > 0 && (
        <ul className="mt-4 divide-y">
          {budget.lines.map((line) => (
            <li key={line.id} className="py-2.5">
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">
                  {line.description || line.category}
                  {line.description && <span className="mt-0.5 block text-xs text-muted-foreground">{line.category}</span>}
                </span>
                <span className="shrink-0 text-right tabular-nums">
                  <span className="block">{line.projected == null ? "—" : money(line.projected)}</span>
                  <span className="block text-xs text-muted-foreground">
                    {money(line.paid)} paid
                    {line.remaining == null ? "" : ` · ${money(Math.abs(line.remaining))} ${line.remaining < 0 ? "over" : "left"}`}
                  </span>
                </span>
              </div>
              {line.records.length > 0 && (
                <ul className="mt-1 text-xs text-muted-foreground">
                  {line.records.map((record) => (
                    <li key={record.id} className="break-words">
                      {dateShort(record.paidOn)} · {money(record.amount)}
                      {record.memo ? ` · ${record.memo}` : ""}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function PaymentForm({ lines, actions }: { lines: PortalBudgetLineRow[]; actions: CouplePortalActions }) {
  const [lineId, setLineId] = useState(lines[0]?.id ?? "");
  const [paidOn, setPaidOn] = useState(todayIso());
  const [amount, setAmount] = useState("");
  const [memo, setMemo] = useState("");
  const selected = lines.some((line) => line.id === lineId) ? lineId : (lines[0]?.id ?? "");

  return (
    <form
      className="mt-4 grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const parsed = Number(amount);
        if (!selected || !Number.isFinite(parsed) || parsed <= 0) return;
        actions.onPayment(selected, parsed, paidOn, memo);
        setAmount("");
        setMemo("");
      }}
    >
      <p className="text-sm font-medium">Record a payment</p>
      <label className="grid gap-1 text-xs text-muted-foreground">
        Budget line
        <select
          value={selected}
          aria-label="Budget line"
          disabled={actions.busy}
          onChange={(event) => setLineId(event.target.value)}
          className="h-11 w-full rounded-md border border-input bg-transparent px-3 text-sm text-foreground"
        >
          {lines.map((line) => (
            <option key={line.id} value={line.id}>
              {line.description || line.category}
            </option>
          ))}
        </select>
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-xs text-muted-foreground">
          Date
          <Input
            type="date"
            required
            value={paidOn}
            disabled={actions.busy}
            aria-label="Payment date"
            className="h-11"
            onChange={(event) => setPaidOn(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-xs text-muted-foreground">
          Amount
          <Input
            inputMode="decimal"
            required
            value={amount}
            disabled={actions.busy}
            placeholder="0"
            aria-label="Payment amount"
            className="h-11"
            onChange={(event) => setAmount(event.target.value)}
          />
        </label>
      </div>
      <label className="grid gap-1 text-xs text-muted-foreground">
        Memo, optional
        <Input
          value={memo}
          maxLength={PAYMENT_MEMO_MAX}
          disabled={actions.busy}
          placeholder="Deposit"
          aria-label="Payment memo"
          className="h-11"
          onChange={(event) => setMemo(event.target.value)}
        />
      </label>
      <Button type="submit" className="h-11 w-full sm:w-auto" disabled={actions.busy}>
        Mark as paid
      </Button>
    </form>
  );
}

function PaymentsSection({ payments }: { payments: NonNullable<OpenPortal["payments"]> }) {
  const hasOutgoing = payments.outgoing.rows.length > 0;
  const hasIncoming = payments.incoming.rows.length > 0;
  return (
    <Panel title="Payments">
      {!hasOutgoing && !hasIncoming ? (
        <p className="text-sm text-muted-foreground">No payments scheduled.</p>
      ) : (
        <div className="flex flex-col gap-5">
          {hasOutgoing && <PaymentList title="Vendor payments" side={payments.outgoing} />}
          {hasIncoming && <PaymentList title="Planner fee" side={payments.incoming} />}
        </div>
      )}
    </Panel>
  );
}

function PaymentList({ title, side }: { title: string; side: PortalPaymentSide }) {
  return (
    <section>
      <h3 className="text-sm font-semibold">{title}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Paid {money(side.totals.paid)} · Outstanding {money(side.totals.outstanding)}
        {side.totals.overdue > 0 ? ` · Overdue ${money(side.totals.overdue)}` : ""}
      </p>
      <ul className="mt-2 divide-y">
        {side.rows.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
            <div className="min-w-0">
              <div className="break-words text-sm">{row.label}</div>
              <div className="text-xs text-muted-foreground">{dateShort(row.dueDate)}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm tabular-nums">{money(row.amount)}</span>
              <PaymentChip state={row.state} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function VendorSection({ rows }: { rows: NonNullable<OpenPortal["vendors"]> }) {
  return (
    <Panel title="Vendors">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No booked vendors yet.</p>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id} className="py-3">
              <div className="break-words text-sm font-medium">{row.name}</div>
              <div className="break-words text-xs text-muted-foreground">
                {row.category}
                {row.contactName ? ` · ${row.contactName}` : ""}
                {row.phone ? ` · ${row.phone}` : ""}
                {row.arrival ? ` · Arrives ${time12(row.arrival)}` : ""}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function FileSection({ rows }: { rows: NonNullable<OpenPortal["files"]> }) {
  return (
    <Panel title="Files">
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No files to show.</p>
      ) : (
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2">
              <div className="min-w-0">
                {row.url ? (
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-11 items-center break-words text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {row.title}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                ) : (
                  <div className="flex min-h-11 items-center break-words text-sm font-medium">{row.title}</div>
                )}
                <div className="text-xs text-muted-foreground">
                  {row.kind}
                  {row.amount != null ? ` · ${money(row.amount)}` : ""}
                </div>
              </div>
              <DocStatusChip status={row.status} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function GuestSection({ guests, weddingId }: { guests: NonNullable<OpenPortal["guests"]>; weddingId?: string }) {
  const { summary } = guests;
  return (
    <Panel
      title="Guests"
      actions={
        weddingId ? (
          <Button asChild variant="outline" size="sm" className="min-h-11">
            <Link to="/rsvp/$weddingId" params={{ weddingId }} target="_blank" rel="noreferrer">
              Guest RSVP link
            </Link>
          </Button>
        ) : undefined
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatTile label="Invited" value={summary.invited} />
        <StatTile label="Attending" value={summary.attending} tone="good" />
        <StatTile label="Awaiting reply" value={summary.pending} tone={summary.pending ? "warn" : "muted"} />
        <StatTile label="Declined" value={summary.declined} tone={summary.declined ? "bad" : "muted"} />
      </div>
      {guests.rows.length === 0 ? (
        <p className="mt-4 text-sm text-muted-foreground">No guests yet.</p>
      ) : (
        <ul className="mt-4 divide-y">
          {guests.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-2.5">
              <div className="min-w-0">
                <div className="break-words text-sm font-medium">{row.name}</div>
                <div className="break-words text-xs text-muted-foreground">
                  {[
                    row.household,
                    row.role,
                    row.isChild ? "Child" : "",
                    row.isPlusOne ? "Plus-one" : "",
                    row.meal ? MEAL_LABEL[row.meal] : "",
                    row.dietary,
                    row.table != null ? `Table ${row.table}` : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
              </div>
              <RsvpChip rsvp={row.rsvp} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}
