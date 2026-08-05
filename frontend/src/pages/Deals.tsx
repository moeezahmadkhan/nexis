import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dealService, DealListItemDto, DEAL_PIPELINE_STAGES, normalizeFundingStage } from "@/services/dealService";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { investorDealService } from "@/services/investorDealService";
import { getUnverifiedForFounder } from "@/services/pitchDeckService";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { ArrowRight, ArrowDown, Minus, ArrowUpDown, ArrowUp, ArrowDown as ArrowDownIcon, ChevronDown, ChevronUp } from "lucide-react";
import { codeToName } from "@/lib/country_codes";
import { Calendar, Grid, LayoutList, Plus, Search, MapPin, Star, ChevronLeft, ChevronRight } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

type DealRow = DealListItemDto & {
  funding_goal_display: string | null;

  // investor-only + common
  ai_score?: number | null;
  annual_revenue_usd?: string | null;
  is_currently_raising?: boolean | null;

  my_is_owner?: boolean;            // founder owns this deal
  my_is_uploader?: boolean;         // I uploaded it
  my_in_pipeline?: boolean;         // I’ve added it to “My Deals”
  my_pipeline_stage?: StageLabel | null; // my/investor pipeline stage
  my_pipeline_id?: string | null;   // investor_deal_id (if any)

  // latest funding stage label (normalized)
  stage?: string | null;
  ui_stage?: StageLabel | null;
  created_at?: string | null;
};

const formatDate = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString();
};

type StageLabel = typeof DEAL_PIPELINE_STAGES[number];

type PipelineStageApi =
  | 'new'
  | 'in_review'
  | 'in_diligence'
  | 'funding'
  | 'investment'
  | 'closed'
  | 'dropped';

const API_TO_LABEL: Record<PipelineStageApi, StageLabel> = {
  new: 'New Deal',
  in_review: 'In Review',
  in_diligence: 'In Diligence',
  funding: 'Funding/Investment',
  investment: 'Funding/Investment',
  closed: 'Closed',
  dropped: 'Dropped',
};

const aiScoreClasses = (n: number) => {
  if (n < 30) return "bg-destructive-bg/40 text-destructive ring-destructive/40";
  if (n < 60) return "bg-amber-bg/40 text-amber ring-amber/40 font-bold";
  if (n <= 80) return "bg-badge-bg text-badge-text ring-primary";
  return "bg-primary text-primary-foreground ring-primary/80";
};

// ---- Canonical sort orders (exact, per spec) ----
const ARR_RANGE_ORDER = [
    "Pre-revenue",
    "0 - $100k",
    "$100k - $300k",
    "$300k - $1M",
    "$1M - $3M",
    "$3M - $10M",
    "$10M - $25M",
    "$25M - $50M",
    "$50M - $100M",
    "$100M+",
] as const;

type RoundTypeFE = 'idea_mvp' | 'pre_seed' | 'seed' | 'series_a' | 'series_b' | 'series_c' | 'series_d' | 'series_e';
const FUNDING_ORDER: readonly RoundTypeFE[] = [
  'idea_mvp',
  'pre_seed',
  'seed',
  'series_a',
  'series_b',
  'series_c',
  'series_d',
  'series_e',
];

const PIPELINE_LABEL_ORDER = [
  'New Deal',
  'In Review',
  'In Diligence',
  'Funding/Investment',
  'Closed',
  'Dropped', // keep dropped last (even if not in the client list)
] as const;

// ---- Small normalizers (string-in → exact key) ----
// Latest Stage (funding stage) can arrive like "SEED", "Pre Seed", "Series A".
// Normalize to our RoundTypeFE keys.
const FUNDING_LABEL_CANON: Record<string, RoundTypeFE> = {
  'idea / mvp': 'idea_mvp',
  'idea': 'idea_mvp',
  'mvp': 'idea_mvp',
  'pre-seed': 'pre_seed',
  'pre seed': 'pre_seed',
  'preseed': 'pre_seed',
  'seed': 'seed',
  'series a': 'series_a',
  'series b': 'series_b',
  'series c': 'series_c',
  'series d': 'series_d',
  'series e': 'series_e',
};
const canonFunding = (s?: string | null): RoundTypeFE | null => {
  if (!s) return null;
  const k = s.trim().toLowerCase().replace(/\s+/g, ' ');
  // try via mapping
  if (FUNDING_LABEL_CANON[k]) return FUNDING_LABEL_CANON[k];
  // fallback to existing helper if it returns one of ours
  const viaHelper = (normalizeFundingStage?.(s) as RoundTypeFE | undefined) || undefined;
  return FUNDING_ORDER.includes(viaHelper as RoundTypeFE) ? (viaHelper as RoundTypeFE) : null;
};

// Pipeline (UI label already in rows.ui_stage), but make it resilient to spacing/case.
const canonPipeline = (label?: string | null): typeof PIPELINE_LABEL_ORDER[number] | null => {
  if (!label) return null;
  const k = label.trim().toLowerCase();
  if (k.startsWith('new')) return 'New Deal';
  if (k === 'in review' || k === 'in_review' || k === 'in-review') return 'In Review';
  if (k === 'in diligence' || k === 'in_diligence' || k === 'in-diligence') return 'In Diligence';
  if (k.includes('funding') || k.includes('investment')) return 'Funding/Investment';
  if (k === 'closed') return 'Closed';
  if (k === 'dropped') return 'Dropped';
  return null;
};

// ARR band rank: exact list + light fallback for pre-revenue flag
const rankARR = (band?: string | null, isPre?: boolean | null) => {
  const val = (band ?? (isPre ? 'Pre-revenue' : '')) as string;
  const idx = ARR_RANGE_ORDER.indexOf(val as (typeof ARR_RANGE_ORDER)[number]);
  return idx === -1 ? 999 : idx; // unknowns sink
};

