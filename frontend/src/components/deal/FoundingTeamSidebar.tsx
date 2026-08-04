import { useState } from "react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Loader2, ShieldCheck, Plus, Pencil, X, Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { dealService } from "@/services/dealService";
import { investorDealService } from "@/services/investorDealService";
import { InviteCoFounderDialog } from "@/components/InviteCoFounderDialog";
import { BuildConnectionDialog } from "@/components/BuildConnectionDialog";

type TeamMember = {
  id: string;
  first_name?: string | null;
  last_name?: string | null;
  role?: string | null;
  founder?: boolean | null;
  access_role?: "editor" | "viewer";
  is_registered?: boolean;
  linkedin_url?: string | null;
};

type InvestorNote = { investor_name: string; note: string };

type Props = {
  teamMembers: TeamMember[];
  isFounderOfThisDeal: boolean;
  isInvestor?: boolean;
  companyName?: string | null;
  canTransferEditor?: boolean;
  canWriteNote?: boolean;
  initialNote?: string | null;
  investorDealId?: string | null;
  investorUserId?: string | null;
  investorNotes?: InvestorNote[];
  dealId: string;
  onRefresh?: () => Promise<void> | void;
};

// Static classes so Tailwind JIT always includes them
// Avatar colours are categorical identity, not theme semantics, so they stay
// fixed. Each is dark enough for white text in either theme — a theme token
// would not be, since `primary` is ink in light and cream in dark.
const AVATAR_BG = ["bg-teal-700", "bg-violet-600", "bg-amber-600"] as const;

const OPEN_POSITION_TITLES = [
  "VP Sales",
  "CTO",
  "CFO",
  "Head of Product",
  "CMO",
  "COO",
] as const;

const MAX_SLOTS = 4;

const initials = (first?: string | null, last?: string | null) => {
  const f = (first ?? "").trim().charAt(0).toUpperCase();
  const l = (last ?? "").trim().charAt(0).toUpperCase();
  return f + l || "?";
};

const displayName = (first?: string | null, last?: string | null) =>
  [(first ?? "").trim(), (last ?? "").trim()].filter(Boolean).join(" ") ||
  "Team member";

