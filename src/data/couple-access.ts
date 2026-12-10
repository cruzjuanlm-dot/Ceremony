import type {
  ApprovalStatus,
  Booking,
  BudgetLine,
  Dataset,
  DocumentRecord,
  LinePayment,
  Task,
} from "./types";

/**
 * The only writes the couple view is allowed to make.
 * Everything else — titles, money on the plan, other weddings, planner tasks —
 * is refused here, before any row is saved.
 *
 * Approval moves in one direction until the planner asks again:
 *   none --planner asks--> pending
 *   pending --couple approves--> approved
 *   pending --couple requests changes (comment required)--> changes
 *   approved or changes --planner asks again--> pending
 */

export const COUPLE_NOTE_MAX = 160;
export const APPROVAL_COMMENT_MAX = 280;
export const PAYMENT_MEMO_MAX = 160;

export const APPROVAL_TABLES = ["budgetLines", "bookings", "documents"] as const;
export type ApprovalTable = (typeof APPROVAL_TABLES)[number];

export type CoupleWrite =
  | { kind: "taskDone"; taskId: string; done: boolean }
  | { kind: "taskNote"; taskId: string; note: string }
  | {
      kind: "approval";
      table: ApprovalTable;
      id: string;
      decision: "approved" | "changes";
      comment: string;
    }
  | {
      kind: "linePayment";
      id?: string;
      budgetLineId: string;
      amount: number;
      paidOn: string;
      memo: string;
    };

export type CoupleDenial =
  | "unknown-wedding"
  | "not-found"
  | "other-wedding"
  | "not-assigned"
  | "no-wedding"
  | "note-too-long"
  | "not-pending"
  | "comment-required"
  | "comment-too-long"
  | "bad-amount"
  | "bad-date"
  | "memo-too-long"
  | "duplicate";

export type CoupleAccessResult =
  | { ok: true; tables: Dataset["tables"] }
  | { ok: false; reason: CoupleDenial };

type Approvable = BudgetLine | Booking | DocumentRecord;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export function coupleWriteMessage(reason: CoupleDenial): string {
  switch (reason) {
    case "unknown-wedding":
    case "other-wedding":
    case "no-wedding":
      return "That belongs to another wedding.";
    case "not-found":
      return "That item is not on this plan.";
    case "not-assigned":
      return "Only tasks assigned to you can be changed.";
    case "note-too-long":
      return `Keep the note under ${COUPLE_NOTE_MAX} characters.`;
    case "not-pending":
      return "That item is not waiting on you.";
    case "comment-required":
      return "Add a comment to request changes.";
    case "comment-too-long":
      return `Keep the comment under ${APPROVAL_COMMENT_MAX} characters.`;
    case "bad-amount":
      return "Enter an amount greater than zero.";
    case "bad-date":
      return "Enter a real date.";
    case "memo-too-long":
      return `Keep the memo under ${PAYMENT_MEMO_MAX} characters.`;
    case "duplicate":
      return "That payment is already recorded.";
  }
}

export function applyCoupleWrite(
  tables: Dataset["tables"],
  weddingId: string,
  write: CoupleWrite,
): CoupleAccessResult {
  if (!tables.weddings.some((wedding) => wedding.id === weddingId)) {
    return deny("unknown-wedding");
  }
  switch (write.kind) {
    case "taskDone":
      return setTaskDone(tables, weddingId, write.taskId, write.done);
    case "taskNote":
      return setTaskNote(tables, weddingId, write.taskId, write.note);
    case "approval":
      return decideApproval(tables, weddingId, write);
    case "linePayment":
      return recordLinePayment(tables, weddingId, write);
  }
}

/** Planner only. Flags one budget line, vendor booking, or document for the couple. */
export function requestCoupleApproval(
  tables: Dataset["tables"],
  table: ApprovalTable,
  id: string,
): CoupleAccessResult {
  const found = findApprovable(tables, table, id);
  if (!found.ok) return found;
  const row = found.row;
  if (!row.weddingId) return deny("no-wedding");
  if (row.approval === "pending") return { ok: true, tables };
  const approvalComment = row.approval === "changes" ? row.approvalComment : "";
  return replaceApprovable(tables, table, row, { ...row, approval: "pending", approvalComment });
}

function setTaskDone(
  tables: Dataset["tables"],
  weddingId: string,
  taskId: string,
  done: boolean,
): CoupleAccessResult {
  const found = ownCoupleTask(tables, weddingId, taskId);
  if (!found.ok) return found;
  if (typeof done !== "boolean") return deny("not-assigned");
  const tasks = tables.tasks.map((task) => (task.id === taskId ? { ...task, done } : task));
  return { ok: true, tables: { ...tables, tasks } };
}

