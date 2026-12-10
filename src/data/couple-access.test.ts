import { expect, test } from "bun:test";

import { budgetPaidTotals } from "~/lib/finance";

import { applyCoupleWrite, requestCoupleApproval, type CoupleWrite } from "./couple-access";
import type { ApprovalStatus, Booking, BudgetLine, Dataset, DocumentRecord, Task } from "./types";

function task(id: string, weddingId: string, owner: Task["owner"], done = false): Task {
  return {
    id,
    weddingId,
    title: id === "tsk_planner" ? "Book the venue" : "Mail invitations",
    dueDate: "2026-11-01",
    done,
    owner,
    phase: "2–4 months",
    coupleNote: "",
  };
}

function line(id: string, weddingId: string, estimate: number, approval: ApprovalStatus = "none"): BudgetLine {
  return {
    id,
    weddingId,
    category: "Florals & decor",
    description: "Flowers",
    estimate,
    actual: null,
    bookingId: null,
    subEventId: null,
    paidBy: "couple",
    serviceChargePct: null,
    taxPct: null,
    approval,
    approvalComment: "",
  };
}

function booking(id: string, weddingId: string, approval: ApprovalStatus = "none"): Booking {
  return {
    id,
    weddingId,
    vendorId: "ven_1",
    stage: "quoted",
    amount: 4200,
    arrivalTime: null,
    subEventId: null,
    notes: "NOTE_BOOKING load-in",
    approval,
    approvalComment: "",
  };
}

function doc(id: string, weddingId: string | null, approval: ApprovalStatus = "none"): DocumentRecord {
  return {
    id,
    weddingId,
    vendorId: null,
    clientId: null,
    kind: "floor_plan",
    title: "Floor plan",
    status: "sent",
    amount: null,
    updatedAt: "2026-11-01",
    url: "",
    notes: "NOTE_DOCUMENT internal",
    approval,
    approvalComment: "",
  };
}

function tables(): Dataset["tables"] {
  return {
    clients: [],
    weddings: [{ id: "wed_1" }, { id: "wed_9" }],
    subEvents: [],
    vendors: [],
    bookings: [booking("bkg_1", "wed_1", "pending"), booking("bkg_9", "wed_9", "pending")],
    budgetLines: [line("bl_1", "wed_1", 10000, "pending"), line("bl_9", "wed_9", 500, "pending")],
    gratuities: [],
    payments: [],
    linePayments: [],
    tasks: [task("tsk_1", "wed_1", "couple"), task("tsk_planner", "wed_1", "planner"), task("tsk_9", "wed_9", "couple")],
    timeline: [],
    guests: [],
    roomBlocks: [],
    appointments: [],
    emails: [],
    documents: [doc("doc_1", "wed_1", "pending"), doc("doc_9", "wed_9", "pending"), doc("doc_loose", null)],
    portalShares: [],
  } as Dataset["tables"];
}

function must<T extends { ok: true }>(result: { ok: true; tables: Dataset["tables"] } | { ok: false; reason: string }): T {
  expect(result.ok).toBe(true);
  if (!result.ok) throw new Error(result.reason);
  return result as T;
}

test("the couple can toggle their own task and leave a note, and nothing else on the task changes", () => {
  const before = tables();
  const done = must(applyCoupleWrite(before, "wed_1", { kind: "taskDone", taskId: "tsk_1", done: true }));
  const taskRow = done.tables.tasks.find((row) => row.id === "tsk_1");
  expect(taskRow).toMatchObject({ done: true, title: "Mail invitations", owner: "couple", phase: "2–4 months", coupleNote: "" });
  expect(before.tasks.find((row) => row.id === "tsk_1")?.done).toBe(false);
  expect(done.tables.budgetLines).toBe(before.budgetLines);
  expect(done.tables.emails).toBe(before.emails);

  const undone = must(applyCoupleWrite(done.tables, "wed_1", { kind: "taskDone", taskId: "tsk_1", done: false }));
  expect(undone.tables.tasks.find((row) => row.id === "tsk_1")?.done).toBe(false);

  const noted = must(applyCoupleWrite(before, "wed_1", { kind: "taskNote", taskId: "tsk_1", note: "  Sent to both families.  " }));
  expect(noted.tables.tasks.find((row) => row.id === "tsk_1")).toMatchObject({
    coupleNote: "Sent to both families.",
    done: false,
    title: "Mail invitations",
  });

  const cleared = must(applyCoupleWrite(noted.tables, "wed_1", { kind: "taskNote", taskId: "tsk_1", note: "   " }));
  expect(cleared.tables.tasks.find((row) => row.id === "tsk_1")?.coupleNote).toBe("");
});

