import { useState, useEffect, useMemo, useRef } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { dealService } from '@/services/dealService';
import { getAiScore, saveMyInvestorScore, getCommunityScore } from '@/services/scoringService';
import Markdown from '@/components/Markdown';
import HeatSlider from '@/components/HeatSlider';
import {
  AiScore,
  MyInvestorScore,
  CommunityScore,
  CategoryKey,
  CATEGORY_LABELS,
  CATEGORY_ORDER
} from '@/types/scoring';
import { useNavigate } from 'react-router-dom';

interface DealScoreBreakdownProps {
  dealId: string;
  isOpen: boolean;
  onClose: () => void;
  initialTab?: 'ai' | 'my' | 'investors';
  onScoreUpdate?: (score: MyInvestorScore) => void;
  onImproveScore?: () => void;
}

const DEFAULT_WEIGHTS: Record<string, number> = {
  business: 0.14,
  market: 0.13,
  team: 0.13,
  traction: 0.15,
  unit_economics: 0.13,
  defensibility: 0.13,
  signals: 0.10,
  valuation: 0.09,
  governance: 0.10,
};

const MIN_CATEGORIES_FOR_OVERALL = 3;
const REMARKS_PAGE_SIZE = 25;

export const DealScoreBreakdown = ({
  dealId,
  isOpen,
  onClose,
  initialTab = 'ai',
  onScoreUpdate,
  onImproveScore
}: DealScoreBreakdownProps) => {
  const { user, roleTags } = useAuth();
  const baselineRef = useRef<MyInvestorScore | null>(null);
  const { toast } = useToast();
  const navigate = useNavigate();

  const isInvestor = roleTags.isInvestor || roleTags.isConnector;
  const isFounder = roleTags.isFounder;
  const isGuest = !user;

  const [nudgeMyTab, setNudgeMyTab] = useState(false);
  const nudgeTimerRef = useRef<number | null>(null);

  const [activeTab, setActiveTab] = useState<'ai' | 'my' | 'investors'>(initialTab);
  const [aiScore, setAiScore] = useState<AiScore | null>(null);
  const [myScore, setMyScore] = useState<MyInvestorScore | null>(null);
  const [investorScore, setCommunityScore] = useState<CommunityScore | null>(null);
  const [editingScore, setEditingScore] = useState<MyInvestorScore | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [savingCat, setSavingCat] = useState<Record<CategoryKey, boolean>>({} as any);

  // Community sidebar state (only when activeTab === 'investors')
  const [openRemarksFor, setOpenRemarksFor] = useState<CategoryKey | null>(null);
  const [remarksPage, setRemarksPage] = useState(1);

  // UI state for AI/My tabs
  const [expandedCategory, setExpandedCategory] = useState<CategoryKey | null>(CATEGORY_ORDER[0]);
  const [expandedText, setExpandedText] = useState<Set<string>>(new Set());
  const [dirtyCategories, setDirtyCategories] = useState<Set<CategoryKey>>(new Set());

  const BADGE_SET = "h-5 px-2 text-[11px] bg-badge-bg text-badge-text border border-badge-text/20";
  const BADGE_UNSET = "h-5 px-2 text-[11px] bg-amber-50  text-amber-700  border border-amber-200";

  const GUIDING_QUESTIONS: Record<CategoryKey, string> = {
  business: "Is this product/service 10× better than alternatives? Is it a painkiller or a cure?",
  unit_economics: "Is the revenue model attractive — high price points, healthy margins, and expansion potential?",
  market: "Is the market large and growing? Are buyers willing to pay? What are sales cycles like?",
  traction: "What is their revenue? Are revenue and users growing quickly?",
  defensibility: "What advantage do they have — patents/IP, deep expertise, data moats, capital, or profits?",
  team: "Are the founders accomplished? Prior venture-backed builds/exits? Deep industry knowledge?",
  valuation: "Is valuation attractive vs. traction/progress/growth? Fair vs. comparable startups?",
  signals: "Any standout signals (e.g., VC backing, credible accelerators)?",
  governance: "Is there proper corporate governance and board structure in place?",
};

  const GuideLine = ({ text }: { text: string }) => (
    <div className="mt-1 inline-flex items-center gap-1.5 rounded-full border border-muted/60 bg-muted/40 px-2.5 py-1 text-[12px] leading-tight text-foreground/85">
      <HelpCircle className="h-3.5 w-3.5 opacity-70" />
      <span className="font-semibold">Guide:</span>
      <span className="font-medium">{text}</span>
    </div>
  );


  const renderMyScoreBadge = (score: number | null | undefined) => (
    <Badge
      variant="outline"
      className={(score ?? null) === null ? BADGE_UNSET : BADGE_SET}
      title={(score ?? null) === null ? "No score yet" : `Your score: ${score}/100`}
    >
      {(score ?? null) === null ? "Not set" : `${score}/100`}
    </Badge>
  );
  // ---------- data ----------
  useEffect(() => {
    if (isOpen) loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, dealId]);

  useEffect(() => {
    if (isOpen && initialTab) setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [aiData, myHuman, communityData] = await Promise.all([
        getAiScore(dealId),
        isInvestor ? dealService.getMyInvestorScore(dealId) : Promise.resolve(null),
        getCommunityScore(dealId),
      ]);

      setAiScore(aiData);
      setCommunityScore(communityData);

      // baseline for "my" tab
      const base: MyInvestorScore = {
        overall: null,
        lastEdited: myHuman?.created_at ?? '',
        byCategory: CATEGORY_ORDER.reduce((acc, c) => {
          // important: DO NOT seed with AI score here
          acc[c] = { score: null, note: '' };
          return acc;
        }, {} as MyInvestorScore['byCategory']),
      };
      if (myHuman?.items?.length) {
        myHuman.items.forEach(it => {
          base.byCategory[it.category_key] = {
            score: Math.max(0, Math.min(100, Math.round(it.score))),
            note: (it.reason ?? '').trim(),
          };
        });
      }

      base.overall = recomputeOverall(base.byCategory);

      setMyScore(base);
      setEditingScore(base);
      baselineRef.current = JSON.parse(JSON.stringify(base));

      // mark investor-adjusted vs AI
      const dirty = new Set<CategoryKey>();
      if (aiData) {
        CATEGORY_ORDER.forEach(c => {
          const aiVal = aiData.byCategory[c]?.score;
          const mineVal = base.byCategory[c].score;
          if (typeof mineVal === 'number' && mineVal !== aiVal) dirty.add(c);
        });
      }
      setDirtyCategories(dirty);

      const firstUnscored = CATEGORY_ORDER.find(c => base.byCategory[c].score == null);
      setExpandedCategory(firstUnscored ?? CATEGORY_ORDER[0]);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  // ---------- helpers ----------
  const firstParagraph = (md?: string) =>
    (md || '').split(/\n\s*\n/)[0] || '';

  const aiSummaryText = (md?: string, expand = false) => {
    const body = expand ? (md || '') : firstParagraph(md);
    return `**AI Summary:** ${body || ''}`;
  };


  const toSnake = (k: string) =>
    k.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());

  const recomputeOverall = (scoresByCategory?: MyInvestorScore['byCategory']): number | null => {
    if (!scoresByCategory) return null;
    const present: [CategoryKey, number][] = CATEGORY_ORDER
      .map((k) => [k, scoresByCategory[k]?.score] as [CategoryKey, number | null])
      .filter(([, v]) => typeof v === 'number') as [CategoryKey, number][];

    if (present.length < MIN_CATEGORIES_FOR_OVERALL) return null;

    let weights: Record<string, number> = {};
    present.forEach(([k]) => {
      const w = DEFAULT_WEIGHTS[k] ?? DEFAULT_WEIGHTS[toSnake(k)] ?? 0;
      weights[k] = w;
    });

    const sumW = Object.values(weights).reduce((s, n) => s + n, 0);
    if (sumW <= 0) present.forEach(([k]) => (weights[k] = 1));

    const normFactor = Object.values(weights).reduce((s, n) => s + n, 0);
    let overall = 0;
    present.forEach(([k, val]) => { overall += (weights[k] / normFactor) * val; });
    return Math.round(overall);
  };

  const isRealReason = (s?: string | null) =>
    !!(s && s.trim() && s.trim() !== '—');

  // ---------- AI/My actions ----------
  const handleTabChange = (v: string) => {
    setActiveTab(v as any);
    if (v !== 'investors') setOpenRemarksFor(null);

    if (isInvestor && v === 'ai') {
      setNudgeMyTab(true);
      if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = window.setTimeout(() => setNudgeMyTab(false), 4000);
    } else {
      setNudgeMyTab(false);
    }
  };

  useEffect(() => {
    if (!isInvestor) return;
    if (isOpen && activeTab === 'ai') {
      setNudgeMyTab(true);
      if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = window.setTimeout(() => setNudgeMyTab(false), 4000);
    }
    return () => {
      if (nudgeTimerRef.current) window.clearTimeout(nudgeTimerRef.current);
    };
  }, [isOpen, activeTab, isInvestor]);

  const updateScore = (category: CategoryKey, score: number | null) => {
    if (!editingScore) return;
    const next: MyInvestorScore = {
      ...editingScore,
      byCategory: {
        ...editingScore.byCategory,
        [category]: { ...editingScore.byCategory[category], score }
      }
    };

    const aiVal = aiScore?.byCategory[category]?.score;
    setDirtyCategories((prev) => {
      const n = new Set(prev);
      if (aiVal == null) {
        if (score != null) n.add(category);
      } else {
        if (score === aiVal) n.delete(category);
        else n.add(category);
      }
      return n;
    });

    next.overall = recomputeOverall(next.byCategory);
    setEditingScore(next);
  };

  const updateNote = (category: CategoryKey, note: string) => {
    if (!editingScore) return;
    setEditingScore({
      ...editingScore,
      byCategory: { ...editingScore.byCategory, [category]: { ...editingScore.byCategory[category], note } }
    });
  };

  const saveScores = async () => {
    if (!isInvestor || !editingScore) return;
    setSaving(true);
    try {
      const baseline = baselineRef.current;
      const itemsToSend: Array<{ category_key: CategoryKey; category_label: string; score: number; reason: string }> = [];

      for (const cat of CATEGORY_ORDER) {
        const mine = editingScore.byCategory[cat];
        const hasScore = typeof mine.score === 'number';
        if (!hasScore) continue;

        const prev = baseline?.byCategory?.[cat];
        const prevScore = typeof prev?.score === 'number' ? prev!.score : null;
        const scoreChanged = prevScore === null ? true : mine.score !== prevScore;
        const reasonOk = isRealReason(mine.note);

        if (scoreChanged || reasonOk) {
          itemsToSend.push({
            category_key: cat,
            category_label: CATEGORY_LABELS[cat],
            score: Math.max(0, Math.min(100, Math.round(mine.score!))),
            reason: reasonOk ? mine.note.trim() : '—',
          });
        }
      }

      if (!itemsToSend.length) {
        toast({ description: 'Add a brief reason or adjust at least one slider before saving.', variant: 'destructive' });
        setSaving(false);
        return;
      }

      const overall = editingScore.overall ?? null;

      await saveMyInvestorScore(dealId, { overall, items: itemsToSend } as any, user.id);

      setMyScore(editingScore);
      baselineRef.current = JSON.parse(JSON.stringify(editingScore));
      onScoreUpdate?.(editingScore);
      toast({ description: 'Your scores were saved.' });
    } catch (error) {
      toast({ description: 'Failed to save scores. Please try again.', variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const toggleExpandText = (key: string) => {
    setExpandedText((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const saveOneCategory = async (category: CategoryKey) => {
    if (!isInvestor || !editingScore || !user) return;
    const mine = editingScore.byCategory[category];
    const hasScore = typeof mine.score === 'number';
    const reasonOk = isRealReason(mine.note);
    if (!hasScore && !reasonOk) {
      toast({ description: 'Add a score or a brief reason before saving this section.', variant: 'destructive' });
      return;
    }

    setSavingCat((s) => ({ ...s, [category]: true }));
    try {
      const item = {
        category_key: category,
        category_label: CATEGORY_LABELS[category],
        score: hasScore ? Math.max(0, Math.min(100, Math.round(mine.score!))) : 0,
        reason: reasonOk ? mine.note.trim() : '—',
      };

      const overall = editingScore.overall ?? recomputeOverall(editingScore.byCategory);

      await saveMyInvestorScore(dealId, { overall, items: [item] } as any, user.id);

      // update baseline so future diffs work as expected
      const nextBaseline = baselineRef.current ? JSON.parse(JSON.stringify(baselineRef.current)) : editingScore;
      if (nextBaseline) {
        nextBaseline.byCategory[category] = { score: mine.score ?? null, note: mine.note ?? '' };
        nextBaseline.overall = overall ?? null;
        baselineRef.current = nextBaseline;
      }

      // “dirty” highlight logic vs AI
      const aiVal = aiScore?.byCategory[category]?.score;
      setDirtyCategories((prev) => {
        const n = new Set(prev);
        if (aiVal == null) {
          if (mine.score != null) n.add(category);
        } else {
          if (mine.score === aiVal) n.delete(category);
          else n.add(category);
        }
        return n;
      });

      setMyScore(editingScore);
      onScoreUpdate?.(editingScore);
      toast({ description: `Saved ${CATEGORY_LABELS[category]} section.` });
    } catch (e) {
      toast({ description: 'Failed to save this section. Please try again.', variant: 'destructive' });
    } finally {
      setSavingCat((s) => ({ ...s, [category]: false }));
    }
  };

  const overallBadgeText = useMemo(() => {
    switch (activeTab) {
      case 'ai': return `AI Overall: ${aiScore?.overall ?? 0}/100`;
      case 'my': return `My Overall: ${editingScore?.overall ?? 'Not set'}/100`;
      case 'investors': return `Avg Overall: ${investorScore?.overall ?? 0}/100 (n=${investorScore?.sampleSize ?? 0})`;
      default: return '';
    }
  }, [activeTab, aiScore?.overall, editingScore?.overall, investorScore?.overall, investorScore?.sampleSize]);

  const hasInvestorScores = (investorScore?.sampleSize ?? 0) > 0;

  // ---------- community helpers ----------
  const remarksCountFor = (category: CategoryKey) => {
    const list = (investorScore?.individualScores ?? [])
      .map(inv => inv.byCategory[category])
      .filter(Boolean) as Array<{ score?: number | null; reason?: string | null }>;
    return list.filter(c => (typeof c.score === 'number' && c.score > 0) || (c.reason ?? '').trim()).length;
  };

  const openRemarks = (cat: CategoryKey) => { setOpenRemarksFor(cat); setRemarksPage(1); };
  const closeRemarks = () => setOpenRemarksFor(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openRemarksFor) closeRemarks();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openRemarksFor]);

  useEffect(() => {
    if (!loading && activeTab === 'investors' && !hasInvestorScores) {
      setActiveTab('ai');
    }
  }, [loading, activeTab, hasInvestorScores]);

  // ---------- loading skeleton ----------
  if (loading) {
    return (
      <Dialog open={isOpen} onOpenChange={onClose}>
        <DialogContent className="w-full max-w-[95vw] lg:max-w-[1120px]">
          <div className="max-h-[90vh] min-h-[60vh] overflow-y-auto p-8">
            <div className="animate-pulse">
              <div className="h-6 bg-muted rounded w-48 mb-4"></div>
              <div className="space-y-4">
                {[...Array(7)].map((_, i) => (
                  <div key={i} className="h-12 bg-muted rounded"></div>
                ))}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  // ---------- render ----------
  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      {/* Bigger, stable dialog: width & height locked so tabs/side panel don’t change size */}
      <DialogContent className="w-full max-w-[95vw] lg:max-w-[1120px] max-w-none pr-10">
        <div className="max-h-[90vh] min-h-[60vh] overflow-y-auto overflow-x-hidden pr-2">
          <DialogHeader className="pr-12">
            <div className="flex items-center justify-between">
              <DialogTitle>Deal Score Breakdown</DialogTitle>
              <Badge variant="outline" className="ml-4">{overallBadgeText}</Badge>
            </div>
          </DialogHeader>

          <div className="relative overflow-hidden">
            <Tabs value={activeTab} onValueChange={handleTabChange} className="mt-4">
              <TabsList className={`grid w-full ${1 + (isInvestor ? 1 : 0) + (isFounder && hasInvestorScores ? 1 : 0) === 3 ? 'grid-cols-3' : (1 + (isInvestor ? 1 : 0) + (isFounder && hasInvestorScores ? 1 : 0)) === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                <TabsTrigger value="ai">AI</TabsTrigger>
                {isInvestor && (
                  <TabsTrigger
                    value="my"
                    className={nudgeMyTab ? 'relative ring-2 ring-primary ring-offset-2 animate-pulse' : ''}
                    onMouseEnter={() => setNudgeMyTab(false)}
                  >
                    My Score
                    {nudgeMyTab && (
                      <span className="absolute -top-2 -right-2 text-[10px] bg-primary text-primary-foreground px-1.5 py-0.5 rounded">
                        ✨ your take →
                      </span>
                    )}
                  </TabsTrigger>
                )}
                {isFounder && hasInvestorScores && <TabsTrigger value="investors">Investors</TabsTrigger>}
              </TabsList>

              {/* AI */}
              <TabsContent value="ai" className="space-y-4 mt-6 overflow-x-hidden">
                {onImproveScore && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-amber/30 bg-amber-bg px-4 py-2.5">
                    <span className="text-sm text-foreground/90">
                      Want a higher score? Add missing deal information.
                    </span>
                    <button
                      type="button"
                      onClick={onImproveScore}
                      className="inline-flex items-center gap-1 rounded-lg bg-amber px-3.5 py-2 text-sm font-semibold text-background shadow-sm hover:bg-amber/90 active:bg-amber/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber/60 focus-visible:ring-offset-2 focus-visible:ring-offset-background transition-colors"
                    >
                      Improve Score
                      <span aria-hidden>→</span>
                    </button>
                  </div>
                )}
                <div className="space-y-3">
                  {CATEGORY_ORDER.map((category) => {
                    const categoryData = aiScore?.byCategory[category];
                    if (!categoryData) return null;
                    const expanded = expandedText.has(category);

                    return (
                      <div key={category} className="border border-muted/40 rounded-2xl bg-card shadow-sm p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1">
                            <div className="flex items-center gap-3">
                              <span className="font-medium text-foreground">{CATEGORY_LABELS[category]}</span>
                              <Badge variant="secondary">{categoryData.score}/100</Badge>
                            </div>
                            <GuideLine text={GUIDING_QUESTIONS[category]} />
                          </div>
                        </div>


                        <Markdown className="text-sm text-foreground/90 mt-3">
                          {aiSummaryText(categoryData.rationale, expanded)}
                        </Markdown>

                        <button
                          type="button"
                          onClick={() => toggleExpandText(category)}
                          className="mt-2 text-xs underline underline-offset-2 text-tag-text hover:opacity-80"
                        >
                          {expanded ? 'Show less' : 'Read more'}
                        </button>
                      </div>

                    );
                  })}
                </div>
              </TabsContent>

              {/* My Score */}
              {isInvestor && (
                <TabsContent value="my" className="space-y-4 mt-6 overflow-x-hidden">
                  {!editingScore ? (
                    <div className="text-sm text-muted-foreground">No scoring available.</div>
                  ) : (
                    <>
                      {/* local constant for counter limit */}
                      {(() => {
                        const MAX_NOTE = 600; return (
                          <div className="space-y-4">
                            {CATEGORY_ORDER.map((category) => {
                              const mine = editingScore.byCategory[category];
                              const aiCat = aiScore?.byCategory[category];
                              const expanded = expandedCategory === category;

                              const isAiValue =
                                aiCat?.score != null &&
                                (mine.score == null || mine.score === aiCat.score) &&
                                !dirtyCategories.has(category);

                              const note = mine.note ?? "";
                              const noteEmpty = !isRealReason(note);

                              return (
                                <div
                                  key={category}
                                  className="border border-muted/40 rounded-2xl bg-card shadow-sm p-4 space-y-3"
                                >
                                  {/* Section header (click to expand) */}
                                  <div
                                    className="flex items-start justify-between cursor-pointer"
                                    onClick={() => setExpandedCategory(expanded ? null : category)}
                                  >
                                    <div className="flex-1 pr-3">
                                      <div className="flex items-center gap-2">
                                        <span className="font-medium">{CATEGORY_LABELS[category]}</span>
                                        {renderMyScoreBadge(mine.score ?? null)}
                                      </div>
                                      <GuideLine text={GUIDING_QUESTIONS[category]} />
                                    </div>
                                    <ChevronDown className={`h-4 w-4 mt-1.5 transition-transform ${expanded ? "rotate-180" : ""}`} />
                                  </div>


                                  {expanded && (
                                    <>
                                      {/* Slider */}
                                      <div className="pt-3">
                                        <HeatSlider
                                          value={mine.score ?? (aiCat ? aiCat.score ?? 0 : 0)}
                                          onChange={(v) => updateScore(category, v)}
                                          emphasized={!isAiValue}
                                        />
                                        <div className="flex justify-between text-xs text-muted-foreground mt-1">
                                          <span>0</span>
                                          <span>
                                            {mine.score ?? (aiCat ? aiCat.score : "-")} / 100
                                          </span>
                                          <span>100</span>
                                        </div>
                                      </div>

                                      {/* NOTE INPUT — single visible box (wrapper only) */}
                                      <div
                                        className={[
                                          "relative rounded-xl transition-colors",
                                          noteEmpty
                                            ? "bg-amber-50/50 border-2 border-dashed border-amber-300"
                                            : "bg-white border border-muted/60",
                                          "hover:border-primary/50",
                                          // ring on focus, but wrapper only
                                          "focus-within:ring-2 focus-within:ring-primary/30",
                                          // keep wrapper border visible (no need to hide since the textarea has none now)
                                        ].join(" ")}
                                      >
                                        {/* Floating header & counter */}
                                        <div className="flex items-center justify-between px-3 pt-2">
                                          <div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
                                            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2">
                                              <path d="M12 20h9" /><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z" />
                                            </svg>
                                            <span>Your note</span>
                                            {noteEmpty && <span className="text-amber-700">(optional)</span>}
                                          </div>
                                          <div className="text-[11px] text-muted-foreground">
                                            {note.length}/{MAX_NOTE}
                                          </div>
                                        </div>

                                        {/* The textarea itself: totally borderless/ringless/transparent */}
                                        <Label htmlFor={`note-${category}`} className="sr-only">
                                          Note for {CATEGORY_LABELS[category]}
                                        </Label>
                                        <label htmlFor={`note-${category}`} className="sr-only">
                                          Note for {CATEGORY_LABELS[category]}
                                        </label>
                                        <textarea
                                          id={`note-${category}`}
                                          placeholder="Type a brief reason for your score…"
                                          value={note}
                                          maxLength={MAX_NOTE}
                                          onChange={(e) => updateNote(category, e.target.value)}
                                          onKeyDown={(e) => {
                                            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                                              e.preventDefault();
                                              saveOneCategory(category);
                                            }
                                          }}
                                          className={[
                                            // kill all visuals from the element itself
                                            "!border-0 !outline-none !ring-0 focus:!border-0 focus:!outline-none focus:!ring-0",
                                            "shadow-none focus:shadow-none",
                                            "appearance-none [-webkit-appearance:none] bg-transparent",
                                            // keep it visually inside the wrapper
                                            "rounded-[inherit]",
                                            // sizing/spacing
                                            "block w-full resize-none px-3 pb-10 pt-1 min-h-[96px] text-foreground",
                                            // hide platform scrollbars/resizer where they look noisy
                                            "[&::-webkit-resizer]:hidden",
                                            "[&::-webkit-scrollbar]:w-0 [&::-webkit-scrollbar]:h-0",
                                          ].join(" ")}
                                          style={{
                                            boxShadow: "none",
                                            outline: "none",
                                            WebkitAppearance: "none",
                                            backgroundClip: "padding-box",
                                          }}
                                          aria-describedby={`note-help-${category}`}
                                        />
                                        {/* Helper + compact Save (pinned) */}
                                        <div id={`note-help-${category}`} className="absolute left-3 bottom-2 text-[11px] text-muted-foreground">
                                          Press <kbd className="px-1 py-0.5 rounded bg-muted">⌘⏎</kbd>/<kbd className="px-1 py-0.5 rounded bg-muted">Ctrl⏎</kbd> to save
                                        </div>
                                        <div className="absolute right-2 bottom-2">
                                          <Button
                                            size="sm"
                                            onClick={() => saveOneCategory(category)}
                                            disabled={!!savingCat[category]}
                                            className="h-7 px-3"
                                          >
                                            {savingCat[category] ? "Saving…" : "Save"}
                                          </Button>
                                        </div>
                                      </div>


                                      {/* “missing reason” hint */}
                                      {(!isRealReason(mine.note) && !dirtyCategories.has(category)) && (
                                        <p className="text-xs text-muted-foreground mt-1">
                                          Add a brief reason or adjust the slider to include this category in your submission.
                                        </p>
                                      )}

                                      {/* AI rationale (kept) */}
                                      <Markdown className="text-xs text-muted-foreground">
                                        {expandedText.has(`${category}-my`)
                                          ? aiSummaryText(aiCat?.rationale ?? "", true)
                                          : aiSummaryText(aiCat?.rationale ?? "", false)}
                                      </Markdown>
                                    </>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )
                      })()}
                      {/* Bottom action row */}
                      <div className="flex justify-between items-center pt-4 border-t">
                        <Button type="button" variant="outline" onClick={() => onClose()}>
                          Cancel
                        </Button>
                        <Button onClick={saveScores} disabled={saving}>
                          {saving ? "Saving..." : "Save my scores"}
                        </Button>
                      </div>
                    </>
                  )}
                </TabsContent>
              )}

              {/* Investors */}
              {isFounder && hasInvestorScores && (
                <TabsContent value="investors" className="mt-6 overflow-x-hidden">
                  {!investorScore || (investorScore.sampleSize ?? 0) === 0 ? (
                    <div className="text-sm text-muted-foreground text-center py-6">
                      No investors scores yet.
                    </div>
                  ) : (
                    <>
                      <p className="text-sm text-muted-foreground text-center mb-4">
                        Average from {investorScore.sampleSize} investors
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {CATEGORY_ORDER.map((category) => {
                          const avg = investorScore.avgByCategory[category] ?? 0;
                          const pct = Math.max(0, Math.min(100, avg));
                          const count = remarksCountFor(category);

                          return (
                            <button
                              key={category}
                              type="button"
                              onClick={() => openRemarks(category)}
                              className="text-left border border-muted/40 rounded-2xl bg-card shadow-sm
                                         hover:shadow md:hover:shadow-md transition
                                         focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                            >
                              <div className="p-3 pb-2 flex items-center justify-between">
                                <div className="font-medium text-sm">{CATEGORY_LABELS[category]}</div>
                                <div className="flex items-center gap-2">
                                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full
                                                    bg-badge-bg text-badge-text text-[11px] px-1.5">
                                    {count}
                                  </span>
                                  <Badge variant="secondary">{Math.round(avg)}/100</Badge>
                                </div>
                              </div>

                              <div className="px-3 pb-3">
                                <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                                  <div className="h-1.5 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                                </div>
                                <div className="text-[11px] text-muted-foreground mt-2">
                                  Click to view remarks
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </>
                  )}
                </TabsContent>
              )}
            </Tabs>

            {/* Sidebar ONLY when on Community tab */}
            {activeTab === 'investors' && openRemarksFor && (
              <>
                {/* internal backdrop — click to close */}
                <button
                  onClick={closeRemarks}
                  aria-label="Close remarks panel"
                  className="fixed inset-0 z-30 bg-black/10 cursor-default"
                />
                {/* slide-over panel */}
                <div
                  className="fixed right-0 top-0 bottom-0 z-40 w-full sm:w-[380px] bg-card border-l shadow-xl flex flex-col"
                  role="dialog"
                  aria-modal="false"
                >
                  {/* Header */}
                  <div className="p-4 border-b flex items-center justify-between">
                    <div>
                      <div className="text-sm text-muted-foreground">Investors remarks</div>
                      <div className="font-medium">{CATEGORY_LABELS[openRemarksFor]}</div>
                    </div>
                    <Button variant="ghost" size="sm" onClick={closeRemarks}>Close</Button>
                  </div>

                  {/* Summary */}
                  {investorScore && (() => {
                    const avg = Math.round(investorScore.avgByCategory[openRemarksFor] ?? 0);
                    const pct = Math.max(0, Math.min(100, avg));
                    const total = investorScore.sampleSize ?? 0;
                    return (
                      <div className="px-4 py-3 border-b space-y-2">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-muted-foreground">Average</span>
                          <Badge variant="secondary">{avg}/100</Badge>
                        </div>
                        <div className="w-full bg-muted rounded-full h-1.5 overflow-hidden">
                          <div className="h-1.5 rounded-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                        <div className="text-xs text-muted-foreground">
                          From {total} investor{total === 1 ? '' : 's'}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Scrollable remarks */}
                  <div className="flex-1 overflow-y-auto p-4 space-y-2">
                    {(() => {
                      const all = (investorScore?.individualScores ?? [])
                        .map(inv => ({ inv, cat: inv.byCategory[openRemarksFor] }))
                        .filter(x => x.cat && ((typeof x.cat.score === 'number' && x.cat.score > 0) || (x.cat.reason ?? '').trim()));

                      const end = remarksPage * REMARKS_PAGE_SIZE;
                      const pageItems = all.slice(0, end);

                      if (all.length === 0) {
                        return (
                          <div className="text-sm text-muted-foreground text-center py-10">
                            No investor feedback yet for this category.
                          </div>
                        );
                      }

                      return (
                        <>
                          {pageItems.map(({ inv, cat }) => (
                            <div key={inv.investorId} className="rounded-2xl border border-muted/40 bg-background p-3 shadow-sm">
                              <div className="flex items-center justify-between">
                                <div className="text-xs">
                                  <div className="font-medium">{inv.investorName ?? 'Investor'}</div>
                                  {inv.organizationName && (
                                    <div className="text-muted-foreground">{inv.organizationName}</div>
                                  )}
                                </div>
                                <Badge variant="outline" className="text-xs">{cat!.score}/100</Badge>
                              </div>
                              {cat!.reason && <p className="mt-2 text-sm leading-relaxed">“{cat!.reason}”</p>}
                              <div className="text-[11px] text-muted-foreground mt-2">
                                {new Date(inv.lastEdited).toLocaleDateString()}
                              </div>
                            </div>
                          ))}

                          {end < all.length && (
                            <div className="flex justify-center pt-2">
                              <Button variant="outline" size="sm" onClick={() => setRemarksPage(p => p + 1)}>
                                Load more ({all.length - end} left)
                              </Button>
                            </div>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              </>
            )}
          </div>

          {isGuest && activeTab === 'my' && (
            <div className="mt-4 p-4 bg-muted rounded-lg text-center">
              <p className="text-sm text-muted-foreground mb-3">
                Sign in to score this deal and see investors scores
              </p>
              <Button onClick={() => navigate('/login')}>Sign in to score this deal</Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
