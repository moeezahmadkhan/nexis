import * as React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { sectorService, SuggestSectorResponse } from "@/services/sectorService";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pitchDeckId?: string | null;
  // When ML maps to an existing sector, call this so parent can set it
  onMapped: (sector: { denormalized_name: string; name: string }) => void;
};

export default function SectorSuggestDialog({ open, onOpenChange, pitchDeckId, onMapped }: Props) {
  const [value, setValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const { toast } = useToast();

  const onSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const name = value.trim();
    if (!name) return;

    try {
      setBusy(true);
      const res: SuggestSectorResponse = await sectorService.suggest({
        name,
        pitch_deck_id: pitchDeckId || undefined,
      });

      // 1) ML says "reject" (e.g., profanity, unsafe, etc.)
      if (res.decision === "rejected_by_ml") {
        toast({
          title: "Please select an appropriate sector",
          description: res.reason || "That input doesn’t look right.",
          variant: "destructive",
        });
        return; // keep dialog open so they can try again
      }

      // 2) ML maps to an existing sector → set it immediately
      if (res.decision === "mapped_to_existing") {
        toast({
          title: "We found a match",
          description: `“${name}” maps to existing sector “${res.sector.name}”.`,
        });
        onMapped({
          denormalized_name: res.sector.denormalized_name,
          name: res.sector.name,
        });
        onOpenChange(false);
        return;
      }

      // 3) ML queues for review → inform the user
      if (res.decision === "queued_for_review") {
        toast({
          title: "Thanks for the suggestion!",
          description:
            "We’ve forwarded it to our team. Once approved, your pitch deck’s sector will be updated automatically.",
        });
        onOpenChange(false);
        return;
      }

      // Fallback (shouldn’t happen)
      toast({ title: "Unknown response", variant: "destructive" });
    } catch (err: any) {
      toast({
        title: "Could not submit suggestion",
        description: err?.message || "Please try again.",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <form onSubmit={onSubmit}>
          <DialogHeader>
            <DialogTitle>Suggest a new sector</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Type your sector</label>
            <Input
              placeholder="e.g. 'Creator Economy'"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
              disabled={busy}
            />
            <p className="text-xs text-muted-foreground">
              If your suggestion already exists we’ll map you to it. Inappropriate suggestions will be rejected.
            </p>
          </div>
          <DialogFooter className="mt-4">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={!value.trim() || busy}>
              {busy ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting…</>) : "Submit"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
