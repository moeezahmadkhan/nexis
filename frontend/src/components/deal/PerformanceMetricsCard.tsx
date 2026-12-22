import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import Markdown from "@/components/Markdown";
import { HelpCircle } from "lucide-react";
import { getAiScore } from "@/services/scoringService";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type AiScore,
  type CategoryKey,
} from "@/types/scoring";
import { DealScoreBreakdown } from "@/components/DealScoreBreakdown";
import { DealScoreListDialog } from "@/components/deal/DealScoreListDialog";

type Tier = "red" | "amber" | "teal" | "green";

const TIER_GRADIENT: Record<Tier, { top: string; bottom: string }> = {
  red:   { top: "hsla(350,85%,55%,1)", bottom: "hsla(350,85%,38%,1)" },
  amber: { top: "hsla(38,92%,55%,1)",  bottom: "hsla(38,92%,38%,1)" },
  teal:  { top: "#4DB88A",             bottom: "#1E5C3A" },
  green: { top: "hsla(142,71%,50%,1)", bottom: "hsla(142,71%,30%,1)" },
};

const SHORT_LABEL: Partial<Record<CategoryKey, string>> = {};

const GUIDING_QUESTIONS: Record<CategoryKey, string> = {
  business:       "Is this product/service 10× better than alternatives? Is it a painkiller or a cure?",
  unit_economics: "Is the revenue model attractive — high price points, healthy margins, and expansion potential?",
  market:         "Is the market large and growing? Are buyers willing to pay? What are sales cycles like?",
  traction:       "What is their revenue? Are revenue and users growing quickly?",
  defensibility:  "What advantage do they have — patents/IP, deep expertise, data moats, capital, or profits?",
  team:           "Are the founders accomplished? Prior venture-backed builds/exits? Deep industry knowledge?",
  valuation:      "Is valuation attractive vs. traction/progress/growth? Fair vs. comparable startups?",
  signals:        "Any standout signals (e.g., VC backing, credible accelerators)?",
  governance:     "Is there proper corporate governance, board structure, and cap table hygiene in place?",
};

function tierFor(score: number): Tier {
  if (score < 40) return "red";
  if (score < 65) return "amber";
  if (score < 80) return "teal";
  return "green";
}

interface BarProps {
  score: number | null;
  tier: Tier | null;
  label: string;
  onReadMore?: () => void;
}

function Bar({ score, tier, label, onReadMore }: BarProps) {
  const fillPct = score == null ? 0 : Math.max(0, Math.min(100, score));
  const grad = tier ? TIER_GRADIENT[tier] : null;
  const showInside = score != null && score >= 22;
  const showOutside = score != null && score < 22;

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div className="relative h-56 w-full overflow-hidden rounded-xl bg-gradient-to-b from-white/[0.03] to-white/[0.01] ring-1 ring-inset ring-white/5">
        {grad && score != null && (
          <>
            <div
              className="absolute bottom-0 left-0 right-0 rounded-xl transition-[height] duration-700 ease-out"
              style={{
                height: `${fillPct}%`,
                background: `linear-gradient(180deg, ${grad.top} 0%, ${grad.bottom} 100%)`,
                boxShadow: `inset 0 1px 0 rgba(255,255,255,0.18), 0 -2px 18px ${grad.top}40`,
              }}
            />
            <div
              className="pointer-events-none absolute left-2 right-2 h-px"
              style={{
                bottom: `calc(${fillPct}% - 1px)`,
                background: `linear-gradient(90deg, transparent, ${grad.top}cc, transparent)`,
              }}
            />
          </>
        )}

        {score != null && showInside && (
          <div
            className="pointer-events-none absolute left-0 right-0 flex justify-center"
            style={{ bottom: `calc(${fillPct}% - 1.85rem)` }}
          >
            <span className="text-xl font-extrabold tabular-nums tracking-tight text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.5)]">
              {Math.round(score)}
            </span>
          </div>
        )}

        {score != null && showOutside && (
          <div
            className="pointer-events-none absolute left-0 right-0 flex justify-center"
            style={{ bottom: `calc(${fillPct}% + 0.35rem)` }}
          >
            <span className="text-xl font-extrabold tabular-nums tracking-tight text-foreground/90">
              {Math.round(score)}
            </span>
          </div>
        )}

        {score == null && (
          <div className="absolute inset-0 flex items-center justify-center">
            <span className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground/40">
              N/A
            </span>
          </div>
        )}
      </div>

      <span className="block text-center text-[10px] font-semibold uppercase leading-tight tracking-[0.16em] text-muted-foreground/80">
        {label}
      </span>

      {onReadMore && (
        <button
          type="button"
          onClick={onReadMore}
          className="text-[10px] font-medium text-tag-text/85 underline-offset-2 hover:text-tag-text hover:underline focus:outline-none focus-visible:underline"
        >
          Read more
        </button>
      )}
    </div>
  );
}

