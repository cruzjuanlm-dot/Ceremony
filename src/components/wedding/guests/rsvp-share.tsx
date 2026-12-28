import { useRef } from "react";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";

import { Button } from "@libretto-ui/button";
import { Input } from "@libretto-ui/input";
import { Label } from "@libretto-ui/label";

import { Panel } from "~/components/kit";
import { rsvpPath } from "~/lib/rsvp";

/** Copyable guest RSVP link. Demo mode: the page reads this browser's saved wedding. */
export function GuestRsvpShare({ weddingId }: { weddingId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const url = `${origin}${rsvpPath(weddingId)}`;

  async function copy() {
    const value = inputRef.current?.value || url;
    try {
      await navigator.clipboard.writeText(value);
      toast.success("Guest RSVP link copied");
    } catch {
      inputRef.current?.focus();
      inputRef.current?.select();
      toast.error("Copy the link from the field");
    }
  }

  return (
    <Panel title="Guest RSVP link" subtitle="Guests look up their household and reply. Nothing is emailed from here.">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Label htmlFor={`rsvp-link-${weddingId}`} className="sr-only">
          Guest RSVP link
        </Label>
        <Input
          ref={inputRef}
          id={`rsvp-link-${weddingId}`}
          readOnly
          value={url}
          spellCheck={false}
          onFocus={(event) => event.currentTarget.select()}
          className="h-11 min-w-0 flex-1"
        />
        <div className="flex gap-2">
          <Button type="button" className="min-h-11 flex-1 sm:flex-none" onClick={() => void copy()}>
            Copy link
          </Button>
          <Button asChild variant="outline" className="min-h-11 flex-1 sm:flex-none">
            <Link to="/rsvp/$weddingId" params={{ weddingId }} target="_blank" rel="noreferrer">
              Open
            </Link>
          </Button>
        </div>
      </div>
    </Panel>
  );
}