// Funding rank: idea/mvp → pre-seed → seed → … (ASC)
const rankFunding = (label?: string | null) => {
  const canon = canonFunding(label);
  return canon ? FUNDING_ORDER.indexOf(canon) : 999;
};

// Pipeline rank: New Deal → In Review → In Diligence → Funding/Investment → Closed → Dropped (ASC)
const rankPipeline = (label?: string | null) => {
  const canon = canonPipeline(label ?? 'New Deal') ?? 'New Deal';
  const idx = PIPELINE_LABEL_ORDER.indexOf(canon);
  return idx === -1 ? 999 : idx;
};

// accept enums OR labels from backend
const LABEL_TO_API_CANON: Record<string, PipelineStageApi> = {
  'new': 'new',
  'new deal': 'new',
  'in_review': 'in_review',
  'in review': 'in_review',
  'in-review': 'in_review',
  'in_diligence': 'in_diligence',
  'in diligence': 'in_diligence',
  'in-diligence': 'in_diligence',
  'funding': 'funding',
  'investment': 'investment',
  'funding/investment': 'funding',
  'closed': 'closed',
  'dropped': 'dropped',
};

const normalizeAnyStageToApi = (val: unknown): PipelineStageApi | null => {
  if (typeof val !== 'string') return null;
  const k = val.trim().toLowerCase();
  return LABEL_TO_API_CANON[k] ?? null;
};

const toLabel = (api: PipelineStageApi | null): StageLabel | null =>
  api ? API_TO_LABEL[api] : null;