function LegendDot({ tier }: { tier: Tier }) {
  const grad = TIER_GRADIENT[tier];
  return (
    <span
      className="inline-block h-2 w-2 rounded-full"
      style={{
        background: grad.top,
        boxShadow: `0 0 6px ${grad.top}80`,
      }}
    />
  );
}

interface PerformanceMetricsCardProps {
  dealId: string;
  /** When true, show the investor-facing CTA banner that opens the full breakdown dialog. */
  showInvestorCta?: boolean;
  /** When true, show the founder-facing CTA banner that opens the deal score breakdown popup. */
  showFounderCta?: boolean;
  /** Forwarded into DealScoreBreakdown — fires when the founder clicks "Improve Score" inside the popup. */
  onImproveScore?: () => void;
}

export default function PerformanceMetricsCard({
  dealId,
  showInvestorCta = false,
  showFounderCta = false,
  onImproveScore,
}: PerformanceMetricsCardProps) {
  const [aiScore, setAiScore] = useState<AiScore | null>(null);
  const [loading, setLoading] = useState(true);
  const [openCategory, setOpenCategory] = useState<CategoryKey | null>(null);
  const [showListDialog, setShowListDialog] = useState(false);
  const [showSliderDialog, setShowSliderDialog] = useState(false);
  const [showFounderBreakdown, setShowFounderBreakdown] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getAiScore(dealId)
      .then((s) => { if (!cancelled) setAiScore(s); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [dealId]);

  if (loading) {
    return (
      <Card className="rounded-2xl border border-muted/25 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
        <CardContent className="px-6 py-6 sm:px-8 sm:py-7">
          <div className="mb-5 flex items-center justify-between">
            <div className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">
              Performance Metrics
            </div>
          </div>
          <div className="grid grid-cols-4 gap-x-4 gap-y-6 sm:grid-cols-9 sm:gap-x-4 sm:gap-y-0">
            {CATEGORY_ORDER.map((key) => (
              <div key={key} className="flex flex-col items-center gap-2.5">
                <div className="h-56 w-full animate-pulse rounded-xl bg-muted/15" />
                <div className="h-2.5 w-12 animate-pulse rounded-full bg-muted/15" />
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  if (!aiScore) return null;

  const overall = Math.round(aiScore.overall);
  const overallTier = tierFor(overall);
  const overallGrad = TIER_GRADIENT[overallTier];

  return (
    <Card className="rounded-2xl border border-muted/25 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
      <CardContent className="px-6 py-6 sm:px-8 sm:py-7">
        <div className="mb-5 flex items-center justify-between gap-4">
          <div className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">
            Performance Metrics
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70">
              AI Overall
            </span>
            <span
              className="text-2xl font-extrabold tabular-nums tracking-tight"
              style={{ color: overallGrad.top }}
            >
              {overall}
            </span>
            <span className="text-xs font-medium text-muted-foreground/60">/100</span>
          </div>
        </div>

        {showInvestorCta && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-blue/30 bg-blue-bg px-4 py-2.5">
            <span className="text-sm text-foreground/90">
              Want a closer look at this opportunity? Dig into the full AI deal breakdown.
            </span>
            <button
              type="button"
              onClick={() => setShowListDialog(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue px-3.5 py-2 text-sm font-semibold text-background shadow-sm transition-colors hover:bg-blue/90 active:bg-blue/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Deal Breakdown
              <span aria-hidden>→</span>
            </button>
          </div>
        )}

        {showFounderCta && (
          <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-amber/30 bg-amber-bg px-4 py-2.5">
            <span className="text-sm text-foreground/90">
              Boost your score — add missing deal information so investors see the full picture.
            </span>
            <button
              type="button"
              onClick={() => setShowFounderBreakdown(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber px-3.5 py-2 text-sm font-semibold text-background shadow-sm transition-colors hover:bg-amber/90 active:bg-amber/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              Give More Info
              <span aria-hidden>→</span>
            </button>
          </div>
        )}

        <div className="grid grid-cols-4 gap-x-4 gap-y-6 sm:grid-cols-9 sm:gap-x-4 sm:gap-y-0">
          {CATEGORY_ORDER.map((key) => {
            const cat = aiScore.byCategory[key];
            const score = cat?.score ?? null;
            const tier = score != null ? tierFor(score) : null;
            const label = SHORT_LABEL[key] ?? CATEGORY_LABELS[key];
            const hasDetails = !!cat && score != null;
            return (
              <Bar
                key={key}
                score={score}
                tier={tier}
                label={label}
                onReadMore={hasDetails ? () => setOpenCategory(key) : undefined}
              />
            );
          })}
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] font-medium text-muted-foreground/85">
          <span className="inline-flex items-center gap-2"><LegendDot tier="red" /><span>0–39 needs work</span></span>
          <span className="inline-flex items-center gap-2"><LegendDot tier="amber" /><span>40–64 progressing</span></span>
          <span className="inline-flex items-center gap-2"><LegendDot tier="teal" /><span>65–79 strong</span></span>
          <span className="inline-flex items-center gap-2"><LegendDot tier="green" /><span>80+ excellent</span></span>
        </div>
      </CardContent>

      <CategoryDetailDialog
        category={openCategory}
        aiScore={aiScore}
        onClose={() => setOpenCategory(null)}
      />

      {showInvestorCta && (
        <>
          <DealScoreListDialog
            dealId={dealId}
            isOpen={showListDialog}
            onClose={() => setShowListDialog(false)}
            onGiveFeedback={() => {
              setShowListDialog(false);
              setShowSliderDialog(true);
            }}
          />
          <DealScoreBreakdown
            dealId={dealId}
            isOpen={showSliderDialog}
            onClose={() => setShowSliderDialog(false)}
            initialTab="my"
          />
        </>
      )}

      {showFounderCta && (
        <DealScoreBreakdown
          dealId={dealId}
          isOpen={showFounderBreakdown}
          onClose={() => setShowFounderBreakdown(false)}
          initialTab="ai"
          onImproveScore={
            onImproveScore
              ? () => {
                  setShowFounderBreakdown(false);
                  onImproveScore();
                }
              : undefined
          }
        />
      )}
    </Card>
  );
}

interface CategoryDetailDialogProps {
  category: CategoryKey | null;
  aiScore: AiScore;
  onClose: () => void;
}

function CategoryDetailDialog({ category, aiScore, onClose }: CategoryDetailDialogProps) {
  const open = category !== null;
  const cat = category ? aiScore.byCategory[category] : null;
  const score = cat?.score ?? null;
  const tier = score != null ? tierFor(score) : null;
  const grad = tier ? TIER_GRADIENT[tier] : null;
  const label = category ? CATEGORY_LABELS[category] : "";
  const guide = category ? GUIDING_QUESTIONS[category] : "";
  const rationale = (cat?.rationale ?? "").trim();

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <div className="flex items-start justify-between gap-4 pr-8">
            <DialogTitle className="text-lg font-semibold">{label}</DialogTitle>
            {score != null && grad && (
              <div
                className="inline-flex items-baseline gap-1 rounded-full px-3 py-1 text-sm font-bold tabular-nums"
                style={{
                  background: `linear-gradient(180deg, ${grad.top}26, ${grad.bottom}1a)`,
                  color: grad.top,
                  border: `1px solid ${grad.top}55`,
                }}
              >
                {Math.round(score)}
                <span className="text-[11px] font-medium opacity-70">/100</span>
              </div>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-4">
          <div className="inline-flex items-start gap-2 rounded-xl border border-muted/40 bg-muted/30 px-3 py-2 text-[12px] leading-snug text-foreground/85">
            <HelpCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-70" />
            <span><span className="font-semibold">Guide:</span> {guide}</span>
          </div>

          {rationale && rationale !== 'Imported from Google Sheet' ? (
            <Markdown className="text-sm leading-relaxed text-foreground/90">
              {rationale}
            </Markdown>
          ) : (
            <p className="text-sm text-muted-foreground/70 italic">
              No AI rationale recorded for this category yet. Re-run the import after the sheet has been scored.
            </p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
