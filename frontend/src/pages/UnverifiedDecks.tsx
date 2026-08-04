// src/pages/UnverifiedDecks.tsx
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import {
  getUnverifiedForFounder,
  getUnverifiedForInvestor,
  UnverifiedDeckDto,
  sendInviteToFounder,
  reinviteFounder,
  deletePitchDeck,
} from "@/services/pitchDeckService";
import { dealService } from "@/services/dealService";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Eye, Send, Trash2, RefreshCw } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { BRAND } from "@/config/brand";

// --- Small helpers (no dependency)
// relative time like "12m ago", fallback to locale date/time
const formatWhen = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const diffMs = Date.now() - d.getTime();
  const abs = Math.abs(diffMs);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const mins = Math.round(abs / 60000);
  if (mins < 60) return rtf.format(-Math.sign(diffMs) * mins, "minute");
  const hours = Math.round(mins / 60);
  if (hours < 24) return rtf.format(-Math.sign(diffMs) * hours, "hour");
  const days = Math.round(hours / 24);
  if (days <= 7) return rtf.format(-Math.sign(diffMs) * days, "day");
  return d.toLocaleString();
};

const statusBadge = (state?: string) => {
  if (!state) return <Badge variant="secondary">pending</Badge>;
  const s = state.toLowerCase();
  if (s === "delivered") return <Badge className="bg-badge-bg text-badge-text border border-badge-text/20">delivered</Badge>;
  if (s === "bounced") return <Badge className="bg-destructive-bg text-destructive">bounced</Badge>;
  if (s === "deferred") return <Badge className="bg-amber-bg text-amber">deferred</Badge>;
  return <Badge variant="secondary">{s}</Badge>;
};

const acceptedBadge = () => (
  <Badge className="bg-badge-bg text-badge-text border border-badge-text/20">accepted</Badge>
);