const Deals = () => {
  const { user, roleTags } = useAuth();
  const isInvestorOrConnector = roleTags.isInvestor || roleTags.isConnector;
  const isFounder = roleTags.isFounder;
  const isPrivileged = isInvestorOrConnector || roleTags.isAdmin;
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  useEffect(() => {
    const approveAnalyticsId = searchParams.get("approveAnalytics");
    if (!approveAnalyticsId || !user?.id) return;

    (async () => {
      try {
        await investorDealService.approveAnalyticsAccess(user.id, approveAnalyticsId);
        toast({ title: "Analytics Access Approved", description: "You have granted access to analytics." });
      } catch (e: any) {
        toast({ title: "Approval Failed", description: String(e?.message || e), variant: "destructive" });
      } finally {
        searchParams.delete("approveAnalytics");
        setSearchParams(searchParams);
      }
    })();
  }, [user?.id, searchParams, setSearchParams, toast]);

  const isFounderMine = (r: DealRow) => !!r.my_is_owner;
  const isInvestorMine = (r: DealRow) => {
    if (r.ui_stage === 'Dropped') return false;
    return !!r.my_in_pipeline;
  };
  const isUploaderMine = (r: DealRow) => !!r.my_is_uploader;

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<DealRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [founderCanCreateDeal, setFounderCanCreateDeal] = useState(false);

  // UI state
  const [view, setView] = useState<"list" | "kanban">("list");
  const [searchTerm, setSearchTerm] = useState("");
  const [sectorFilter, setSectorFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all"); // pipeline stage filter
  const [scope, setScope] = useState<"all" | "mine">(isFounder ? "mine" : "all");
  const [regionFilter, setRegionFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;


  useEffect(() => {
    if (isFounder) setScope("mine");
    setCurrentPage(1); // reset on scope change
  }, [isFounder]);

  useEffect(() => {
    if (!isFounder || !user?.id) {
      setFounderCanCreateDeal(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [ownedDeals, unverifiedDecks] = await Promise.all([
          dealService.getDealsByUser(user.id),
          getUnverifiedForFounder(),
        ]);
        if (!cancelled) {
          setFounderCanCreateDeal(ownedDeals.length === 0 && unverifiedDecks.length === 0);
        }
      } catch {
        if (!cancelled) setFounderCanCreateDeal(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isFounder, user?.id]);

  useEffect(() => {
    setCurrentPage(1); // reset on filter changes
  }, [searchTerm, sectorFilter, stageFilter, regionFilter]);

  // sorting
  type SortKey = "updated" | "ai" | "company" | "sector" | "stage" | "revenue" | "pipeline";
  type SortDir = "asc" | "desc";

  const DEFAULT_SORT: { key: SortKey; dir: SortDir } = { key: "updated", dir: "desc" };
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>(DEFAULT_SORT);

  // What direction should a new column click start with?
  const defaultDirFor: Record<SortKey, SortDir> = {
    updated: "desc",
    ai: "desc",
    company: "asc",
    sector: "asc",
    stage: "asc",
    revenue: "asc",
    pipeline: "asc",
  };

  const toggleDir = (d: SortDir): SortDir => (d === "asc" ? "desc" : "asc");

  const setSortFromHeader = (key: SortKey) => {
    setSort((prev) => {
      if (prev.key === key) return { key, dir: toggleDir(prev.dir) };
      return { key, dir: defaultDirFor[key] };
    });
  };

  const resetSort = () => setSort(DEFAULT_SORT);

  // Drag + modal state
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<null | {
    dealId: string;
    pipelineId?: string; // my_pipeline_id
    from: StageLabel | "Unassigned" | null;
    to: StageLabel;
  }>(null);
  const [moveNote, setMoveNote] = useState("");
  const [savingMove, setSavingMove] = useState(false);

  // replace your current helper
  const applyLocalStage = (
    dealId: string,
    to: StageLabel,
    which: 'ui' | 'my' | 'both' = 'my'
  ) =>
    setRows(prev =>
      prev.map(r =>
        r.id === dealId
          ? {
            ...r,
            ...(which === 'ui' || which === 'both' ? { ui_stage: to } : {}),
            ...(which === 'my' || which === 'both' ? { my_pipeline_stage: to } : {}),
          }
          : r
      )
    );

  const revertLocalStage = (
    dealId: string,
    prevStage: StageLabel | null,
    which: 'ui' | 'my' | 'both' = 'my'
  ) =>
    setRows(prev =>
      prev.map(r =>
        r.id === dealId
          ? {
            ...r,
            ...(which === 'ui' || which === 'both' ? { ui_stage: prevStage } : {}),
            ...(which === 'my' || which === 'both' ? { my_pipeline_stage: prevStage } : {}),
          }
          : r
      )
    );


  const SortHeader = ({
    label,
    col,
    active,
    dir,
    onClick,
  }: {
    label: string;
    col: SortKey;
    active: boolean;
    dir: SortDir;
    onClick: (k: SortKey) => void;
  }) => (
    <button
      type="button"
      onClick={() => onClick(col)}
      className="inline-flex items-center gap-1 font-medium hover:underline focus:outline-none"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      title={active ? `Sorted ${dir === "asc" ? "↑" : "↓"}` : "Click to sort"}
    >
      <span>{label}</span>
      {active ? (
        dir === "asc" ? <ArrowUp className="h-3.5 w-3.5" /> : <ArrowDownIcon className="h-3.5 w-3.5" />
      ) : (
        <ArrowUpDown className="h-3.5 w-3.5 text-muted-foreground" />
      )}
    </button>
  );


  const commitMove = async (note?: string) => {
    const p = pendingMove;
    if (!p) return;
    setPendingMove(null);

    const row = rows.find(r => r.id === p.dealId);
    // what was showing to the user
    const prevUi = (row?.ui_stage as StageLabel | null) ?? null;
    const founderCan = roleTags.isFounder && row?.my_is_owner;
    const investorOrConnector = roleTags.isInvestor || roleTags.isConnector;

    // optimistic update (update the thing the UI reads)
    if (founderCan) {
      applyLocalStage(p.dealId, p.to, 'ui');   // board reads ui_stage
    } else if (investorOrConnector) {
      applyLocalStage(p.dealId, p.to, 'both'); // keep in sync for investor views
    }

    try {
      setSavingMove(true);
      if (founderCan) {
        await dealService.updateDealPipelineStage(p.dealId, p.to, note);
      } else if (investorOrConnector && p.pipelineId) {
        await investorDealService.updateInvestorDealStage(user.id, p.pipelineId, p.to, note);
      } else {
        throw new Error("Not allowed to update stage.");
      }

      toast({ title: "Stage updated", description: note ? "Your note was saved." : undefined });
    } catch (err: any) {
      // revert the same field we optimistically changed
      if (founderCan) {
        revertLocalStage(p.dealId, prevUi, 'ui');
      } else if (investorOrConnector) {
        revertLocalStage(p.dealId, prevUi, 'both');
      }
      toast({ title: "Could not update stage", description: String(err?.message || err), variant: "destructive" });
    } finally {
      setSavingMove(false);
      setMoveNote("");
    }
  };

  const openMoveDialog = (row: DealRow, to: StageLabel) => {
    const current = (row.my_pipeline_stage as StageLabel | null) ?? row.ui_stage ?? "Unassigned";
    if (current === to) return;
    setPendingMove({ dealId: row.id, pipelineId: row.my_pipeline_id || undefined, from: current, to });
    setMoveNote("");
  };

  const onDropToStage = (toStage: StageLabel) => (e: React.DragEvent) => {
    e.preventDefault();
    const id = e.dataTransfer.getData("text/plain");
    if (!id) return;
    const row = rows.find(r => r.id === id);
    if (!row) return;

    const current = (row.my_pipeline_stage as StageLabel | null) ?? row.ui_stage ?? "Unassigned";
    if (current === toStage) return;
    if (!canEditStage(row)) {
      toast({ title: "Not allowed", description: "Add this deal to your pipeline (or own it) to set its stage.", variant: "destructive" });
      return;
    }
    setPendingMove({ dealId: id, pipelineId: row.my_pipeline_id || undefined, from: current, to: toStage });
    setMoveNote("");
  };


  // DnD (kanban)
  const onDragStartCard = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData("text/plain", id);
    e.dataTransfer.effectAllowed = "move";
    setDraggingId(id);
  };
  const onDragEndCard = () => setDraggingId(null);
  const allowDrop = (e: React.DragEvent) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; };
  const canEditStage = (r: DealRow) => {
    // Founders can edit their own deals via dealService
    if (roleTags.isFounder && r.my_is_owner) return true;
    // Investors and connectors (even if not "investor" role) can edit if the deal is in *their* pipeline
    if ((roleTags.isInvestor || roleTags.isConnector) && !!r.my_pipeline_id) return true;
    return false;
  };


  // Load data
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError(null);

        const data = await dealService.getAllDeals();

        // in the useEffect() where you build `normalized`
        const normalized = (data as DealRow[]).map((r) => {
          const apiMy = normalizeAnyStageToApi((r as any).my_pipeline_stage);
          const apiOrg = normalizeAnyStageToApi((r as any).diligence_stage);

          const myLabel = toLabel(apiMy);
          const orgLabel = toLabel(apiOrg);

          let ui_stage: StageLabel | null;
          if (roleTags.isFounder && r.my_is_owner) ui_stage = orgLabel ?? null;
          else if (roleTags.isInvestor || roleTags.isConnector) ui_stage = myLabel ?? null;
          else ui_stage = orgLabel ?? myLabel ?? null;

          // final safety: if backend gave *any* recognizable stage, show it at least as New Deal
          if (!ui_stage && (apiOrg || apiMy)) ui_stage = 'New Deal';

          return { ...r, my_pipeline_stage: myLabel, ui_stage };
        });
        setRows(normalized);

        console.table(
          normalized.map(d => ({
            name: d.startup_name,
            api_org: (d as any).diligence_stage,
            api_my: (d as any).my_pipeline_stage,
            ui_stage: d.ui_stage,
          }))
        );
      } catch (e: any) {
        console.error(e);
        setError(e?.message || "Failed to load deals");
        toast({ title: "Failed to load deals", description: String(e?.message || e) });
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id, roleTags.isInvestor, roleTags.isConnector, roleTags.isFounder, toast]); // 🔧 include founder

  useEffect(() => {
    if (isFounder && view !== "list") setView("list");
  }, [isFounder, view]);


  const scopedRows = rows;



  const sectors = useMemo(() => {
    const set = new Set<string>();
    scopedRows.forEach(r => { if (r.sector_name) set.add(r.sector_name); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedRows]);

  const regions = useMemo(() => {
    const set = new Set<string>();
    scopedRows.forEach(r => { if (r.region) set.add(r.region); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedRows]);


  const stages = useMemo<readonly StageLabel[]>(() => DEAL_PIPELINE_STAGES.filter(s => s !== "Dropped"), []);

  const openDeal = (e: React.MouseEvent | React.KeyboardEvent, id: string) => {
    if ('metaKey' in e && (e.metaKey || e.ctrlKey)) {
      window.open(`/deals/${id}`, '_blank', 'noopener,noreferrer');
    } else {
      navigate(`/deals/${id}`);
    }
  };

  const isMine = (r: DealRow) => {
    if (isFounder) return isFounderMine(r);                 // founders: only their own startup(s)
    if (isInvestorOrConnector) return isInvestorMine(r);    // investors/connectors: only in their pipeline
    // fallback for other roles/admin: treat “mine” as any connection
    return isUploaderMine(r) || isFounderMine(r) || isInvestorMine(r);
  };

  const myCount =
    isFounder
      ? scopedRows.filter(isFounderMine).length
      : isInvestorOrConnector
        ? scopedRows.filter(isInvestorMine).length
        : scopedRows.filter(isMine).length;

  // scope filter
  const scopedByMine = useMemo(() => {
    if (scope === "mine") return scopedRows.filter(isMine);
    return scopedRows;
  }, [scopedRows, scope]);

  // text/sector/pipeline filters
  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return scopedByMine.filter(r => {
      const matchesSearch =
        !q ||
        r.startup_name?.toLowerCase().includes(q) ||
        r.one_liner?.toLowerCase().includes(q) ||
        r.sector_name?.toLowerCase().includes(q) ||
        (r.tags || []).some(t => t.toLowerCase().includes(q));

      const matchesSector = sectorFilter === "all" || r.sector_name === sectorFilter;
      const matchesRegion = regionFilter === "all" || r.region === regionFilter;
      const matchesStage = stageFilter === "all" || (r.ui_stage ?? "New Deal") === stageFilter;

      return matchesSearch && matchesSector && matchesRegion && matchesStage;
    });
  }, [scopedByMine, searchTerm, sectorFilter, regionFilter, stageFilter]);


  const sorted = useMemo(() => {
  const arr = [...filtered];

  const cmpText = (a?: string | null, b?: string | null) =>
    (a || "").localeCompare(b || "");

  arr.sort((a, b) => {
    let v = 0;
    switch (sort.key) {
      case "ai":
        v = (b.ai_score ?? -1) - (a.ai_score ?? -1);
        break;

      case "company":
        v = cmpText(a.startup_name, b.startup_name);
        break;

      case "sector":
        v = cmpText(a.sector_name, b.sector_name);
        break;

      case "stage":
        // ✅ use canonical rankFunding (no shadowing)
        v = rankFunding(a.stage) - rankFunding(b.stage);
        if (v === 0) v = cmpText(a.startup_name, b.startup_name); // tie-break
        break;

      case "revenue":
        // ✅ use canonical rankARR
        v = rankARR(a.annual_revenue_usd, a.is_pre_product)
          - rankARR(b.annual_revenue_usd, b.is_pre_product);
        if (v === 0) v = cmpText(a.startup_name, b.startup_name); // tie-break
        break;

      case "pipeline":
        // ✅ use canonical rankPipeline
        v = rankPipeline(a.ui_stage) - rankPipeline(b.ui_stage);
        if (v === 0) v = cmpText(a.startup_name, b.startup_name); // tie-break
        break;

      case "updated":
      default:
        v = ((b.last_updated ? new Date(b.last_updated).getTime() : 0) -
             (a.last_updated ? new Date(a.last_updated).getTime() : 0));
        break;
    }

    return sort.dir === "asc" ? v : -v;
  });

  return arr;
}, [filtered, sort.key, sort.dir]);

  const activeSorted = useMemo(() => sorted.filter(d => d.ui_stage !== 'Dropped'), [sorted]);
  const droppedSorted = useMemo(() => sorted.filter(d => d.ui_stage === 'Dropped'), [sorted]);

  const paginatedRows = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage;
    return activeSorted.slice(start, start + itemsPerPage);
  }, [activeSorted, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(activeSorted.length / itemsPerPage);

  const onOpenDeal = (dealId: string) => navigate(`/deals/${dealId}`);

  const removeFromMyPipeline = async (deal: DealRow) => {
    if (!deal.my_pipeline_id) return;

    // optimistic update to "Dropped"
    applyLocalStage(deal.id, 'Dropped', 'both');

    try {
      await investorDealService.updateInvestorDealStage(user.id, deal.my_pipeline_id, 'Dropped', 'Dropped via minus button');
      toast({ title: "Deal Dropped", description: `${deal.startup_name} was moved to Dropped Deals.` });
    } catch (e: any) {
      // revert on failure
      revertLocalStage(deal.id, deal.ui_stage, 'both');
      toast({ title: "Could not drop", description: String(e?.message || e), variant: "destructive" });
    }
  };

  // Add to pipeline
  const addToMyPipeline = async (deal: DealRow) => {
    try {
      // optimistic flag
      setRows(prev => prev.map(r => (r.id === deal.id ? { ...r, my_in_pipeline: true } : r)));

      const res = await investorDealService.addToMyDeals(
        user.id,
        deal.id,
        "clicked_add_to_my_deals_on_deals_page"
      );

      // in addToMyPipeline success block
      setRows(prev => prev.map(r => {
        if (r.id !== deal.id) return r;
        const nextStage: StageLabel = 'In Review';
        return {
          ...r,
          my_pipeline_id: res?.investor_deal_id ?? r.my_pipeline_id,
          my_pipeline_stage: nextStage,
          ui_stage: (roleTags.isInvestor || roleTags.isConnector) ? nextStage : r.ui_stage, // 🔧
        };
      }));


      toast({ title: "Added to your pipeline", description: `${deal.startup_name} is now in My Deals.` });
    } catch (e: any) {
      setRows(prev => prev.map(r => (r.id === deal.id ? { ...r, my_in_pipeline: false } : r)));
      toast({ title: "Could not add", description: String(e?.message || e), variant: "destructive" });
    }
  };

  const listDescription = useMemo(() => {
    if (scope === "mine") {
      if (isFounder) return "My Startup";
      if (isInvestorOrConnector) return "In My Pipeline";
      return "My Items";
    }
    if (searchTerm || sectorFilter !== "all" || regionFilter !== "all" || stageFilter !== "all") {
      return "Filtered results";
    }
    return "All deals in scope";
  }, [scope, isFounder, isInvestorOrConnector, searchTerm, sectorFilter, regionFilter, stageFilter]);



  const stagesSelect = (
    <Select value={stageFilter} onValueChange={setStageFilter}>
      <SelectTrigger className="w-[200px]">
        <SelectValue placeholder="Filter by pipeline stage" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">Pipeline Stages</SelectItem>
        {stages.map(s => (
          <SelectItem key={s} value={s}>{s}</SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">Deals</h1>
          <p className="text-muted-foreground mt-1">
            {isPrivileged
              ? (roleTags.isAdmin ? "All platform deals" : "Browse and discover opportunities")
              : "Manage your startup deals"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {roleTags.isFounder && founderCanCreateDeal && (
            <Link to="/deals/new">
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                New Deal
              </Button>
            </Link>
          )}
          <div className="flex border rounded-md overflow-hidden">
            {isPrivileged && (
              <div className="flex border rounded-md overflow-hidden">
                <Button
                  variant={view === "list" ? "default" : "ghost"}
                  onClick={() => setView("list")}
                  className="rounded-none"
                  title="List view"
                >
                  <LayoutList className="h-4 w-4" />
                </Button>
                <Button
                  variant={view === "kanban" ? "default" : "ghost"}
                  onClick={() => setView("kanban")}
                  className="rounded-none"
                  title="Kanban view"
                >
                  <Grid className="h-4 w-4" />
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>


      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="label-mono text-muted-foreground">Total Deals</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="figure text-3xl">{scopedRows.length}</div>
            <p className="text-xs text-muted-foreground">Current scope</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          {/* flex-wrap so the filters reflow onto a second line instead of
              overflowing the card — the pipeline toggle was being pushed past
              the right edge and clipped at common laptop widths. */}
          <div className="flex flex-col xl:flex-row xl:flex-wrap gap-4 items-center">
            {/* search */}
            {/* min-w floor: flex-1 sets flex-basis to 0, so once the selects
                and toggles claim space the input collapsed and clipped its
                placeholder to "Search by con". */}
            <div className="relative flex-1 min-w-[16rem] max-w-md w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search by company, sector, tags…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>

            {isPrivileged && (
              <>
                {/* sector filter */}
                <Select value={sectorFilter} onValueChange={setSectorFilter}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue placeholder="Filter by sector" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Sectors</SelectItem>
                    {sectors.map(sector => (
                      <SelectItem key={sector} value={sector}>{sector}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* region filter */}
                <Select value={regionFilter} onValueChange={setRegionFilter}>
                  <SelectTrigger className="w-[200px]">
                    <SelectValue placeholder="Filter by region" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Regions</SelectItem>
                    {regions.map(region => (
                      <SelectItem key={region} value={region}>{region}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* pipeline stage filter */}
                {!isFounder && stagesSelect}

                {/* scope switch */}
                <div className="flex border rounded-md overflow-hidden">
                  <Button
                    variant={scope === "all" ? "default" : "ghost"}
                    onClick={() => setScope("all")}
                    className="rounded-none"
                    title="All Deals"
                  >
                    All Deals ({scopedRows.length})
                  </Button>

                  <Button
                    variant={scope === "mine" ? "default" : "ghost"}
                    onClick={() => setScope("mine")}
                    className="rounded-none"
                    title={
                      isFounder
                        ? "My Startup"
                        : `In My Pipeline ${myCount}`
                    }
                  >
                    <Star className="h-4 w-4 mr-1 text-amber" fill="currentColor" />
                    {isFounder ? "My Startup" : "In My Pipeline"}
                  </Button>
                </div>
              </>
            )}

            {/* sort */}
            {(sort.key !== DEFAULT_SORT.key || sort.dir !== DEFAULT_SORT.dir) ? (
              <Button variant="outline" onClick={resetSort} title="Reset to default sorting (Last Updated ↓)">
                Reset Sort
              </Button>
            ) : (
              <div className="h-9" />
            )}
          </div>
        </CardContent>
      </Card>

      {/* Body */}
      {loading ? (
        <Card><CardContent className="py-10 text-center">Loading…</CardContent></Card>
      ) : error ? (
        <Card><CardContent className="py-10 text-center text-destructive">{error}</CardContent></Card>
      ) : view === "list" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {sorted.length} {sorted.length === 1 ? "Deal" : "Deals"}
              {totalPages > 1 && (
                <span className="text-sm font-normal text-muted-foreground ml-2">
                  (Page {currentPage} of {totalPages})
                </span>
              )}
            </CardTitle>
            <CardDescription>
              {sorted.length > 0 ? (
                <>
                  Showing {Math.min(sorted.length, (currentPage - 1) * itemsPerPage + 1)} to {Math.min(sorted.length, currentPage * itemsPerPage)} of {sorted.length} deals • {listDescription}
                </>
              ) : listDescription}
            </CardDescription>

          </CardHeader>
          <CardContent>
            {sorted.length > 0 ? (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="w-12"></TableHead>

                    <TableHead>
                      <SortHeader
                        label="Company"
                        col="company"
                        active={sort.key === "company"}
                        dir={sort.dir}
                        onClick={setSortFromHeader}
                      />
                    </TableHead>

                    <TableHead>
                      <SortHeader
                        label="AI Score"
                        col="ai"
                        active={sort.key === "ai"}
                        dir={sort.dir}
                        onClick={setSortFromHeader}
                      />
                    </TableHead>

                    <TableHead>
                      <SortHeader
                        label="Sector"
                        col="sector"
                        active={sort.key === "sector"}
                        dir={sort.dir}
                        onClick={setSortFromHeader}
                      />
                    </TableHead>

                    <TableHead>
                      <SortHeader
                        label="Latest Stage"
                        col="stage"
                        active={sort.key === "stage"}
                        dir={sort.dir}
                        onClick={setSortFromHeader}
                      />
                    </TableHead>

                    <TableHead>
                      <SortHeader
                        label="Annual Revenue"
                        col="revenue"
                        active={sort.key === "revenue"}
                        dir={sort.dir}
                        onClick={setSortFromHeader}
                      />
                    </TableHead>

                    {/* Pipeline Stage stays unsortable (it’s a control) */}
                    {!isFounder && (
                      <TableHead>
                        <SortHeader
                          label="Pipeline Stage"
                          col="pipeline"
                          active={sort.key === "pipeline"}
                          dir={sort.dir}
                          onClick={setSortFromHeader}
                        />
                      </TableHead>
                    )}

                    <TableHead>
                      <SortHeader
                        label="Added"
                        col="updated"
                        active={sort.key === "updated"}
                        dir={sort.dir}
                        onClick={setSortFromHeader}
                      />
                    </TableHead>
                  </TableRow>

                </TableHeader>
                <TableBody>
                  {paginatedRows.map((d) => {
                    const location = [codeToName.get(d.country), d.region].filter(Boolean).join(", ");
                    const mine = isMine(d);

                    return (
                      <TableRow
                        key={d.id}
                        role="button"
                        tabIndex={0}
                        onClick={(e) => openDeal(e, d.id)}
                        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && openDeal(e, d.id)}
                        className={[
                          "hover:bg-primary/[.06] cursor-pointer focus:outline-none focus:ring-2 focus:ring-ring/40",
                          (roleTags.isInvestor || roleTags.isConnector || (roleTags.isFounder && d.my_is_owner))
                            && mine ? "bg-primary/10 hover:bg-primary/[.14]" : "",
                        ].join(" ")}
                        style={(roleTags.isInvestor || roleTags.isConnector || (roleTags.isFounder && d.my_is_owner))
                          && mine ? { borderLeft: "3px solid rgb(16 185 129)" } : undefined}
                        title={(roleTags.isInvestor || roleTags.isConnector) && mine ? "Your deal (added/part of)" : undefined}
                      >
                        {/* Action (+) */}
                        <TableCell className="align-top">
                          {(roleTags.isInvestor || roleTags.isConnector) && !mine && (
                            <TooltipProvider delayDuration={0}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="ml-1 h-7 w-7 p-0 rounded-full border border-primary bg-primary text-primary-foreground
                   hover:bg-background hover:text-foreground transition"
                                    onClick={(ev) => { ev.stopPropagation(); addToMyPipeline(d); }}
                                  >
                                    <Plus className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Add to My Pipeline</TooltipContent>
                              </Tooltip>
                            </TooltipProvider>

                          )}

                          {mine && (
                            <TooltipProvider delayDuration={0}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="ml-1 h-7 w-7 p-0 rounded-full border bg-destructive text-white
                           hover:bg-background hover:text-destructive border-destructive/40 disabled:opacity-60"
                                    onClick={(ev) => { ev.stopPropagation(); removeFromMyPipeline(d); }}
                                    disabled={!d.my_pipeline_id}
                                    title="Remove from My Pipeline"
                                  >
                                    <Minus className="h-4 w-4" />
                                  </Button>
                                </TooltipTrigger>
                                <TooltipContent>Remove from My Pipeline</TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </TableCell>


                        {/* Company */}
                        <TableCell className="align-top">
                          <div className="space-y-1">
                            <div className="font-medium flex items-center gap-2">
                              {d.startup_name}
                            </div>
                            <div className="text-sm text-muted-foreground line-clamp-1 max-w-[420px]">
                              {d.one_liner || "—"}
                            </div>
                            {(d.country || d.region) && (
                              <div className="flex items-center gap-1 text-xs text-muted-foreground">
                                <MapPin className="h-3.5 w-3.5" />
                                <span className="truncate">{location}</span>
                              </div>
                            )}
                          </div>
                        </TableCell>

                        <TableCell className="align-top">
                          {typeof d.ai_score === "number" ? (
                            <div
                              className={[
                                "inline-flex items-center gap-1 rounded-full px-2.5 py-1",
                                "text-sm font-semibold ring-1",       // base pill styles
                                aiScoreClasses(Math.round(d.ai_score)) // threshold colors
                              ].join(" ")}
                              title={`AI score: ${Math.round(d.ai_score)}`}
                            >
                              <span className="text-base leading-none">
                                {Math.round(d.ai_score)}
                              </span>
                            </div>
                          ) : (
                            "—"
                          )}
                        </TableCell>


                        {/* Sector */}
                        <TableCell className="align-top">
                          {d.sector_name ? <Badge variant="secondary">{d.sector_name}</Badge> : "—"}
                        </TableCell>

                        {/* Latest Stage (from stage_label) */}
                        <TableCell className="align-top">
                          {d.stage ? <Badge variant="outline" className="uppercase">{String(d.stage)}</Badge> : "—"}
                        </TableCell>

                        {/* Annual Revenue (band string) */}
                        <TableCell className="align-top">
                          {d.annual_revenue_usd ?? (d.is_pre_product === true ? "Pre-revenue" : "—")}
                        </TableCell>

                        {/* Pipeline Stage (select) */}
                        {!isFounder && (
                          <TableCell className="align-top">
                            <Select
                              value={d.ui_stage ?? 'New Deal'}  // if you prefer Unassigned, use that instead
                              onValueChange={(val) =>
                                canEditStage(d) ? openMoveDialog(d, val as StageLabel) : undefined
                              }
                              disabled={!canEditStage(d)}
                            >
                              <SelectTrigger className="h-8 w-[180px]">
                                <SelectValue placeholder="Set pipeline" />
                              </SelectTrigger>
                              <SelectContent>
                                {DEAL_PIPELINE_STAGES.map(s => (
                                  <SelectItem key={s} value={s}>{s}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        )}

                        {/* Added Date */}
                        <TableCell className="align-top text-sm text-muted-foreground whitespace-nowrap">
                          <TooltipProvider delayDuration={0}>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <span>{formatDate(d.created_at || d.last_updated)}</span>
                              </TooltipTrigger>
                              <TooltipContent>
                                Last activity: {formatDate(d.last_updated)}
                              </TooltipContent>
                            </Tooltip>
                          </TooltipProvider>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            ) : (
              <div className="text-center py-12 text-muted-foreground">No deals found</div>
            )}

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between gap-2 mt-6 pt-6 border-t border-border">
                <div className="text-sm text-muted-foreground">
                  Page {currentPage} of {totalPages}
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                  >
                    <ChevronLeft className="h-4 w-4 mr-1" /> Previous
                  </Button>
                  
                  <div className="flex items-center gap-1 mx-2">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => {
                      // Only show current page, first, last, and neighbors if many pages
                      const isVisible = 
                        totalPages <= 7 || 
                        p === 1 || 
                        p === totalPages || 
                        Math.abs(p - currentPage) <= 1;
                      
                      if (!isVisible) {
                        if (p === 2 || p === totalPages - 1) return <span key={p} className="px-1 text-muted-foreground">...</span>;
                        return null;
                      }

                      return (
                        <Button
                          key={p}
                          variant={currentPage === p ? "default" : "ghost"}
                          size="sm"
                          className="h-8 w-8 p-0"
                          onClick={() => setCurrentPage(p)}
                        >
                          {p}
                        </Button>
                      );
                    })}
                  </div>

                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                  >
                    Next <ChevronRight className="h-4 w-4 ml-1" />
                  </Button>
                </div>
              </div>
            )}

            {/* Dropped Deals Section - Only show when scope is "all" */}
            {scope === "all" && droppedSorted.length > 0 && (
              <div className="mt-8 border-t pt-6">
                <Collapsible>
                  <CollapsibleTrigger asChild>
                    <Button variant="ghost" className="flex items-center gap-2 p-0 h-auto hover:bg-transparent text-muted-foreground hover:text-foreground group">
                      <ChevronDown className="h-4 w-4 transition-transform group-data-[state=open]:rotate-180" />
                      <span className="font-medium text-sm">Dropped Deals ({droppedSorted.length})</span>
                    </Button>
                  </CollapsibleTrigger>
                  <CollapsibleContent className="mt-4">
                    <div className="rounded-md border overflow-hidden">
                      <Table>
                        <TableBody>
                          {droppedSorted.map((d) => {
                            const location = [codeToName.get(d.country), d.region].filter(Boolean).join(", ");
                            return (
                              <TableRow
                                key={d.id}
                                role="button"
                                tabIndex={0}
                                onClick={(e) => openDeal(e, d.id)}
                                className="hover:bg-muted/30 cursor-pointer text-sm opacity-70 hover:opacity-100 transition-opacity"
                              >
                                <TableCell className="w-12">
                                  <div className="flex justify-center">
                                    <div className="h-5 w-5 rounded-full bg-destructive-bg flex items-center justify-center">
                                      <Minus className="h-3 w-3 text-destructive" />
                                    </div>
                                  </div>
                                </TableCell>
                                <TableCell className="font-medium">{d.startup_name}</TableCell>
                                <TableCell className="text-muted-foreground line-clamp-1">{d.one_liner || "—"}</TableCell>
                                <TableCell className="text-xs text-muted-foreground whitespace-nowrap">
                                  <div className="flex items-center gap-1">
                                    <MapPin className="h-3 w-3" />
                                    {location || "—"}
                                  </div>
                                </TableCell>
                                <TableCell className="text-right">
                                  <Button 
                                    variant="ghost" 
                                    size="sm" 
                                    className="h-7 text-xs text-tag-text hover:text-tag-text hover:bg-tag-bg"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      openMoveDialog(d, 'In Review');
                                    }}
                                  >
                                    Restore
                                  </Button>
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  </CollapsibleContent>
                </Collapsible>
              </div>
            )}
          </CardContent>
        </Card>

      ) : (
        // Kanban view
        <div className="grid gap-4 grid-cols-1 md:grid-cols-6">
          {stages.map((stage, index) => {
            const columnDeals = sorted.filter(d => (d.ui_stage ?? 'New Deal') === stage);
            const isLast = index === stages.length - 1;

            return (
              <Card key={stage} className="overflow-hidden relative">
                <CardHeader className="py-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-muted text-xs font-semibold">
                        {index + 1}
                      </span>
                      <CardTitle className="text-base">{stage}</CardTitle>
                    </div>

                    {/* only right arrows in a 6x1 flow */}
                    {!isLast && <ArrowRight className="h-4 w-4 text-muted-foreground" />}
                  </div>
                  <CardDescription>{columnDeals.length} item{columnDeals.length !== 1 && "s"}</CardDescription>
                </CardHeader>

                <CardContent
                  className="space-y-3 min-h-[120px]"
                  onDragOver={allowDrop}
                  onDrop={onDropToStage(stage)}
                >
                  {columnDeals.length === 0 ? (
                    <div className="text-sm text-muted-foreground py-6 text-center">No deals</div>
                  ) : columnDeals.map((d) => {
                    const mine = isMine(d);
                    return (
                      <div
                        key={d.id}
                        draggable
                        onDragStart={(e) => onDragStartCard(e, d.id)}
                        onDragEnd={onDragEndCard}
                        className={[
                          "relative w-full rounded-md border p-3 bg-background hover:bg-muted/50 transition",
                          draggingId === d.id ? "opacity-50" : "",
                          (roleTags.isInvestor || roleTags.isConnector || (roleTags.isFounder && d.my_is_owner))
                            && mine ? "bg-primary/10 border-primary/30" : ""
                        ].join(" ")}
                        title={(roleTags.isInvestor || roleTags.isConnector || (roleTags.isFounder && d.my_is_owner))
                          && mine ? "Your deal (added/part of)" : undefined}
                        role="group"
                      >
                        {(roleTags.isInvestor || roleTags.isConnector) && (
                          <>
                            {!mine && (
                              <TooltipProvider delayDuration={0}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="absolute top-1 right-1 h-5 w-5 p-0 rounded-full border bg-primary text-primary-foreground
                         hover:bg-background hover:text-foreground border-primary/80"
                                      onClick={(ev) => { ev.stopPropagation(); addToMyPipeline(d); }}
                                      title="Add to My Pipeline"
                                    >
                                      <Plus className="h-3 w-3" />
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Add to My Pipeline</TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}

                            {mine && (
                              <TooltipProvider delayDuration={0}>
                                <Tooltip>
                                  <TooltipTrigger asChild>
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="absolute top-1 right-1 h-5 w-5 p-0 rounded-full border bg-destructive text-white
                         hover:bg-background hover:text-destructive border-destructive/40 disabled:opacity-60"
                                      onClick={(ev) => { ev.stopPropagation(); removeFromMyPipeline(d); }}
                                      disabled={!d.my_pipeline_id}
                                      title="Remove from My Pipeline"
                                    >
                                      <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2">
                                        <path d="M5 12h14" />
                                      </svg>
                                    </Button>
                                  </TooltipTrigger>
                                  <TooltipContent>Remove from My Pipeline</TooltipContent>
                                </Tooltip>
                              </TooltipProvider>
                            )}
                          </>
                        )}

                        <button onClick={() => onOpenDeal(d.id)} className="text-left w-full">
                          <div className="flex items-center justify-between">
                            <div className="font-medium flex items-center gap-2">
                              {d.startup_name}
                            </div>
                          </div>
                          <div className="text-sm text-muted-foreground mt-1 line-clamp-2">
                            {d.one_liner || "-"}
                          </div>
                          <div className="flex items-center gap-2 mt-2 flex-wrap">
                            {d.sector_name && <Badge variant="secondary">{d.sector_name}</Badge>}
                            {d.stage && <Badge variant="outline" className="uppercase">{String(d.stage)}</Badge>}
                            {typeof d.ai_score === "number" && (
                              <Badge variant="outline">AI {Math.round(d.ai_score)}</Badge>
                            )}
                            {d.annual_revenue_usd && (
                              <Badge variant="outline" title="Annual revenue">Revenue: {d.annual_revenue_usd}</Badge>
                            )}
                            <span className="text-xs text-muted-foreground">{formatDate(d.last_updated)}</span>

                          </div>
                        </button>

                      </div>
                    );
                  })}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!pendingMove} onOpenChange={(o) => !o && setPendingMove(null)}>
        <DialogContent className="sm:max-w-lg sm:w-full w-[95%] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Move deal to “{pendingMove?.to}”?</DialogTitle>
            <DialogDescription>Add a quick note for yourself or your team (optional).</DialogDescription>
          </DialogHeader>

          <Textarea
            value={moveNote}
            onChange={(e) => setMoveNote(e.target.value)}
            placeholder="Reason (optional)"
            className="min-h-[88px]"
          />

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="ghost" onClick={() => setPendingMove(null)} disabled={savingMove}>
              Cancel
            </Button>
            <Button variant="outline" onClick={() => commitMove(undefined)} disabled={savingMove}>
              Move without note
            </Button>
            <Button onClick={() => commitMove(moveNote)} disabled={savingMove}>
              {savingMove ? "Saving…" : "Save & Move"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Deals;
