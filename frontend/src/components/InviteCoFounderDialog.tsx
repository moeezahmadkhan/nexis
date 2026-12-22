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
import { Input } from "@/components/ui/input";
import { dealService } from "@/services/dealService";
import { toast } from "sonner";
import { Loader2, UserPlus } from "lucide-react";

interface InviteCoFounderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dealId: string;
  onSuccess?: () => void;
}

export function InviteCoFounderDialog({ open, onOpenChange, dealId, onSuccess }: InviteCoFounderDialogProps) {
  const [loading, setLoading] = useState(false);
  const [formData, setFormData] = useState({
    firstName: "",
    lastName: "",
    email: "",
    role: "",
  });

  const handleSubmit = async () => {
    if (!formData.email.trim()) {
      toast.error("Please enter an email address");
      return;
    }

    try {
      setLoading(true);
      const updatedDeal = await dealService.updateDeal(dealId, {
        team: [{
          first_name: formData.firstName.trim() || null,
          last_name: formData.lastName.trim() || null,
          email: formData.email.trim(),
          role: formData.role.trim() || null,
          founder: true,
        }]
      });
      
      const invitee = updatedDeal.team.find(m => m.email.toLowerCase() === formData.email.trim().toLowerCase());
      if (invitee?.is_registered) {
        toast.success(`${formData.firstName || 'Co-founder'} is already a registered user. They have been added to the team and notified.`);
      } else {
        toast.success(`Invitation email sent to ${formData.firstName || 'co-founder'}.`);
      }
      setFormData({ firstName: "", lastName: "", email: "", role: "" });
      onOpenChange(false);
      if (onSuccess) onSuccess();
    } catch (e: any) {
      toast.error(e?.message || "Failed to send invitation");
    } finally {
      setLoading(false);
    }
  };

  const updateField = (field: keyof typeof formData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>Invite Co-founder</DialogTitle>
          <DialogDescription>
            Add a co-founder to your team. They will receive an email invitation to join the platform.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">First Name</label>
              <Input
                placeholder="Jane"
                value={formData.firstName}
                onChange={(e) => updateField("firstName", e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Last Name</label>
              <Input
                placeholder="Doe"
                value={formData.lastName}
                onChange={(e) => updateField("lastName", e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Email</label>
            <Input
              type="email"
              placeholder="jane@example.com"
              value={formData.email}
              onChange={(e) => updateField("email", e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Role</label>
            <Input
              placeholder="e.g. COO"
              value={formData.role}
              onChange={(e) => updateField("role", e.target.value)}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={loading}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}
            Invite
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