const UnverifiedDecks = () => {
  const { roleTags } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<UnverifiedDeckDto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [resendingId, setResendingId] = useState<string | null>(null); // dealReferrer.id in-flight

  const isFounder = !!roleTags.isFounder;
  const isInvestor = !!roleTags.isInvestor;
  const isConnector = !!roleTags.isConnector;

  const isThirdParty = isInvestor || isConnector;

  const [editInviteOpen, setEditInviteOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<UnverifiedDeckDto | null>(null);
  const [formEmail, setFormEmail] = useState("");
  const [formFirst, setFormFirst] = useState("");
  const [formLast, setFormLast] = useState("");

  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deckToDelete, setDeckToDelete] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const [updateDeckTarget, setUpdateDeckTarget] = useState<string | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [updateProgress, setUpdateProgress] = useState(0);

  const fileInputRef = useMemo(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.ppt,.pptx';
    return input;
  }, []);


  // open dialog helper
  const openInviteDialog = (d: UnverifiedDeckDto) => {
    setEditTarget(d);
    const first = (d as any)?.referrer?.founder_first_name || "";
    const last = (d as any)?.referrer?.founder_last_name || "";
    const email = (d as any)?.referrer?.founder_email || "";
    setFormFirst(first);
    setFormLast(last);
    setFormEmail(email);
    setEditInviteOpen(true);
  };

  const onSubmitInvite = async () => {
    if (!editTarget) return;

    const refId = (editTarget as any)?.referrer?.id as string | undefined;
    const deckId = editTarget.deck.id;
    const email = formEmail.trim();
    const first = formFirst.trim();
    const last = formLast.trim();

    if (!email) {
      toast({
        title: "Email required",
        description: "Please enter the founder’s email.",
        variant: "destructive",
      });
      return;
    }

    try {
      setResendingId(refId ?? "__new__");

      if (refId) {
        // ✅ Re-invite existing referrer
        await reinviteFounder({
          deckId,
          dealReferrerId: refId,
          email,
          first_name: first || undefined,
          last_name: last || undefined,
        });
        toast({ title: "Invite updated", description: "Founder has been re-invited." });
      } else {
        // ✅ First-time invite
        const res = await sendInviteToFounder({
          deckId,
          founderEmail: email,
          founderFirstName: first || undefined,
          founderLastName: last || undefined,
          deckFilename: editTarget.deck.filename,
          // investorName / startupName if you have them available
        });

        if (res.status === "pending_parsing") {
          toast({
            title: "Invite queued",
            description:
              "We’ll send the invite automatically once the deck has finished processing.",
          });
        } else if (res.status === "automatically_accepted") {
          toast({
            title: `Founder already on ${BRAND.name}`,
            description:
              "This founder already has an account. They have been linked to this deck and notified via email.",
          });
        } else {
          // "ok"
          toast({
            title: "Invite sent",
            description: "Founder has been invited.",
          });
        }
      }

      setEditInviteOpen(false);
      setEditTarget(null);
      await load();
    } catch (err: any) {
      toast({
        title: "Failed to send",
        description: err?.message || "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setResendingId(null);
    }
  };

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      let data: UnverifiedDeckDto[] = [];
      if (isFounder) data = await getUnverifiedForFounder();
      else if (isThirdParty) data = await getUnverifiedForInvestor();
      setRows(data);
    } catch (err: any) {
      setError(err?.message || "Failed to load deals pending verification");
    } finally {
      setLoading(false);
    }
  };

  const onDeleteConfirm = async () => {
    if (!deckToDelete) return;
    try {
      setIsDeleting(true);
      await dealService.deletePitchDeck(deckToDelete);
      toast({ title: "Deck deleted", description: "The pitch deck has been removed." });
      setDeleteConfirmOpen(false);
      setDeckToDelete(null);
      await load();
    } catch (err: any) {
      toast({
        title: "Failed to delete",
        description: err?.message || "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const onUpdateClick = (deckId: string) => {
    setUpdateDeckTarget(deckId);
    fileInputRef.onchange = async (e: any) => {
      const file = e.target.files?.[0];
      if (!file) {
        setUpdateDeckTarget(null);
        return;
      }

      try {
        setIsUpdating(true);
        setUpdateProgress(0);
        await dealService.updatePitchDeckResumable(deckId, file, {
          onProgress: ({ pct }) => setUpdateProgress(pct),
        });
        toast({ title: "Deck updated", description: "The pitch deck has been replaced and is being re-processed." });
        await load();
      } catch (err: any) {
        toast({
          title: "Update failed",
          description: err?.message || "Something went wrong",
          variant: "destructive",
        });
      } finally {
        setIsUpdating(false);
        setUpdateDeckTarget(null);
        setUpdateProgress(0);
        // Clear input
        e.target.value = '';
      }
    };
    fileInputRef.click();
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFounder, isThirdParty]);

  const onVerifyClick = (deck: UnverifiedDeckDto) => {
    // Founders can verify → navigate to deal creation
    if (deck.deal) {
      navigate(`/deals/${deck.deal.id}`, { state: { viaUnverified: true, invited: !!deck.referrer, invitedBy: (deck as any)?.referrer?.investor_name } });
    } else {
      navigate(`/deals/new?deckId=${deck.deck.id}`, { state: { viaUnverified: true, invited: !!deck.referrer, invitedBy: (deck as any)?.referrer?.investor_name } });
    }
  };

  // INVESTOR ONLY: re-send
  const onResendClick = async (d: UnverifiedDeckDto) => {
    const dealReferrerId = (d as any)?.referrer?.id as string | undefined;
    if (!dealReferrerId) {
      toast({
        title: "Cannot resend",
        description: "Missing deal referrer id.",
        variant: "destructive",
      });
      return;
    }
    try {
      setResendingId(dealReferrerId);
      await reinviteFounder({
        deckId: d.deck.id,
        dealReferrerId,
      });
      toast({ title: "Invite re-sent", description: "Founder has been notified." });
      await load(); // refresh invite timestamp/status
    } catch (err: any) {
      toast({
        title: "Failed to re-send",
        description: err?.message || "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setResendingId(null);
    }
  };

  // Nice empty states
  const headerSubtitle = useMemo(
    () =>
      isFounder
        ? "Verify and connect your uploaded or invited decks"
        : "View pending founder verifications",
    [isFounder, isThirdParty]
  );

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold">Unverified Startups</h1>
        <p className="text-muted-foreground">{headerSubtitle}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {rows.length} {rows.length === 1 ? "Deck" : "Decks"}
          </CardTitle>
        </CardHeader>

        <CardContent>
          {loading ? (
            <div className="py-10 text-center">Loading…</div>
          ) : error ? (
            <div className="py-10 text-center text-destructive">{error}</div>
          ) : rows.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground">
              No Pending Deals for Verification
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Filename</TableHead>
                  <TableHead>Status</TableHead>

                  {isFounder ? (
                    <>
                      <TableHead>Deal</TableHead>
                      <TableHead>Referrer</TableHead>
                    </>
                  ) : (
                    <TableHead>Founder Invite</TableHead>
                  )}

                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>

              <TableBody>
                {rows.map((d) => {
                  // common fields (safe access)
                  const ref = (d as any)?.referrer;
                  const hasRef = !!ref?.id;
                  const first = ref?.founder_first_name as string | undefined;
                  const last = ref?.founder_last_name as string | undefined;
                  const email = ref?.founder_email as string | undefined;
                  const invitedAt = ref?.invited_at as string | undefined;
                  const emailState = ref?.last_email_delivery_state as string | undefined;
                  const founderUserId = ref?.founder_user_id as string | undefined;
                  const isAccepted = !!founderUserId;
                  const hasInviteToken = !!ref?.invited_at;
                  const displayName = [first, last].filter(Boolean).join(" ");

                  return (
                    <TableRow key={d.deck.id}>
                      <TableCell className="font-medium">{d.deck.filename}</TableCell>
                      <TableCell className="capitalize">{d.deck.status}</TableCell>

                      {isFounder ? (
                        <>
                          <TableCell>{d.deal ? d.deal.id : "—"}</TableCell>
                          <TableCell>{email ?? "—"}</TableCell>
                        </>
                      ) : (
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2">
                              {/* Only show a person label when a referrer exists */}
                              {hasRef && (displayName || email) && (
                                <>
                                  <span className="font-medium">{displayName || email}</span>
                                  {displayName && email && (
                                    <span className="text-xs text-muted-foreground">
                                      ({email})
                                    </span>
                                  )}
                                </>
                              )}

                              {/* Status badge (accepted / pending / delivered / bounced / …) */}
                              {isAccepted ? (
                                acceptedBadge()
                              ) : hasInviteToken ? (
                                statusBadge(emailState)
                              ) : (
                                <Badge variant="secondary">pending (not emailed yet)</Badge>
                              )}
                            </div>

                            {/* Only show "Invited …" when we truly have a timestamp */}
                            {!isAccepted && invitedAt && (
                              <div className="text-xs text-muted-foreground">
                                Invited {formatWhen(invitedAt)}
                              </div>
                            )}
                          </div>
                        </TableCell>
                      )}

                      <TableCell className="text-right space-x-2">
                        {isFounder ? (
                          <>
                            <Button size="sm" onClick={() => onVerifyClick(d)}>
                              <Eye className="h-4 w-4 mr-1" /> Verify
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => onUpdateClick(d.deck.id)}
                              disabled={isUpdating && updateDeckTarget === d.deck.id}
                            >
                              <RefreshCw className={`h-4 w-4 mr-1 ${isUpdating && updateDeckTarget === d.deck.id ? 'animate-spin' : ''}`} />
                              {isUpdating && updateDeckTarget === d.deck.id ? `${updateProgress}%` : 'Update'}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive hover:bg-destructive-bg"
                              onClick={() => {
                                setDeckToDelete(d.deck.id);
                                setDeleteConfirmOpen(true);
                              }}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </>
                        ) : isAccepted ? (
                          // No actions once accepted
                          <span className="text-xs text-muted-foreground">—</span>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => openInviteDialog(d)}
                            disabled={resendingId === ref?.id}
                            title={hasRef ? "Remind founder or change founder email" : "Invite founder"}
                          >
                            <Send className="h-4 w-4 mr-1" />
                            {resendingId === ref?.id
                              ? "Sending…"
                              : hasRef
                                ? "Remind / Change"
                                : "Invite"}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={editInviteOpen} onOpenChange={setEditInviteOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{(editTarget as any)?.referrer?.id ? "Remind or change founder" : "Invite founder"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-3">
            <div className="text-sm text-muted-foreground">
              {(editTarget as any)?.referrer?.id
                ? "This deck already has a pending founder invite. Send a reminder to the same founder or intentionally change the founder email."
                : "Send the first founder invite for this deck."}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">First name</Label>
                <Input value={formFirst} onChange={(e) => setFormFirst(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Last name</Label>
                <Input value={formLast} onChange={(e) => setFormLast(e.target.value)} />
              </div>
            </div>

            <div>
              <Label className="text-xs">Email</Label>
              <Input
                type="email"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                placeholder="founder@startup.com"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <Button variant="outline" onClick={() => setEditInviteOpen(false)}>Cancel</Button>
              <Button onClick={onSubmitInvite} disabled={!formEmail || !!resendingId}>
                {resendingId ? "Sending…" : ((editTarget as any)?.referrer?.id ? "Send reminder" : "Send invite")}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this pitch deck. If a deal was already created from it, the deal will remain but its connection to this deck may be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive hover:bg-destructive"
              onClick={(e) => {
                e.preventDefault();
                onDeleteConfirm();
              }}
              disabled={isDeleting}
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

    </div>
  );
};

export default UnverifiedDecks;