test("approval moves only through pending, and a changes comment is required", () => {
  const before = tables();
  const quiet = line("bl_quiet", "wed_1", 800, "none");
  before.budgetLines = [...before.budgetLines, quiet];

  expect(applyCoupleWrite(before, "wed_1", decision("bl_quiet", "approved", "")).ok).toBe(false);
  expect(applyCoupleWrite(before, "wed_1", decision("bl_quiet", "approved", "")).ok === false &&
    (applyCoupleWrite(before, "wed_1", decision("bl_quiet", "approved", "")) as { reason: string }).reason).toBe("not-pending");

  const asked = must(requestCoupleApproval(before, "budgetLines", "bl_quiet"));
  expect(asked.tables.budgetLines.find((row) => row.id === "bl_quiet")).toMatchObject({
    approval: "pending",
    approvalComment: "",
    estimate: 800,
    description: "Flowers",
  });

  expect(applyCoupleWrite(asked.tables, "wed_1", decision("bl_quiet", "changes", "   "))).toEqual({
    ok: false,
    reason: "comment-required",
  });

  const changes = must(applyCoupleWrite(asked.tables, "wed_1", decision("bl_quiet", "changes", "  Please use the smaller arch.  ")));
  expect(changes.tables.budgetLines.find((row) => row.id === "bl_quiet")).toMatchObject({
    approval: "changes",
    approvalComment: "Please use the smaller arch.",
    estimate: 800,
  });
  expect(applyCoupleWrite(changes.tables, "wed_1", decision("bl_quiet", "approved", "ok")).ok).toBe(false);

  const again = must(requestCoupleApproval(changes.tables, "budgetLines", "bl_quiet"));
  expect(again.tables.budgetLines.find((row) => row.id === "bl_quiet")).toMatchObject({
    approval: "pending",
    approvalComment: "Please use the smaller arch.",
  });

  const approved = must(applyCoupleWrite(again.tables, "wed_1", decision("bl_quiet", "approved", " Looks right ")));
  expect(approved.tables.budgetLines.find((row) => row.id === "bl_quiet")).toMatchObject({
    approval: "approved",
    approvalComment: "Looks right",
    estimate: 800,
  });
  expect(applyCoupleWrite(approved.tables, "wed_1", decision("bl_quiet", "changes", "wait"))).toEqual({
    ok: false,
    reason: "not-pending",
  });

  const reask = must(requestCoupleApproval(approved.tables, "budgetLines", "bl_quiet"));
  expect(reask.tables.budgetLines.find((row) => row.id === "bl_quiet")).toMatchObject({
    approval: "pending",
    approvalComment: "",
  });

  const vendor = must(applyCoupleWrite(before, "wed_1", decision("bkg_1", "approved", "", "bookings")));
  expect(vendor.tables.bookings.find((row) => row.id === "bkg_1")).toMatchObject({
    approval: "approved",
    amount: 4200,
    notes: "NOTE_BOOKING load-in",
    stage: "quoted",
  });

  const file = must(applyCoupleWrite(before, "wed_1", decision("doc_1", "changes", "Move table 4", "documents")));
  expect(file.tables.documents.find((row) => row.id === "doc_1")).toMatchObject({
    approval: "changes",
    approvalComment: "Move table 4",
    notes: "NOTE_DOCUMENT internal",
    title: "Floor plan",
  });

  expect(requestCoupleApproval(before, "budgetLines", "bl_1").tables).toBe(before);
});

