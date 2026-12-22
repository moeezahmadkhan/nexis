import React, { useMemo, useState } from "react";
import { DealDetailDto } from "@/services/dealService";
import { ArrowLeft, Check, ChevronDown, ChevronUp, TrendingUp, Star, AlertCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import MetricsSection from "@/components/deal/MetricsSection";
import { FundingMilestones } from "@/components/deal/FundingMilestones";
import { FundingRoundDto } from "@/services/dealService";

interface DealCompletenessProps {
  deal: DealDetailDto;
  onBack: () => void;
  onRefreshed: (fresh: DealDetailDto) => void;
  canEdit?: boolean;
}

type FieldStatus = {
  label: string;
  isComplete: boolean;
  missingLabel?: string;
  points: number;
  description?: string;
  valueDisplay?: string | null;
};

type SectionData = {
  id: "company" | "team" | "traction" | "terms";
  title: string;
  icon: React.ReactNode;
  potentialPoints: number;
  fields: FieldStatus[];
};

export const DealCompleteness: React.FC<DealCompletenessProps> = ({ deal, onBack, onRefreshed, canEdit = false }) => {
  const [activeEditing, setActiveEditing] = useState<"traction" | null>(null);

  // For the completeness view, we only want metrics up to the current year.
  // Future/projection years are still available elsewhere (e.g. Deal Detail),
  // but are hidden here so the table reflects data "up to date" only.
  const metricsForCompleteness = useMemo(() => {
    const raw: any = deal.startup?.metrics;
    if (!raw || !Array.isArray(raw.rows)) return raw;
    const NOW_YEAR = new Date().getFullYear();
    return {
      ...raw,
      rows: raw.rows.filter((r: any) => {
        const y = r?.year == null ? null : Number(r.year);
        return y == null || !Number.isFinite(y) || y <= NOW_YEAR;
      }),
    };
  }, [deal.startup?.metrics]);

  const formatPoints = (pts: number) => {
    if (Math.abs(pts - Math.round(pts)) < 0.05) return Math.round(pts).toString();
    return pts.toFixed(1);
  };

  const completenessData = useMemo(() => {
    const s = deal.startup;
    const team = deal.team || [];
    const currentRound = deal.current_round;
    const d = deal as any;
    
    // Helper to check if string is filled
    const isFilled = (val: any) => !!(val?.toString()?.trim()?.length > 0);

    // Traction checks - following user requirements (ARR, Revenue Growth, Gross Margin)
    // Traction checks - strictly from the metrics matrix as requested
    const metrics = metricsForCompleteness;
    
    /** 
     * Weighted completeness: 
     * 1.0 = Has current year (2026)
     * 0.8 = Has last year (2025)
     * 0.4 = Has historical data (before 2025)
     * 0.0 = No data
     */
    const getMetricCompleteness = (label: string): number => {
      if (!metrics?.rows || !metrics?.columns) return 0;
      
      const NOW_YEAR = new Date().getFullYear();
      let maxWeight = 0;
      metrics.rows.forEach((r: any) => {
        const val = r.cells && r.cells[label];
        const hasValue = typeof val === 'number' && !isNaN(val) || (isFilled(val) && val !== "-");
        
        if (hasValue) {
          const year = Number(r.year);
          if (year === NOW_YEAR) maxWeight = Math.max(maxWeight, 1.0);
          else if (year === NOW_YEAR - 1) maxWeight = Math.max(maxWeight, 0.8);
          else if (year < NOW_YEAR - 1) maxWeight = Math.max(maxWeight, 0.4);
        }
      });
      return maxWeight;
    };

    const CATEGORY_WEIGHTS: Record<string, number> = {
      traction: 60,
      terms: 40
    };

    const rawSections: { id: SectionData["id"]; title: string; icon: React.ReactNode; fields: (Omit<FieldStatus, "points" | "isComplete"> & { weight: number })[] }[] = [
      {
        id: "traction",
        title: "Traction",
        icon: <TrendingUp className="h-5 w-5 text-rose-500" />,
        fields: [
          {
            label: "ARR",
            weight: getMetricCompleteness("ARR"),
            description: "Highlighting ARR or MRR will make your deal stand out to investors",
            missingLabel: "Add ARR"
          },
          {
            label: "Revenue Growth",
            weight: Math.max(getMetricCompleteness("Growth %"), getMetricCompleteness("Revenue Growth")),
            description: "Showing growth trends helps demonstrate your startup's momentum",
            missingLabel: "Add Growth"
          },
          {
            label: "Gross Margin",
            weight: Math.max(getMetricCompleteness("Gross Margin %"), getMetricCompleteness("Gross Margin")),
            description: "Demonstrating healthy margins will significantly strengthen your profile",
            missingLabel: "Add Margins"
          },
          {
            label: "LTV",
            weight: Math.max(getMetricCompleteness("LTV"), getMetricCompleteness("LTV (USD $)")),
            description: "Including lifetime value shows evidence of long-term sustainability",
            missingLabel: "Add LTV"
          },
          {
            label: "CAC",
            weight: Math.max(getMetricCompleteness("CAC"), getMetricCompleteness("CAC (USD $)")),
            description: "Clear acquisition costs demonstrate your capital efficiency",
            missingLabel: "Add CAC"
          },
          {
            label: "NRR",
            weight: Math.max(getMetricCompleteness("NRR %"), getMetricCompleteness("NRR")),
            description: "Net revenue retention is essential for showing SaaS scalability",
            missingLabel: "Add NRR"
          },
        ]
      },
      {
        id: "terms",
        title: "Terms",
        icon: <div className="h-5 w-5 text-amber-500 text-lg">💰</div>,
        fields: [
          { 
            label: "Fundraising Amount", 
            weight: !!currentRound?.fundraising_amount_usd ? 1.0 : 0, 
            description: "A clear fundraising ask is vital for focused investment discussions", 
            valueDisplay: currentRound?.fundraising_amount_usd ? `$${currentRound.fundraising_amount_usd.toLocaleString()}` : null 
          },
          { 
            label: "Instrument", 
            weight: (isFilled(currentRound?.instrument) || isFilled(currentRound?.instrument_type)) ? 1.0 : 0, 
            description: "Specifying the instrument type helps clarify the deal structure",
            valueDisplay: currentRound?.instrument || currentRound?.instrument_type 
          },
          { 
            label: "Valuation", 
            weight: (!!currentRound?.valuation_amount_usd || !!currentRound?.valuation_cap_usd) ? 1.0 : 0, 
            description: "Including a valuation or cap helps anchor your negotiations",
            valueDisplay: currentRound?.valuation_cap_usd ? `Cap: $${currentRound.valuation_cap_usd.toLocaleString()}` : (currentRound?.valuation_amount_usd ? `$${currentRound.valuation_amount_usd.toLocaleString()}` : null)
          },
        ]
      }
    ];

    return rawSections.map(section => {
        const weight = CATEGORY_WEIGHTS[section.id];
        const pointsPerField = section.fields.length > 0 ? weight / section.fields.length : 0;
        return {
            ...section,
            potentialPoints: weight,
            fields: section.fields.map(f => ({ 
              ...f, 
              isComplete: f.weight >= 1.0, 
              points: pointsPerField * f.weight 
            }))
        } as SectionData;
    });
  }, [deal]);

  const stats = useMemo(() => {
    let earnedPoints = 0;
    let totalPotentialPoints = 0;
    
    // We want to find the first missing field for the "top gap" display
    let topGap: { label: string; points: number } | null = null;

    completenessData.forEach(section => {
        totalPotentialPoints += section.potentialPoints;
        section.fields.forEach(f => {
            if (f.isComplete) {
                earnedPoints += f.points;
            } else {
                if (!topGap) {
                    topGap = { label: f.label, points: f.points };
                }
            }
        });
    });

    const percent = totalPotentialPoints > 0 ? Math.min(100, Math.round((earnedPoints / totalPotentialPoints) * 100)) : 0;
    const completedFields = completenessData.reduce((acc, s) => acc + s.fields.filter(f => f.isComplete).length, 0);
    const totalFields = completenessData.reduce((acc, s) => acc + s.fields.length, 0);
    const missingCount = totalFields - completedFields;

    // Use integer for potential improvement to avoid long decimals
    const potentialImprovement = totalPotentialPoints - earnedPoints;

    return { 
      percent, 
      completedFields, 
      totalFields, 
      earnedPoints,
      totalPotentialPoints,
      potentialImprovement, 
      missingCount,
      topGap
    };
  }, [completenessData]);

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
      
      {/* Header */}
      <div className="space-y-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to Deal
        </button>
        <div>
          <h1 className="text-2xl font-bold text-foreground">Deal Completeness</h1>
          <p className="text-muted-foreground">See how your deal profile stacks up against high-performing pitch decks</p>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Score Card */}
        <Card className="p-6 flex flex-col items-center justify-center text-center space-y-3 rounded-2xl border-border">
            <div className="text-4xl font-extrabold text-tag-text">{stats.percent}%</div>
            <Progress value={stats.percent} className="h-2 w-full bg-muted/30 [&>div]:bg-tag-text" />
            <div className="text-sm font-medium text-muted-foreground">
                {stats.completedFields} of {stats.totalFields} fields complete
            </div>
            {stats.topGap && (
              <div className="text-xs font-semibold text-tag-text">
                  Top gap: <span className="underline decoration-dotted">{stats.topGap.label} (+{formatPoints(stats.topGap.points)} pts)</span>
              </div>
            )}
        </Card>

        {/* Potential Points */}
        <Card className="p-6 flex flex-col items-center justify-center text-center space-y-2 rounded-2xl border-border">
            <TrendingUp className="h-8 w-8 text-tag-text mb-1" />
            <div className="text-3xl font-bold text-tag-text">+{formatPoints(stats.potentialImprovement)} pts</div>
            <div className="text-sm font-medium text-muted-foreground">Potential score improvement</div>
        </Card>

        {/* Missing Fields */}
        <Card className="p-6 flex flex-col items-center justify-center text-center space-y-2 rounded-2xl border-border">
             <Star className="h-8 w-8 text-tag-text mb-1" />
            <div className="text-3xl font-bold text-tag-text">{stats.missingCount}</div>
            <div className="text-sm font-medium text-muted-foreground">Missing fields vs top decks</div>
        </Card>
      </div>

      {/* Sections Cards */}
      <div className="space-y-6">
        {/* Traction Section */}
        {(() => {
          const section = completenessData.find(s => s.id === "traction");
          if (!section) return null;
          const sectionComplete = section.fields.filter(f => f.isComplete).length;
          const sectionTotal = section.fields.length;
          const sectionPercent = Math.round((sectionComplete / sectionTotal) * 100);
          const sectionPotential = section.fields.reduce((acc, f) => !f.isComplete ? acc + f.points : acc, 0);

          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-rose-500" />
                  <h3 className="text-xl font-bold text-foreground">Traction</h3>
                  <Badge variant="secondary" className="bg-badge-bg text-badge-text border border-badge-text/25">
                    +{formatPoints(sectionPotential)} pts potential
                  </Badge>
                </div>
                <div className="flex items-center gap-3">
                   <div className="text-sm font-medium text-muted-foreground">
                      {sectionComplete}/{sectionTotal} fields complete
                  </div>
                  <div className="text-sm font-bold text-badge-text bg-badge-bg border border-badge-text/25 px-2 py-1 rounded-lg">
                      {sectionPercent}%
                  </div>
                </div>
              </div>
              <MetricsSection
                dealId={deal.id!}
                canEdit={canEdit}
                metrics={metricsForCompleteness as any}
                onRefreshed={onRefreshed}
                toast={(opts) => console.log(opts)} // Simple sink for now
                isEditing={activeEditing === "traction"}
                onEditingChange={(editing) => setActiveEditing(editing ? "traction" : null)}
                dealCurrency={deal.currency ?? 'USD'}
              />
            </div>
          );
        })()}

        {/* Terms Section */}
        {(() => {
          const section = completenessData.find(s => s.id === "terms");
          if (!section) return null;
          const sectionComplete = section.fields.filter(f => f.isComplete).length;
          const sectionTotal = section.fields.length;
          const sectionPercent = Math.round((sectionComplete / sectionTotal) * 100);
          const sectionPotential = section.fields.reduce((acc, f) => !f.isComplete ? acc + f.points : acc, 0);

          return (
            <div className="space-y-4">
              <div className="flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                   <div className="h-5 w-5 text-amber-500 text-lg">💰</div>
                  <h3 className="text-xl font-bold text-foreground">Terms</h3>
                  <Badge variant="secondary" className="bg-badge-bg text-badge-text border border-badge-text/25">
                    +{formatPoints(sectionPotential)} pts potential
                  </Badge>
                </div>
                <div className="flex items-center gap-3">
                   <div className="text-sm font-medium text-muted-foreground">
                      {sectionComplete}/{sectionTotal} fields complete
                  </div>
                  <div className="text-sm font-bold text-badge-text bg-badge-bg border border-badge-text/25 px-2 py-1 rounded-lg">
                      {sectionPercent}%
                  </div>
                </div>
              </div>
              
              <FundingMilestones
                rounds={deal.funding_rounds ?? []}
                currentRoundId={deal.current_round?.id ?? null}
                canEdit={canEdit}
                dealId={deal.id}
                onRefresh={() => onRefreshed(deal)}
              />
            </div>
          );
        })()}
      </div>
    </div>
  );
};