function setTaskNote(
  tables: Dataset["tables"],
  weddingId: string,
  taskId: string,
  note: string,
): CoupleAccessResult {
  const found = ownCoupleTask(tables, weddingId, taskId);
  if (!found.ok) return found;
  if (typeof note !== "string") return deny("note-too-long");
  const coupleNote = note.trim();
  if (coupleNote.length > COUPLE_NOTE_MAX) return deny("note-too-long");
  const tasks = tables.tasks.map((task) => (task.id === taskId ? { ...task, coupleNote } : task));
  return { ok: true, tables: { ...tables, tasks } };
}

function decideApproval(
  tables: Dataset["tables"],
  weddingId: string,
  write: Extract<CoupleWrite, { kind: "approval" }>,
): CoupleAccessResult {
  const found = findApprovable(tables, write.table, write.id);
  if (!found.ok) return found;
  if (found.row.weddingId !== weddingId) return deny("other-wedding");
  if (found.row.approval !== "pending") return deny("not-pending");
  if (write.decision !== "approved" && write.decision !== "changes") return deny("not-pending");
  if (typeof write.comment !== "string") return deny("comment-required");
  const comment = write.comment.trim();
  if (comment.length > APPROVAL_COMMENT_MAX) return deny("comment-too-long");
  if (write.decision === "changes" && comment.length === 0) return deny("comment-required");
  const next = { ...found.row, approval: write.decision satisfies ApprovalStatus, approvalComment: comment };
  return replaceApprovable(tables, write.table, found.row, next);
}

function recordLinePayment(
  tables: Dataset["tables"],
  weddingId: string,
  write: Extract<CoupleWrite, { kind: "linePayment" }>,
): CoupleAccessResult {
  const line = tables.budgetLines.find((row) => row.id === write.budgetLineId);
  if (!line) return deny("not-found");
  if (line.weddingId !== weddingId) return deny("other-wedding");
  const amount = cleanAmount(write.amount);
  if (amount == null) return deny("bad-amount");
  if (!isRealDay(write.paidOn)) return deny("bad-date");
  if (typeof write.memo !== "string") return deny("memo-too-long");
  const memo = write.memo.trim();
  if (memo.length > PAYMENT_MEMO_MAX) return deny("memo-too-long");
  if (!write.id || tables.linePayments.some((row) => row.id === write.id)) return deny("duplicate");
  const payment: LinePayment = {
    id: write.id,
    weddingId,
    budgetLineId: line.id,
    amount,
    paidOn: write.paidOn,
    memo,
  };
  return { ok: true, tables: { ...tables, linePayments: [...tables.linePayments, payment] } };
}

function ownCoupleTask(
  tables: Dataset["tables"],
  weddingId: string,
  taskId: string,
): { ok: true; task: Task } | { ok: false; reason: CoupleDenial } {
  const task = tables.tasks.find((row) => row.id === taskId);
  if (!task) return deny("not-found");
  if (task.weddingId !== weddingId) return deny("other-wedding");
  if (task.owner !== "couple") return deny("not-assigned");
  return { ok: true, task };
}

function findApprovable(
  tables: Dataset["tables"],
  table: ApprovalTable,
  id: string,
): { ok: true; row: Approvable } | { ok: false; reason: CoupleDenial } {
  const row = tables[table].find((item) => item.id === id);
  if (!row) return deny("not-found");
  return { ok: true, row };
}

function replaceApprovable(
  tables: Dataset["tables"],
  table: ApprovalTable,
  current: Approvable,
  next: Approvable,
): CoupleAccessResult {
  if (table === "budgetLines") {
    const budgetLines = tables.budgetLines.map((row) => (row.id === current.id ? (next as BudgetLine) : row));
    return { ok: true, tables: { ...tables, budgetLines } };
  }
  if (table === "bookings") {
    const bookings = tables.bookings.map((row) => (row.id === current.id ? (next as Booking) : row));
    return { ok: true, tables: { ...tables, bookings } };
  }
  const documents = tables.documents.map((row) => (row.id === current.id ? (next as DocumentRecord) : row));
  return { ok: true, tables: { ...tables, documents } };
}

function deny(reason: CoupleDenial): { ok: false; reason: CoupleDenial } {
  return { ok: false, reason };
}

function cleanAmount(amount: number): number | null {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return null;
  const cents = Math.round(amount * 100) / 100;
  if (cents <= 0 || cents > 1_000_000_000) return null;
  return cents;
}

function isRealDay(value: string): boolean {
  if (typeof value !== "string") return false;
  const match = ISO_DAY.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}
