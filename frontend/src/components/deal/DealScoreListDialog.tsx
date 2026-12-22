import { useEffect, useState } from "react";
import {
  BarChart3,
  Briefcase,
  DollarSign,
  Globe,
  Shield,
  Sparkles,
  TrendingUp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { getAiScore } from "@/services/scoringService";
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  type AiScore,
  type CategoryKey,
} from "@/types/scoring";

const CATEGORY_ICON: Record<CategoryKey, LucideIcon> = {
  business: Briefcase,
  unit_economics: DollarSign,
  market: Globe,
  traction: TrendingUp,
  defensibility: Shield,
  team: Users,
  valuation: BarChart3,
  signals: Sparkles,
  governance: Shield,
};

const CATEGORY_SUBTITLE: Record<CategoryKey, string> = {
  business: "Value prop, differentiation, product readiness",
  unit_economics: "LTV/CAC, margins, expansion potential",
  market: "SOM, market structure, competitive position",
  traction: "Hard, capital-efficient growth — the strongest predictor",
  defensibility: "Moats compounding over time",
  team: "Founder-market fit, pedigree, completeness",
  valuation: "Round pricing vs revenue and progress",
  signals: "Investor pedigree, momentum, logos",
  governance: "Corporate governance and board structure",
};

type Tier = "red" | "amber" | "teal" | "green";

const TIER_GRADIENT: Record<Tier, { top: string; bottom: string }> = {
  red:   { top: "hsla(350,85%,55%,1)", bottom: "hsla(350,85%,38%,1)" },
  amber: { top: "hsla(38,92%,55%,1)",  bottom: "hsla(38,92%,38%,1)" },
  teal:  { top: "#4DB88A",             bottom: "#1E5C3A" },
  green: { top: "hsla(142,71%,50%,1)", bottom: "hsla(142,71%,30%,1)" },
};

const TIER_LABEL: Record<Tier, string> = {
  red: "Needs work",
  amber: "Improving",
  teal: "Strong",
  green: "Excellent",
};

function tierFor(score: number): Tier {
  if (score < 40) return "red";
  if (score < 65) return "amber";
  if (score < 80) return "teal";
  return "green";
}

function stripMarkdown(s: string): string {
  return s
    .replace(/```[\s\S]*?```/g, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/(^|[^\\*])\*([^*\n]+)\*/g, "$1$2")
    .replace(/(^|[^\\_])_([^_\n]+)_/g, "$1$2")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "");
}

function firstSentence(raw: string): string {
  if (!raw) return "";
  const cleaned = stripMarkdown(raw).replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  const m = cleaned.match(/^.+?[.!?](?=\s|$)/);
  return m ? m[0] : cleaned;
}

interface DealScoreListDialogProps {
  dealId: string;
  isOpen: boolean;
  onClose: () => void;
  onGiveFeedback?: () => void;
}

