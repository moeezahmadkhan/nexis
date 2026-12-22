import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Loader2, Handshake } from "lucide-react";

interface BuildConnectionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  companyName?: string | null;
}

export function BuildConnectionDialog({ open, onOpenChange, companyName }: BuildConnectionDialogProps) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  const handleSubmit = async () => {
    if (!message.trim()) {
      toast.error("Please write a short intro message");
      return;
    }

    try {
      setLoading(true);
      // TODO: wire up backend intro request endpoint
      await new Promise((r) => setTimeout(r, 400));
      toast.success(`Intro request sent${companyName ? ` to ${companyName}` : ""}.`);
      setMessage("");
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message || "Failed to send intro request");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Build Connection</DialogTitle>
          <DialogDescription>
            Send a short intro to the founding team{companyName ? ` at ${companyName}` : ""}. They’ll see your profile alongside this message.
          </DialogDescription>
        </DialogHeader>
        <div className="py-2">
          <label className="text-sm font-medium">Your message</label>
          <Textarea
            className="mt-2 min-h-[120px]"
            placeholder="Hi — I lead investments at … I'd love to learn more about what you're building."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Handshake className="mr-2 h-4 w-4" />}
            Send intro
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
