import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";

type FounderShareDialogProps = {
  open: boolean;
  investorName?: string;
  loading?: boolean;              // disables selection while submitting
  defaultAlsoRecommend?: boolean; // preselected value
  onCancel: () => void;           // called when user dismisses via X / overlay
  onConfirm: (opts: { recommendToOthers: boolean }) => void; // called immediately on select
};

const FounderShareDialog: React.FC<FounderShareDialogProps> = ({
  open,
  investorName,
  loading = false,
  defaultAlsoRecommend = false,
  onCancel,
  onConfirm,
}) => {
  const invitingCopy = investorName?.trim() || "the investor who invited you";
  const [alsoRecommend, setAlsoRecommend] = React.useState<boolean>(
    !!defaultAlsoRecommend
  );

  React.useEffect(() => {
    setAlsoRecommend(!!defaultAlsoRecommend);
  }, [defaultAlsoRecommend]);

  const select = (val: boolean) => {
    if (loading) return;
    setAlsoRecommend(val);
    onConfirm({ recommendToOthers: val }); // parent should close the dialog by toggling `open`
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && !loading && onCancel()}>
      <DialogContent
        className="max-w-md sm:max-w-lg"
        // keep content a touch denser
      >
        <DialogHeader className="space-y-1.5">
          <DialogTitle>Open to funding from other investors?</DialogTitle>
          <DialogDescription asChild>
            <div className="space-y-2">
              <p>
                Your startup will be visible to <b>{invitingCopy}</b>.
              </p>
              <p className="text-foreground">
                Do you want your startup to be found by other investors?
              </p>
            </div>
          </DialogDescription>
        </DialogHeader>

        {/* Content block with segmented Yes/No */}
        <div className="mt-2 rounded-lg border bg-muted/30 p-2 sm:p-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <span className="text-sm font-medium">
              Recommend to other investors
            </span>

            <div
              role="group"
              aria-label="Recommend to other investors"
              className="inline-flex rounded-md border bg-background p-1"
            >
              <Button
                type="button"
                variant={alsoRecommend ? "default" : "ghost"}
                className="px-4"
                aria-pressed={alsoRecommend}
                disabled={loading}
                onClick={() => select(true)}
              >
                {loading && alsoRecommend ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                Yes
              </Button>
              <Button
                type="button"
                variant={!alsoRecommend ? "default" : "ghost"}
                className="px-4"
                aria-pressed={!alsoRecommend}
                disabled={loading}
                onClick={() => select(false)}
              >
                {loading && !alsoRecommend ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : null}
                No
              </Button>
            </div>
          </div>
        </div>

      </DialogContent>
    </Dialog>
  );
};

export default FounderShareDialog;