export function DealScoreListDialog({
  dealId,
  isOpen,
  onClose,
  onGiveFeedback,
}: DealScoreListDialogProps) {
  const [aiScore, setAiScore] = useState<AiScore | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    getAiScore(dealId)
      .then((s) => { if (!cancelled) setAiScore(s); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [isOpen, dealId]);

  let lowestKey: CategoryKey | null = null;
  if (aiScore) {
    let lowestScore = Infinity;
    for (const key of CATEGORY_ORDER) {
      const s = aiScore.byCategory[key]?.score ?? null;
      if (s != null && s < lowestScore) {
        lowestScore = s;
        lowestKey = key;
      }
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(v) => { if (!v) onClose(); }}>
      <DialogContent className="w-full max-w-4xl p-0">
        <div className="max-h-[85vh] overflow-y-auto px-6 py-7 sm:px-8">
          <div className="mb-5 flex items-start justify-between gap-4">
            <h2 className="text-lg font-bold leading-tight">Score Breakdown</h2>
            {aiScore && (
              <div className="flex items-baseline gap-1.5 text-right">
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground/70">
                  AI Overall
                </span>
                <span className="text-2xl font-extrabold tabular-nums tracking-tight">
                  {Math.round(aiScore.overall)}
                </span>
                <span className="text-xs text-muted-foreground/70">/100</span>
              </div>
            )}
          </div>

          {onGiveFeedback && aiScore && (
            <div className="mb-5 flex items-center justify-between gap-3 rounded-xl border border-blue/30 bg-blue-bg px-4 py-2.5">
              <span className="text-sm text-foreground/90">
                Got a take on this deal? Add your own scores and reasoning.
              </span>
              <button
                type="button"
                onClick={onGiveFeedback}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue px-3.5 py-2 text-sm font-semibold text-background shadow-sm transition-colors hover:bg-blue/90 active:bg-blue/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                Give Feedback
                <span aria-hidden>→</span>
              </button>
            </div>
          )}

          {loading && !aiScore && (
            <div className="space-y-2">
              {Array.from({ length: CATEGORY_ORDER.length }).map((_, i) => (
                <div key={i} className="h-[72px] animate-pulse rounded-xl bg-muted/15" />
              ))}
            </div>
          )}

          {!loading && !aiScore && (
            <div className="py-12 text-center text-sm text-muted-foreground">
              No AI score available for this deal yet.
            </div>
          )}

          {aiScore && (
            <div className="space-y-2">
              {CATEGORY_ORDER.map((key) => {
                const cat = aiScore.byCategory[key];
                const score = cat?.score ?? null;
                const tier = score != null ? tierFor(score) : null;
                const grad = tier ? TIER_GRADIENT[tier] : null;
                const Icon = CATEGORY_ICON[key];
                const isBiggest = key === lowestKey && tier === "red";
                const label = CATEGORY_LABELS[key];
                const subtitle = CATEGORY_SUBTITLE[key];
                const hint = firstSentence(cat?.rationale ?? "");

                return (
                  <div
                    key={key}
                    className="relative grid grid-cols-1 items-center gap-3 overflow-hidden rounded-xl border border-muted/15 bg-card/40 px-4 py-3.5 transition-colors hover:bg-card/55 sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1.7fr)] sm:gap-5 sm:py-3"
                  >
                    {grad && (
                      <span
                        aria-hidden
                        className="absolute left-0 top-0 bottom-0 w-1"
                        style={{ background: `linear-gradient(180deg, ${grad.top}, ${grad.bottom})` }}
                      />
                    )}

                    <div className="flex min-w-0 items-center gap-3 pl-2">
                      <div
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          background: grad ? `${grad.top}26` : "rgba(255,255,255,0.05)",
                          color: grad?.top ?? "rgba(255,255,255,0.7)",
                        }}
                      >
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-semibold leading-tight">
                            {label}
                          </span>
                          {isBiggest && grad && (
                            <span
                              className="shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider whitespace-nowrap"
                              style={{
                                background: `${grad.top}1f`,
                                border: `1px solid ${grad.top}55`,
                                color: grad.top,
                              }}
                              title="Biggest opportunity to improve"
                            >
                              ★ Top gap
                            </span>
                          )}
                        </div>
                        <div className="line-clamp-1 text-xs text-muted-foreground">
                          {subtitle}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <div className="flex items-baseline gap-1">
                        {score != null && grad ? (
                          <>
                            <span
                              className="text-2xl font-extrabold tabular-nums tracking-tight leading-none"
                              style={{ color: grad.top }}
                            >
                              {Math.round(score)}
                            </span>
                            <span className="text-xs text-muted-foreground">/100</span>
                          </>
                        ) : (
                          <span className="text-sm text-muted-foreground">N/A</span>
                        )}
                      </div>
                      {grad && score != null && (
                        <div className="h-2 w-full max-w-[160px] overflow-hidden rounded-full bg-muted/30 ring-1 ring-inset ring-white/5">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.max(0, Math.min(100, score))}%`,
                              background: `linear-gradient(90deg, ${grad.bottom}, ${grad.top})`,
                              boxShadow: `0 0 8px ${grad.top}55`,
                            }}
                          />
                        </div>
                      )}
                    </div>

                    <div className="min-w-0">
                      {tier && grad && (
                        <div
                          className="text-[10px] font-bold uppercase tracking-[0.18em] leading-tight"
                          style={{ color: grad.top }}
                        >
                          {TIER_LABEL[tier]}
                        </div>
                      )}
                      {hint && (
                        <div className="mt-1 line-clamp-2 text-xs leading-snug text-foreground/80">
                          {hint}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {aiScore && (
            <div className="mt-6 text-center text-[11px] text-muted-foreground/70">
              {CATEGORY_ORDER.length} dimensions · weighted by Aida scoring model
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