test("the couple cannot edit another wedding, a planner task, or a planner-only field", () => {
  const before = tables();
  const longNote = "n".repeat(161);

  expect(applyCoupleWrite(before, "wed_missing", { kind: "taskDone", taskId: "tsk_1", done: true })).toEqual({
    ok: false,
    reason: "unknown-wedding",
  });
  expect(applyCoupleWrite(before, "wed_1", { kind: "taskDone", taskId: "tsk_planner", done: true })).toEqual({
    ok: false,
    reason: "not-assigned",
  });
  expect(applyCoupleWrite(before, "wed_1", { kind: "taskNote", taskId: "tsk_planner", note: "no" })).toEqual({
    ok: false,
    reason: "not-assigned",
  });
  expect(applyCoupleWrite(before, "wed_1", { kind: "taskDone", taskId: "tsk_9", done: true })).toEqual({
    ok: false,
    reason: "other-wedding",
  });
  expect(applyCoupleWrite(before, "wed_1", { kind: "taskNote", taskId: "tsk_1", note: longNote })).toEqual({
    ok: false,
    reason: "note-too-long",
  });
  expect(applyCoupleWrite(before, "wed_1", decision("bl_9", "approved", "yes"))).toEqual({
    ok: false,
    reason: "other-wedding",
  });
  expect(applyCoupleWrite(before, "wed_1", decision("bkg_9", "approved", "", "bookings"))).toEqual({
    ok: false,
    reason: "other-wedding",
  });
  expect(applyCoupleWrite(before, "wed_1", decision("doc_9", "changes", "no", "documents"))).toEqual({
    ok: false,
    reason: "other-wedding",
  });
  expect(applyCoupleWrite(before, "wed_1", decision("doc_loose", "approved", "", "documents"))).toEqual({
    ok: false,
    reason: "other-wedding",
  });
  expect(requestCoupleApproval(before, "documents", "doc_loose")).toEqual({ ok: false, reason: "no-wedding" });
  expect(applyCoupleWrite(before, "wed_1", decision("missing", "approved", ""))).toEqual({ ok: false, reason: "not-found" });

  expect(before.tasks.find((row) => row.id === "tsk_planner")?.done).toBe(false);
  expect(before.tasks.find((row) => row.id === "tsk_1")?.title).toBe("Mail invitations");
  expect(before.budgetLines.find((row) => row.id === "bl_1")?.estimate).toBe(10000);
  expect(before.bookings.find((row) => row.id === "bkg_1")?.notes).toBe("NOTE_BOOKING load-in");
  expect(before.documents.find((row) => row.id === "doc_1")?.notes).toBe("NOTE_DOCUMENT internal");
});

test("a demo payment lands on the couple's line and updates paid versus remaining", () => {
  const before = tables();
  const denied = applyCoupleWrite(before, "wed_1", {
    kind: "linePayment",
    id: "lnp_9",
    budgetLineId: "bl_9",
    amount: 100,
    paidOn: "2026-11-02",
    memo: "",
  });
  expect(denied).toEqual({ ok: false, reason: "other-wedding" });
  expect(before.linePayments).toEqual([]);
  expect(budgetPaidTotals(before.budgetLines.filter((row) => row.weddingId === "wed_1"), before.linePayments)).toEqual({
    paid: 0,
    remaining: 10000,
  });

  expect(
    applyCoupleWrite(before, "wed_1", {
      kind: "linePayment",
      id: "lnp_bad",
      budgetLineId: "bl_1",
      amount: 0,
      paidOn: "2026-11-02",
      memo: "",
    }),
  ).toEqual({ ok: false, reason: "bad-amount" });
  expect(
    applyCoupleWrite(before, "wed_1", {
      kind: "linePayment",
      id: "lnp_day",
      budgetLineId: "bl_1",
      amount: 50,
      paidOn: "2026-02-31",
      memo: "",
    }),
  ).toEqual({ ok: false, reason: "bad-date" });

  const paid = must(
    applyCoupleWrite(before, "wed_1", {
      kind: "linePayment",
      id: "lnp_1",
      budgetLineId: "bl_1",
      amount: 2500.25,
      paidOn: "2026-11-02",
      memo: "  Florist deposit  ",
    }),
  );
  expect(paid.tables.budgetLines.find((row) => row.id === "bl_1")).toMatchObject({
    estimate: 10000,
    actual: null,
    paidBy: "couple",
    approval: "pending",
  });
  expect(paid.tables.linePayments).toEqual([
    { id: "lnp_1", weddingId: "wed_1", budgetLineId: "bl_1", amount: 2500.25, paidOn: "2026-11-02", memo: "Florist deposit" },
  ]);
  expect(before.linePayments).toEqual([]);
  expect(budgetPaidTotals([line("bl_1", "wed_1", 10000)], paid.tables.linePayments)).toEqual({
    paid: 2500.25,
    remaining: 7499.75,
  });

  expect(
    applyCoupleWrite(paid.tables, "wed_1", {
      kind: "linePayment",
      id: "lnp_1",
      budgetLineId: "bl_1",
      amount: 10,
      paidOn: "2026-11-03",
      memo: "",
    }),
  ).toEqual({ ok: false, reason: "duplicate" });
});

function decision(
  id: string,
  choice: "approved" | "changes",
  comment: string,
  table: "budgetLines" | "bookings" | "documents" = "budgetLines",
): CoupleWrite {
  return { kind: "approval", table, id, decision: choice, comment };
}
