import { useMemo, useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";

import { DealScoreWidget } from "@/components/DealScoreWidget";
import {
  ArrowLeft,
  Pencil,
  Share2,
  Mail,
  MessageCircle,
  UserPlus,
  Building2,
  Star,
  Globe,
  MapPin,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { dealService } from "@/services/dealService";
import {
  investorDealService,
  PipelineStageApi,
  PipelineStageLabel,
} from "@/services/investorDealService";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { HeaderRoundMap } from "@/services/dealService";
import { ConnectDialog } from "@/components/ConnectDialog";
import { InviteCoFounderDialog } from "@/components/InviteCoFounderDialog";

type RoleTags = {
  isFounder?: boolean;
  isInvestor?: boolean;
  isConnector?: boolean;
  isStartup?: boolean;
};

type Props = {
  myPipelineId: string | null;
  canEdit: boolean;
  onEditClick: () => void;
  companyName: string;
  oneLiner?: string | null;

  // PIPELINE / META
  founder_is_fundraising?: boolean | null;

  // HEADER TAG ROWS
  sectorLabel?: string | null;
  stageDisplay: string; // stage chip in the first (primary) tag row
  regionCountry: string; // Country + Region chip in the first (primary) tag row
  numberEmployees?: string | null; // shown as "Team: <n>" in the first (primary) tag row
  tags?: string[]; // keyword tags (second row; white chips)

  // Links
  website?: string | null;
  linkedin?: string | null;

  // ROUNDS (✅ new compact API)
  currentRound?: HeaderRoundMap | null;
  lastRound?: HeaderRoundMap | null;

  // (Optional) explicit flag; if omitted we infer from founder_is_fundraising
  isCurrentlyRaising?: boolean | null;

  // REVENUE
  annualRevenueDisplay: string;
  isPreProduct?: boolean | null; // used for Pre/Post-product tag
  isRevenueGenerating?: boolean | null; // if omitted, inferred from annualRevenueDisplay

  // DEAL / USER
  dealId: string;
  userId?: string | null;
  roleTags?: RoleTags;
  isFounderOfThisDeal?: boolean;
  isStartupOwnerOfThisDeal?: boolean;

  // PIPELINE state/edit
  isInMyPipeline?: boolean | null;
  myPipelineStage?: string | null;
  dealDiligenceStage?: string | null;
  dealStageEditable?: string | null;
  onSavePipelineStage?: (next: string | null) => Promise<void>;
  onSaveDealStage?: (next: string | null) => Promise<void>;

  // SCORE WIDGET
  emphasizeAddButton?: boolean; // forwarded to DealScoreWidget to emphasize "Add score"
  scoreRefresh?: number;

  isVerified?: boolean;
  openToRecommendations?: boolean;
  onViewCompleteness?: () => void;
};

export const PIPELINE_STAGE_LABELS = [
  "New Deal",
  "In Review",
  "In Diligence",
  "Funding/Investment",
  "Closed",
  "Dropped",
] as const;

export const shareOPTS = PIPELINE_STAGE_LABELS.map((s) => ({
  label: s,
  value: s,
}));

const normalizeUrl = (raw?: string | null) => {
  if (!raw) return null;
  let u = raw.trim();
  if (!u) return null;
  // if it already starts with http:// or https:// keep it
  if (/^https?:\/\//i.test(u)) return u;
  // otherwise treat it as a domain and add https://
  return `https://${u.replace(/^\/+/, "")}`;
};

export function normalizePipelineStage(
  raw?: string | null,
): PipelineStageLabel | null {
  if (!raw) return null;
  const s = String(raw).trim();

  // loosened mappings (db enums, legacy values, different casings)
  const map: Record<string, PipelineStageLabel> = {
    "new deal": "New Deal",
    new_deal: "New Deal",
    newdeal: "New Deal",

    "in review": "In Review",
    in_review: "In Review",
    review: "In Review",

    "in diligence": "In Diligence",
    in_diligence: "In Diligence",
    diligence: "In Diligence",
    due_diligence: "In Diligence",

    "funding/investment": "Funding/Investment",
    funding: "Funding/Investment",
    investment: "Funding/Investment",

    closed: "Closed",
    won: "Closed",

    dropped: "Dropped",
    lost: "Dropped",
    rejected: "Dropped",
  };

  const key = s
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[^a-z/ ]/g, "_");
  if (map[key]) return map[key];

  // If already matches our labels, keep it
  const exact = PIPELINE_STAGE_LABELS.find(
    (l) => l.toLowerCase() === s.toLowerCase(),
  );
  return (exact as PipelineStageLabel) ?? null;
}

const LineOrPlaceholder = ({
  text,
  placeholder,
  className = "",
}: {
  text?: string | null;
  placeholder: string;
  className?: string;
}) => (
  <div className={className + " leading-snug"}>
    {text && text.trim() ? (
      <span className="text-foreground">{text}</span>
    ) : (
      <span className="text-muted-foreground">{placeholder}</span>
    )}
  </div>
);

export default function DealHeaderSection(props: Props) {
  const {
    canEdit,
    myPipelineId,
    onEditClick,
    companyName,
    oneLiner,
    sectorLabel,
    numberEmployees,
    tags = [],
    stageDisplay,
    regionCountry,
    website,
    linkedin,
    founder_is_fundraising,
    isCurrentlyRaising,
    annualRevenueDisplay,
    isPreProduct,
    isRevenueGenerating,
    dealId,
    userId,
    roleTags,
    isFounderOfThisDeal = false,
    isStartupOwnerOfThisDeal = false,
    dealStageEditable,
    isInMyPipeline,
    myPipelineStage,
    onSaveDealStage,
    emphasizeAddButton = true,
    scoreRefresh = 0,
    isVerified = false,
    openToRecommendations = false,
    onViewCompleteness,
  } = props;

  const isFounderHere = !!isFounderOfThisDeal;
  const isInvestor = !!roleTags?.isInvestor;
  const isConnector = !!roleTags?.isConnector;
  const isStartup = !!roleTags?.isStartup;

  const [inPipeline, setInPipeline] = useState(!!isInMyPipeline);

  const [showStageDialog, setShowStageDialog] = useState(false);
  const [showConnectDialog, setShowConnectDialog] = useState(false);
  const [showShareInvestorDialog, setShowShareInvestorDialog] = useState(false);
  const [showInviteCoFounderDialog, setShowInviteCoFounderDialog] =
    useState(false);
  const [selectedStage, setSelectedStage] = useState<PipelineStageLabel | null>(
    null,
  );
  const [reason, setReason] = useState("");
  const [updatingStage, setUpdatingStage] = useState(false);

  const showEdit = canEdit && !isInvestor;
  const showInvite =
    !isInvestor && (isFounderHere || (!isStartup && isConnector));
  // Allow investor connect CTA unless the viewer is the startup owner for this deal.
  const showConnect = isInvestor && !isStartup && !isStartupOwnerOfThisDeal;
  const showBuildConnections =
    isInvestor && !isStartup && !isStartupOwnerOfThisDeal;

  // Prefer explicit prop if provided, fallback to founder flag
  const raising =
    typeof isCurrentlyRaising === "boolean"
      ? isCurrentlyRaising
      : !!founder_is_fundraising;

  const shareUrl = useMemo(
    () => `${window.location.origin}/deal/${dealId}`,
    [dealId],
  );
  const [inviteEmail, setInviteEmail] = useState("");
  const [isInviting, setIsInviting] = useState(false);
  const initialPipelineStage = normalizePipelineStage(
    isInMyPipeline
      ? (myPipelineStage ?? null)
      : (props.dealDiligenceStage ?? null),
  );

  const [pipelineStage, setPipelineStage] = useState<PipelineStageLabel | null>(
    initialPipelineStage,
  );

  // Sync state if props change (important for Guest -> Auth transition)
  useEffect(() => {
    setInPipeline(!!isInMyPipeline);
  }, [isInMyPipeline]);

  useEffect(() => {
    setPipelineStage(
      normalizePipelineStage(
        isInMyPipeline
          ? (myPipelineStage ?? null)
          : (props.dealDiligenceStage ?? null),
      ),
    );
  }, [isInMyPipeline, myPipelineStage, props.dealDiligenceStage]);

  useEffect(() => {
    // Never auto-restore a dropped deal — only the explicit Restore action should revive it.
    const rawStage = String(myPipelineStage ?? "").toLowerCase();
    const isDroppedStage =
      rawStage === "dropped" || initialPipelineStage === "Dropped";

    const shouldAutoFix =
      !!userId &&
      !!isInMyPipeline &&
      inPipeline &&
      !initialPipelineStage &&
      !isFounderHere &&
      !isDroppedStage &&
      !!myPipelineId;

    if (!shouldAutoFix) return;

    const next = normalizePipelineStage("In Review")!;
    setPipelineStage(next);

    (async () => {
      try {
        await investorDealService.updateInvestorDealStage(
          userId,
          myPipelineId,
          next,
          "Auto-corrected invalid pipeline stage to 'In Review'",
        );
        toast.success("Stage set to In Review");
      } catch (e: any) {
        setPipelineStage(initialPipelineStage);
        toast.error(String(e?.message ?? e) || "Couldn’t auto-fix stage");
      }
    })();
  }, []);

  const doCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Sharable link copied");
    } catch {
      toast.error("Couldn’t copy the link");
    }
  };

  const sendInvite = async () => {
    const email = inviteEmail.trim();
    if (!email) return toast.error("Enter an email address");
    setIsInviting(true);
    try {
      await dealService.inviteViewer(dealId, email);
      toast.success("Invitation sent");
      setInviteEmail("");
    } catch (e: any) {
      toast.error(String(e?.message ?? e) || "Failed to send invite");
    } finally {
      setIsInviting(false);
    }
  };

  const updatePipelineStage = async (
    nextStage: PipelineStageLabel | PipelineStageApi | null,
  ) => {
    if (!userId || !dealId) return toast.error("Missing info");
    if (!nextStage) return;

    try {
      setUpdatingStage(true);
      await investorDealService.updateInvestorDealStage(
        userId,
        myPipelineId || dealId, // 👈 this replaces (data as any)?.my_pipeline_id
        nextStage,
        reason.trim() || "Updated from deal detail page",
      );
      toast.success(`Stage updated to ${nextStage}`);
      setPipelineStage(nextStage as PipelineStageLabel);
      setShowStageDialog(false);
      setReason("");
    } catch (e: any) {
      toast.error(String(e?.message ?? e) || "Failed to update stage");
    } finally {
      setUpdatingStage(false);
    }
  };

  const [savingStage, setSavingStage] = useState(false);
  const [stageDraft, setStageDraft] = useState<string | null>(
    dealStageEditable ?? null,
  );
  const saveStage = async (next: string | null) => {
    if (!onSaveDealStage) return;
    try {
      setSavingStage(true);
      await onSaveDealStage(next);
      setStageDraft(next);
      toast.success("Deal stage updated");
    } catch (e: any) {
      toast.error(String(e?.message ?? e) || "Failed to update stage");
    } finally {
      setSavingStage(false);
    }
  };

  // Chip styles based on screenshot
  const primaryChip =
    "rounded-full bg-badge-bg text-badge-text border border-badge-text/35 px-3 py-1 font-semibold text-xs";
  const whiteChip =
    "rounded-full bg-muted/50 text-muted-foreground border border-border px-3 py-[6px] text-xs font-medium";

  // Revenue-related badges
  const ProductBadge =
    isPreProduct == null ? null : (
      <Badge
        variant="secondary"
        className={
          isPreProduct
            ? "rounded-full bg-muted/50 text-muted-foreground border border-border px-4 py-1.5"
            : "rounded-full bg-badge-bg text-badge-text border border-badge-text/30 px-4 py-1.5"
        }
      >
        {isPreProduct ? "Pre-product" : "Post-product"}
      </Badge>
    );

  // Infer revenue-generating if not explicitly provided and display is not "Pre-revenue"
  const computedRevenueGenerating =
    typeof isRevenueGenerating === "boolean"
      ? isRevenueGenerating
      : String(annualRevenueDisplay ?? "")
          .trim()
          .toLowerCase() !== "pre-revenue";

  const RevenueBadge = (
    <Badge
      variant="secondary"
      className={
        computedRevenueGenerating
          ? "rounded-full bg-badge-bg text-badge-text border border-badge-text/30 px-4 py-1.5"
          : "rounded-full bg-muted/50 text-muted-foreground border border-border px-4 py-1.5"
      }
    >
      {computedRevenueGenerating ? "Revenue generating" : "Pre-revenue"}
    </Badge>
  );

  return (
    <div className="space-y-8">
      {/* HEADER */}
      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {/* top-right actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 mb-4 xl:absolute xl:right-6 xl:top-8 xl:mb-0 xl:gap-3">
          {showInvite && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  className="h-10 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-semibold shadow-sm px-6"
                >
                  <Share2 className="mr-2 h-4 w-4" />
                  {isFounderHere ? "Invite an Investor" : "Share / Invite"}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="w-[320px] p-3 space-y-3 bg-card border border-border shadow-xl"
              >
                <div className="text-xs text-muted-foreground">
                  {isFounderHere
                    ? "Invite investors to view this deal. They’ll land here after sign-in."
                    : "They’ll get an email with this deal. Data room access may need a separate request."}
                </div>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={shareUrl}
                    onFocus={(e) => e.currentTarget.select()}
                  />
                  <Button size="sm" onClick={doCopyLink}>
                    Copy
                  </Button>
                </div>
                <div className="flex gap-2">
                  <Input
                    placeholder="email@example.com"
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") sendInvite();
                    }}
                  />
                  <Button size="sm" onClick={sendInvite} disabled={isInviting}>
                    <Mail className="mr-2 h-4 w-4" />
                    {isInviting ? "Sending…" : "Invite"}
                  </Button>
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {showBuildConnections && (
            <div className="flex items-center gap-2">
              <Button
                onClick={() => setShowConnectDialog(true)}
                className="h-10 rounded-xl bg-primary text-primary-foreground hover:bg-primary/90 font-semibold shadow-sm px-6"
              >
                <MessageCircle className="mr-2 h-4 w-4" />
                Request Intro
              </Button>
            </div>
          )}
        </div>

        {/* back to portfolio */}
        <div className="mb-5">
          <Link
            to="/deals"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Portfolio
          </Link>
        </div>

        {/* title */}
        <div className="flex items-start gap-4 xl:pr-48 max-w-full">
          <div className="min-w-0 w-full">
            <div className="flex flex-wrap items-center gap-3 mb-1 min-w-0">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight truncate">
                {companyName}
              </h1>
              {pipelineStage && (
                <Badge
                  variant="outline"
                  className="text-[11px] font-bold uppercase tracking-wide border-border bg-muted/30 text-foreground/80 px-2.5 py-0.5"
                  title={pipelineStage}
                >
                  <span className="text-tag-text mr-1">•</span>
                  {pipelineStage.toUpperCase()}
                </Badge>
              )}
              {openToRecommendations && (
                <Badge
                  variant="outline"
                  className="text-[11px] font-bold uppercase tracking-wide border-badge-text/40 bg-badge-bg text-badge-text px-2.5 py-0.5"
                >
                  <span className="mr-1">•</span>LIVE
                </Badge>
              )}
            </div>

            {/* one-liner */}
            {oneLiner ? (
              <p className="mt-3 text-sm text-muted-foreground leading-relaxed min-w-0">
                {oneLiner}
              </p>
            ) : null}

            {/* Primary tag row: flat icon+text pairs */}
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
              {sectorLabel && (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Building2 className="h-3.5 w-3.5 flex-shrink-0" />
                  {sectorLabel}
                </span>
              )}
              {stageDisplay && (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Star className="h-3.5 w-3.5 flex-shrink-0" />
                  Stage: {stageDisplay}
                </span>
              )}
              {regionCountry &&
                regionCountry.split(", ").map((part, i) => (
                  <span
                    key={i}
                    className="inline-flex items-center gap-1.5 text-sm text-muted-foreground"
                  >
                    {i === 0 ? (
                      <Globe className="h-3.5 w-3.5 flex-shrink-0" />
                    ) : (
                      <MapPin className="h-3.5 w-3.5 flex-shrink-0" />
                    )}
                    {part}
                  </span>
                ))}
              {numberEmployees && (
                <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                  <Users className="h-3.5 w-3.5 flex-shrink-0" />
                  {numberEmployees}
                </span>
              )}
            </div>

            {/* Keyword tag chips */}
            {tags.length > 0 && (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-md bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 border border-blue-300/40 dark:border-blue-400/20 px-2.5 py-0.5 text-xs font-medium"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* CARDS */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6 items-stretch px-4 sm:px-0">
        {/* Revenue (USD) */}
        <Card className="h-full rounded-2xl border border-muted/20 bg-card">
          <CardContent className="p-4 sm:p-6 flex flex-col justify-between h-full">
            <p className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">
              Annual Revenue (USD)
            </p>
            <div className="text-3xl sm:text-4xl font-bold leading-none tabular-nums break-words text-foreground">
              {annualRevenueDisplay}
            </div>
            {(() => {
              const labels: string[] = [];
              if (isPreProduct != null)
                labels.push(isPreProduct ? "Pre-product" : "Post-product");
              const revenueGenerating =
                computedRevenueGenerating && isPreProduct !== true;
              labels.push(
                revenueGenerating ? "Revenue-generating" : "Pre-revenue",
              );
              if (!labels.length) return null;
              return (
                <p className="pt-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
                  {labels.join(" | ")}
                </p>
              );
            })()}
          </CardContent>
        </Card>

        {/* Company Stage */}
        <Card className="h-full rounded-2xl border border-muted/20 bg-card">
          <CardContent className="p-4 sm:p-6 flex flex-col h-full">
            <p className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">
              Company Stage
            </p>

            {/* Current round — vertically centered body */}
            {(() => {
              const cur = props.currentRound ?? null;
              const isRaising =
                typeof props.isCurrentlyRaising === "boolean"
                  ? props.isCurrentlyRaising
                  : !!props.founder_is_fundraising;
              const stage = cur?.stageDisplay?.trim() || "N/A";
              const amount = cur?.valuationAmountDisplay?.trim() || "N/A";
              const qualifier = cur?.valuationQualifierDisplay?.trim() || "";
              const quarter = cur?.dateQuarterDisplay?.trim() || "";

              return (
                <div className="flex-1 flex flex-col justify-center space-y-1.5">
                  {(isRaising || quarter) && (
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">
                        Current Round
                      </span>
                      {isRaising && (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary">
                          <span className="size-1.5 rounded-full bg-primary ring-2 ring-primary/30" />
                          Live
                        </span>
                      )}
                      {isRaising && quarter && (
                        <span className="text-muted-foreground/40">·</span>
                      )}
                      {quarter && (
                        <span className="text-xs text-muted-foreground">
                          {quarter}
                        </span>
                      )}
                    </div>
                  )}

                  <p className="text-sm text-foreground/90 leading-tight">
                    {stage}
                  </p>

                  <p className="text-2xl sm:text-3xl font-bold text-foreground tabular-nums leading-[1.05] tracking-tight break-words">
                    Valuation {amount}
                    {qualifier && (
                      <span className="ml-2 text-sm font-medium text-muted-foreground">
                        {qualifier}
                      </span>
                    )}
                  </p>
                </div>
              );
            })()}

            {/* Previous round — boxed inset footer (always renders; missing fields show "N/A") */}
            {(() => {
              const last = props.lastRound ?? null;
              const stage = last?.stageDisplay?.trim() || "N/A";
              const amount = last?.valuationAmountDisplay?.trim() || "N/A";
              const qualifier = last?.valuationQualifierDisplay?.trim() || "";
              const quarter = last?.dateQuarterDisplay?.trim() || "";

              return (
                <div className="mt-4 px-3.5 py-2.5 bg-foreground/[0.04] rounded-xl border border-foreground/10">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/60">
                      Previous Round
                    </span>
                    {quarter && (
                      <span className="text-[11px] text-muted-foreground">
                        {quarter}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-[13px] text-muted-foreground">
                      {stage}
                    </span>
                    <span className="text-sm font-bold text-foreground tabular-nums shrink-0 whitespace-nowrap">
                      Valuation {amount}
                      {qualifier && (
                        <span className="ml-1.5 text-xs font-medium text-muted-foreground">
                          {qualifier}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>

        {/* Deal Scores */}
        <Card className="h-full rounded-2xl border border-muted/20 bg-card">
          <DealScoreWidget
            key={`score-${props.dealId}-${scoreRefresh}`}
            dealId={dealId}
            onViewCompleteness={onViewCompleteness}
          />
        </Card>
      </div>
      <Dialog open={showStageDialog} onOpenChange={setShowStageDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Change Pipeline Stage</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="text-sm text-muted-foreground">
              You’re moving this deal to <strong>{selectedStage}</strong>.
              Optionally describe why.
            </div>
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Reason or note (optional)"
            />
          </div>
          <DialogFooter className="pt-4 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setShowStageDialog(false)}>
              Cancel
            </Button>
            <Button
              disabled={updatingStage}
              onClick={() => updatePipelineStage(selectedStage)}
            >
              {updatingStage ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* [NEW] Connect Dialog */}
      <ConnectDialog
        open={showConnectDialog}
        onOpenChange={(open) => {
          const wasOpen = showConnectDialog;
          setShowConnectDialog(open);
          if (wasOpen && !open && isInvestor) {
            setShowShareInvestorDialog(true);
          }
        }}
        dealId={dealId}
      />

      {/* Share with another investor dialog, shown after Connect dialog closes */}
      <Dialog
        open={showShareInvestorDialog}
        onOpenChange={setShowShareInvestorDialog}
      >
        <DialogContent className="sm:max-w-[425px]">
          <DialogHeader>
            <DialogTitle>Share with an investor</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-2">
            <div className="text-xs text-muted-foreground">
              They’ll get an email with this deal. Data room access may need a
              separate request.
            </div>
            <div className="flex gap-2">
              <Input
                readOnly
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button size="sm" onClick={doCopyLink}>
                Copy
              </Button>
            </div>
            <div className="flex gap-2">
              <Input
                placeholder="email@example.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") sendInvite();
                }}
              />
              <Button size="sm" onClick={sendInvite} disabled={isInviting}>
                <Mail className="mr-2 h-4 w-4" />
                {isInviting ? "Sending…" : "Invite"}
              </Button>
            </div>
          </div>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setShowShareInvestorDialog(false)}
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* [NEW] Invite Co-founder Dialog */}
      <InviteCoFounderDialog
        open={showInviteCoFounderDialog}
        onOpenChange={setShowInviteCoFounderDialog}
        dealId={dealId}
        onSuccess={() => {
          // You might want to refresh the page or a component here
          // For now, toast is handled inside the dialog
        }}
      />
    </div>
  );
}