export function FoundingTeamSidebar({
  teamMembers,
  isFounderOfThisDeal,
  isInvestor = false,
  companyName = null,
  canTransferEditor = false,
  canWriteNote = false,
  initialNote = null,
  investorDealId = null,
  investorUserId = null,
  investorNotes = [],
  dealId,
  onRefresh,
}: Props) {
  const [inviteOpen, setInviteOpen] = useState(false);
  const [connectionOpen, setConnectionOpen] = useState(false);
  const [transferringId, setTransferringId] = useState<string | null>(null);
  const [note, setNote] = useState(initialNote ?? "");
  const [noteDraft, setNoteDraft] = useState("");
  const [editingNote, setEditingNote] = useState(false);
  const [savingNote, setSavingNote] = useState(false);

  const beginEditNote = () => {
    setNoteDraft(note);
    setEditingNote(true);
  };
  const cancelNote = () => {
    setNoteDraft("");
    setEditingNote(false);
  };
  const saveNote = async () => {
    if (!investorUserId || !investorDealId) {
      setNote(noteDraft);
      setEditingNote(false);
      return;
    }
    setSavingNote(true);
    try {
      await investorDealService.saveInvestorNote(
        investorUserId,
        investorDealId,
        noteDraft || null,
      );
      setNote(noteDraft);
      setEditingNote(false);
    } catch {
      toast.error("Failed to save note.");
    } finally {
      setSavingNote(false);
    }
  };

  const founders = teamMembers.filter((m) => m.founder);
  const displayed = founders.length > 0 ? founders : teamMembers.slice(0, 4);

  const assignEditor = async (personId: string) => {
    setTransferringId(personId);
    try {
      await dealService.updateDeal(dealId, {
        team: [{ id: personId, founder: true, access_role: "editor" }],
      });
      toast.success("Editor access transferred.");
      await onRefresh?.();
    } catch (e: any) {
      toast.error(e?.message || "Failed to transfer editor access.");
    } finally {
      setTransferringId(null);
    }
  };

  return (
    <div className="space-y-3">
      {/* Team card */}
      <Card className="rounded-2xl border border-border overflow-hidden">
        <div className="px-4 py-2.5 border-b border-border bg-muted/20">
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
            Founders
          </span>
        </div>

        <div className="divide-y divide-border/40">
          {/* Real founder slots */}
          {displayed.map((m, i) => {
            const isEditor = m.access_role === "editor";
            const avatarCls = `h-9 w-9 rounded-xl ${AVATAR_BG[i % AVATAR_BG.length]} flex items-center justify-center text-[11px] font-bold text-white flex-shrink-0`;

            const avatar = m.linkedin_url ? (
              <a
                href={m.linkedin_url}
                target="_blank"
                rel="noopener noreferrer"
                className={cn(avatarCls, "hover:opacity-75 transition-opacity")}
              >
                {initials(m.first_name, m.last_name)}
              </a>
            ) : (
              <div className={avatarCls}>
                {initials(m.first_name, m.last_name)}
              </div>
            );

            return (
              <div key={m.id} className="flex items-start gap-3 px-4 py-3.5">
                <div className="mt-0.5 flex-shrink-0">{avatar}</div>

                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="text-sm font-semibold leading-tight truncate">
                      {displayName(m.first_name, m.last_name)}
                    </span>
                    {isEditor && (
                      <ShieldCheck className="h-3.5 w-3.5 text-blue-400 flex-shrink-0" />
                    )}
                  </div>

                  {m.role && (
                    <div className="text-xs text-muted-foreground leading-none">
                      {m.role}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant="outline"
                      className={cn(
                        "text-[10px] px-1.5 py-0 h-4",
                        isEditor
                          ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                          : "bg-muted/50 text-muted-foreground border-border",
                      )}
                    >
                      {isEditor ? "Editor" : "Viewer"}
                    </Badge>

                    {m.is_registered && (
                      <Badge
                        variant="outline"
                        className="text-[10px] px-1.5 py-0 h-4 bg-badge-bg text-badge-text border-badge-text/30"
                      >
                        Active
                      </Badge>
                    )}

                    {canTransferEditor && !isEditor && (
                      <button
                        disabled={transferringId === m.id}
                        onClick={() => assignEditor(m.id)}
                        className="inline-flex items-center gap-0.5 text-[10px] font-medium text-tag-text/70 hover:text-tag-text disabled:opacity-50 transition-colors ml-0.5"
                      >
                        {transferringId === m.id ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          "→ Make Editor"
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {/* Open position placeholder slots */}
          {displayed.length === 0 && (
            <div className="px-4 py-5 text-sm text-muted-foreground text-center">
              No team members added yet.
            </div>
          )}
          {isFounderOfThisDeal &&
            Array.from({
              length: Math.max(0, MAX_SLOTS - displayed.length),
            }).map((_, idx) => {
              const title =
                OPEN_POSITION_TITLES[displayed.length + idx] ?? "Open Position";
              return (
                <div
                  key={`placeholder-${idx}`}
                  className="flex items-center gap-3 px-4 py-3.5"
                >
                  <div className="h-9 w-9 rounded-xl border-2 border-dashed border-border/60 flex items-center justify-center flex-shrink-0">
                    <Plus className="h-4 w-4 text-muted-foreground/50" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-muted-foreground/80">
                      {title}
                    </div>
                    <div className="text-xs text-muted-foreground/50">
                      Open Position
                    </div>
                  </div>
                </div>
              );
            })}
        </div>

        {/* Invite co-founders — founders only */}
        {isFounderOfThisDeal && (
          <div className="px-4 py-3 border-t border-border">
            <Button
              className="w-full h-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
              onClick={() => setInviteOpen(true)}
            >
              + Invite co-founders
            </Button>
          </div>
        )}
      </Card>

      {isFounderOfThisDeal && (
        <InviteCoFounderDialog
          open={inviteOpen}
          onOpenChange={setInviteOpen}
          dealId={dealId}
        />
      )}

      {/* Build connection — investor view only */}
      {!isFounderOfThisDeal && isInvestor && (
        <>
          <Button
            className="w-full h-10 rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground font-bold"
            onClick={() => setConnectionOpen(true)}
          >
            Build Connection
          </Button>
          <BuildConnectionDialog
            open={connectionOpen}
            onOpenChange={setConnectionOpen}
            companyName={companyName}
          />
        </>
      )}
    </div>
  );
}
