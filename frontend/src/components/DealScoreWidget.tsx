// src/components/DealScoreWidget.tsx
import { useState, useEffect, type ComponentType } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { Pencil } from "lucide-react";
import { getAiScore, getCommunityScore } from "@/services/scoringService";
import { dealService } from "@/services/dealService";
import type {
  AiScore,
  MyInvestorScoreItems,
  MyInvestorScore,
  CommunityScore,
} from "@/types/scoring";
import { DealScoreBreakdown } from "./DealScoreBreakdown";

type Variant = "card" | "bare";

interface DealScoreWidgetProps {
  dealId: string;
  variant?: Variant;
  maxPx?: number;
  minPx?: number;
  strokePx?: number;
  onViewCompleteness?: () => void;
}

// ── Palette ──────────────────────────────────────────────────────────────────
// Returns [solidColor, dimColor] — both valid CSS, no hsl+hex mixing
function scoreColors(score: number | null): [string, string] {
  if (score == null) return ["#4DB88A", "#2a7a5a"];
  if (score < 40) return ["hsla(350,85%,50%,1)", "hsla(350,85%,50%,0.45)"]; // red
  if (score < 65) return ["hsla(38,92%,50%,1)", "hsla(38,92%,50%,0.45)"]; // orange
  if (score < 80) return ["#4DB88A", "#1E5C3A"]; // teal
  return ["hsla(142,71%,45%,1)", "hsla(142,71%,45%,0.45)"]; // green
}

function clamp(n: number) {
  return Math.max(0, Math.min(100, Math.round(n)));
}

// ── Score bar ────────────────────────────────────────────────────────────────
function ScoreBar({ label, score }: { label: string; score: number | null }) {
  const pct = score != null ? score : 0;
  const [solid, dim] = scoreColors(score);
  const hasScore = score != null;

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
          {label}
        </span>
        <span
          className="text-sm font-bold tabular-nums"
          style={{ color: hasScore ? solid : undefined }}
        >
          {hasScore ? (
            <>
              {score}
              <span className="text-[10px] font-normal text-muted-foreground">
                /100
              </span>
            </>
          ) : (
            <span className="text-muted-foreground/40">—</span>
          )}
        </span>
      </div>

      {/* Track */}
      <div className="relative h-2.5 w-full rounded-full bg-muted/40">
        {/* Fill */}
        {hasScore && (
          <div
            className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-700 ease-out"
            style={{
              width: `${pct}%`,
              background: `linear-gradient(90deg, ${dim}, ${solid})`,
              boxShadow: `0 0 6px ${solid}80`,
            }}
          />
        )}
      </div>
    </div>
  );
}

// ── Widget ───────────────────────────────────────────────────────────────────
export const DealScoreWidget = ({
  dealId,
  variant = "card",
  maxPx = 260,
  minPx = 140,
  strokePx = 10,
  onViewCompleteness,
}: DealScoreWidgetProps) => {
  const { roleTags } = useAuth();
  const isInvestor = roleTags.isInvestor || roleTags.isConnector;

  const [aiScore, setAiScore] = useState<AiScore | null>(null);
  const [communityScore, setCommunityScore] = useState<CommunityScore | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [initialTab, setInitialTab] = useState<"ai" | "my" | "investors">(
    isInvestor ? "my" : "ai",
  );

  type InvestorScoreEither = MyInvestorScoreItems | MyInvestorScore | null;
  const [, setMyScore] = useState<InvestorScoreEither>(null);

  const handleScoreUpdate = async (updated: MyInvestorScore) => {
    setMyScore(updated);
    try {
      const comm = await getCommunityScore(dealId);
      setCommunityScore(comm);
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [ai, comm, mine] = await Promise.all([
          getAiScore(dealId),
          getCommunityScore(dealId).catch(() => null),
          isInvestor
            ? dealService.getMyInvestorScore(dealId)
            : Promise.resolve(null),
        ]);
        setAiScore(ai);
        setCommunityScore(comm);
        setMyScore(mine);
      } finally {
        setLoading(false);
      }
    })();
  }, [dealId, isInvestor]);

  // ── Loading ─────────────────────────────────────────────────────────────────
  if (loading) {
    const Skeleton = (
      <div className="p-6 h-full flex flex-col gap-4 animate-pulse">
        <div className="h-3 w-24 rounded-full bg-muted/50" />
        <div className="space-y-3 flex-1">
          <div className="h-2.5 rounded-full bg-muted/40" />
          <div className="h-2.5 rounded-full bg-muted/30 w-4/5" />
          <div className="h-2.5 rounded-full bg-muted/40 mt-4" />
          <div className="h-2.5 rounded-full bg-muted/30 w-3/5" />
        </div>
      </div>
    );
    return variant === "card" ? (
      <Card className="overflow-hidden h-full">
        <CardContent className="p-0 h-full">{Skeleton}</CardContent>
      </Card>
    ) : (
      Skeleton
    );
  }

  // ── Scores ──────────────────────────────────────────────────────────────────
  // When no AI score exists, render the card with a nil ("—") score rather than
  // returning null (which would leave the metric card blank). ScoreBar already
  // renders "—" for a null score, matching how the rest of the UI shows missing values.
  const ai = aiScore ? clamp(aiScore.overall) : null;
  const hasCommunityData =
    (communityScore?.sampleSize ?? 0) > 0 &&
    Number.isFinite(communityScore?.overall as number);
  const comm = hasCommunityData ? clamp(communityScore!.overall) : null;

  // ── Body ────────────────────────────────────────────────────────────────────
  const Body = (
    <div className="p-6 h-full flex flex-col justify-between gap-5">
      {/* Header */}
      <p className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">
        Company Score
      </p>

      {/* Progress bars */}
      <div className="flex-1 flex flex-col justify-center gap-5">
        <ScoreBar label="AI Analysis" score={ai} />
      </div>

      {/* Buttons */}
      {!isInvestor && !onViewCompleteness && (
        <Button
          variant="link"
          className="h-auto p-0 pl-2 text-tag-text hover:text-tag-text/80 text-sm font-semibold self-start"
          onClick={() => {
            setInitialTab("ai");
            setShowBreakdown(true);
          }}
        >
          View Breakdown
        </Button>
      )}

      <DealScoreBreakdown
        dealId={dealId}
        isOpen={showBreakdown}
        onClose={() => setShowBreakdown(false)}
        initialTab={initialTab}
        onScoreUpdate={handleScoreUpdate}
        onImproveScore={
          !isInvestor && onViewCompleteness
            ? () => {
                setShowBreakdown(false);
                onViewCompleteness();
              }
            : undefined
        }
      />
    </div>
  );

  return variant === "card" ? (
    <Card className="h-full rounded-2xl border border-muted/30">
      <CardContent className="h-full p-0">{Body}</CardContent>
    </Card>
  ) : (
    Body
  );
};
