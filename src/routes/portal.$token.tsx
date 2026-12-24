import { createFileRoute } from "@tanstack/react-router";

import { ClosedPortal, CouplePortalView } from "~/components/portal/couple-view";
import { useCoupleWrite, useRows, useWorkspace } from "~/data/hooks";
import { projectCouplePortal, resolvePortalShare } from "~/lib/portal";

export const Route = createFileRoute("/portal/$token")({
  component: PortalPage,
});

function PortalPage() {
  const { token } = Route.useParams();
  const ws = useWorkspace();
  const weddings = useRows("weddings");
  const shares = useRows("portalShares");
  const vendors = useRows("vendors");
  const bookings = useRows("bookings");
  const timeline = useRows("timeline");
  const tasks = useRows("tasks");
  const documents = useRows("documents");
  const budgetLines = useRows("budgetLines");
  const payments = useRows("payments");
  const linePayments = useRows("linePayments");
  const guests = useRows("guests");
  const clients = useRows("clients");
  const emails = useRows("emails");

  const share = resolvePortalShare(shares, weddings, token, ws.plan);
  const wedding = share ? weddings.find((w) => w.id === share.weddingId) ?? null : null;
  const write = useCoupleWrite(wedding?.id ?? null);
  if (!share || !wedding) return <ClosedPortal reason="missing" />;

  const view = projectCouplePortal({
    share,
    wedding,
    workspaceName: ws.name,
    vendors,
    bookings,
    timeline,
    tasks,
    documents,
    budgetLines,
    payments,
    linePayments,
    guests,
    clients,
    emails,
  });

  if (view.closed) return <ClosedPortal reason="off" />;
  return (
    <CouplePortalView
      view={view}
      weddingId={wedding.id}
      actions={{
        busy: write.isPending,
        onTaskDone: (taskId, done) => write.mutate({ kind: "taskDone", taskId, done }),
        onTaskNote: (taskId, note) => write.mutate({ kind: "taskNote", taskId, note }),
        onApproval: (table, id, decision, comment) => write.mutate({ kind: "approval", table, id, decision, comment }),
        onPayment: (budgetLineId, amount, paidOn, memo) =>
          write.mutate({ kind: "linePayment", budgetLineId, amount, paidOn, memo }),
      }}
    />
  );
}
