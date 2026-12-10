import { Button } from "@libretto-ui/button";

import type { ApprovalTable } from "~/data/couple-access";
import { useRequestApproval } from "~/data/hooks";
import type { ApprovalStatus } from "~/data/types";
import { cn } from "~/shared/libretto";

import { ApprovalChip } from "./status";

/**
 * Planner-side approval: the status, the couple's comment, and the button that asks them.
 * The couple's own answer lives on the couple view, not here.
 */
export function ApprovalMark({
  table,
  id,
  approval,
  comment,
  item,
  className,
}: {
  table: ApprovalTable;
  id: string;
  approval: ApprovalStatus;
  comment: string;
  item: string;
  className?: string;
}) {
  const request = useRequestApproval(table);
  const askLabel = approval === "none" ? `Ask the couple to approve ${item}` : `Ask the couple again about ${item}`;
  const waiting = approval === "pending";

  return (
    <div className={cn("mt-1 flex max-w-44 flex-col items-start gap-1", className)}>
      <div className="flex flex-wrap items-center gap-1">
        <ApprovalChip status={approval} />
        {!waiting && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            disabled={request.isPending}
            aria-label={askLabel}
            onClick={() => request.mutate(id)}
          >
            {approval === "none" ? "Ask the couple" : "Ask again"}
          </Button>
        )}
      </div>
      {comment && (
        <p className="break-words text-xs text-muted-foreground">
          <span className="font-medium text-foreground">Couple: </span>
          {comment}
        </p>
      )}
    </div>
  );
}
