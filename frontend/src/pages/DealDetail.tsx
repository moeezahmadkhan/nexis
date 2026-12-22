// src/pages/DealDetail.tsx
import { useMemo, useState, useEffect, useRef } from "react";
import { DealCompleteness } from "./DealCompleteness";
import { Link, useParams, useLocation, useNavigate } from "react-router-dom";
import { dealService, DealDetailDto, FundingRoundDto, isMoneyCell, MetricCellValue } from "@/services/dealService";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { DataroomPanel } from "@/components/DataroomPanel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogOverlay } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import DealHeaderSection, { PIPELINE_STAGE_LABELS } from "@/components/DealHeaderSection";
import { CountryCombobox } from "@/components/DealDetailUtils";
import type { RoundTypeFE, ValuationBasisFE, ConvertibleInstrumentTypeFE, FundingInstrumentFE, SectorOption, UpdateDealPatch } from "@/services/dealService";
import { Mail, Pencil, Linkedin, Save as SaveIcon, X as XIcon, Plus, Trash2, FolderOpen, RotateCcw, ChevronsUpDown, ArrowLeft, Calendar, ExternalLink, Link as LinkIcon, MapPin, Users, ChevronRight, Presentation, Lock, AlertTriangle } from "lucide-react";
import { DeckPreview } from "@/components/DeckPreview";
import { TagsInput, ARR_RANGE_OPTIONS, EMPLOYEE_RANGE_OPTIONS, arrBandFromNumber } from "@/components/Editors";
import { codeToName, COUNTRY_OPTIONS, REGION_OPTIONS, regionFromCountry } from "@/lib/country_codes";
import CompanySummaryCard from "@/components/CompanySummaryCard";
import AnalyticsTab from "./DealAnalytics";
import { titleCaseSnake, fmtCurrencyShort, normalizeStage, displayLabel, fmtNumber, fmtPercent, MONEY_COLS, PCT_COLS } from "@/components/DealDetailUtils";
import { cn } from "@/lib/utils";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import MetricsSection from "@/components/deal/MetricsSection";
import PerformanceMetricsCard from "@/components/deal/PerformanceMetricsCard";
import { FoundingTeamSidebar } from "@/components/deal/FoundingTeamSidebar";
import { FundingMilestones } from "@/components/deal/FundingMilestones";
import CommaNumberCellInput from "@/components/CommaNUmberCellInput";
import { HeaderRoundMap } from "@/services/dealService";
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
import { RefreshCw } from "lucide-react";

const cellEditable = "bg-muted/20";
const cellDisabled = "bg-muted/50 opacity-60 cursor-not-allowed";

const AttentionDot = ({ title }: { title: string }) => (
  <span className="absolute -top-1.5 -right-1.5 inline-flex" title={title} aria-label={title}>
    <span className="h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-white dark:ring-gray-950" />
  </span>
);

const instrumentLabel = (inst?: string | null) => {
  if (!inst) return null;
  const s = String(inst).toLowerCase();
  if (s === "equity") return "Equity";
  if (s === "convertible_financing" || s === "convertible" || s === "convertible financing") {
    return "Convertible Instrument";
  }
  return titleCaseSnake(s);
};

const formatMMMYYYY = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? null
    : d.toLocaleString("en-US", { month: "short", year: "numeric" }); // e.g., "Nov 2025"
};

// already present, but ensure this returns "$XX cap" or "$YY (Pre/Post-money)"
const formatRoundValuationOrCap = (r?: FundingRoundDto | null) => {
  if (!r) return "—";
  if (r.instrument === "convertible_financing" || String(r.instrument).toLowerCase().includes("convertible")) {
    return r.valuation_cap_usd ? `${fmtCurrencyShort(r.valuation_cap_usd)} cap` : "—";
  }
  if (r.instrument === "equity") {
    const basis = r.valuation_basis ? titleCaseSnake(r.valuation_basis) : null;
    return r.valuation_amount_usd
      ? `${fmtCurrencyShort(r.valuation_amount_usd)}${basis ? ` (${basis})` : ""}`
      : "—";
  }
  return "—";
};


const DealDetail = () => {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, roleTags } = useAuth();
  const isInvestorViewer = !!roleTags?.isInvestor;
  const isInvestor = !!roleTags?.isInvestor;
  const isConnector = !!roleTags?.isConnector;
  const isFounder = !!roleTags?.isFounder;

  const isGuest = !user;
  const nextUrl = encodeURIComponent(location.pathname + location.search);

  const { toast } = useToast();

  const [data, setData] = useState<DealDetailDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCompleteness, setShowCompleteness] = useState(false);

  const [showAuthModal, setShowAuthModal] = useState(isGuest);
  useEffect(() => setShowAuthModal(!user), [user]);
  const isStartupOwnerOfThisDeal = useMemo(() => {
    if (!user || !data) return false;
    return data.startup?.founder_user_id === user.id;
  }, [data, user]);

  const isFounderOfThisDeal = useMemo(() => {
    if (!user || !data) return false;
    if (data.startup?.founder_user_id === user.id) return true;
    
    // Also true if user's email is in the team as a founder
    return (data.team ?? []).some(
      member => member.founder && member.email?.toLowerCase().trim() === user.email?.toLowerCase().trim()
    );
  }, [data, user]);

  const isEditorOfThisDeal = useMemo(() => {
    if (!user || !data) return false;
    if (roleTags?.isAdmin) return true;

    const userEmail = user.email?.toLowerCase().trim();
    const team = data.team ?? [];
    const hasExplicitEditor = team.some((member) => member.access_role === "editor");

    const editorByEmail = team.some(
      (member) =>
        member.access_role === "editor" &&
        !!member.email &&
        member.email.toLowerCase().trim() === userEmail
    );

    if (editorByEmail) return true;

    // Backward-compatible fallback for older rows until access_role is fully populated.
    if (!hasExplicitEditor && data.startup?.founder_user_id === user.id) return true;

    return false;
  }, [data, user, roleTags?.isAdmin]);

  const currentDealEditorEmail = useMemo(() => {
    if (!data) return null;

    const explicit = (data.team ?? []).find(
      (member) => member.access_role === "editor" && !!member.email,
    );
    if (explicit?.email) return explicit.email.toLowerCase().trim();

    if (isEditorOfThisDeal && user?.email) {
      return user.email.toLowerCase().trim();
    }

    return null;
  }, [data, isEditorOfThisDeal, user?.email]);


  const [modifyVerifiedConfirmOpen, setModifyVerifiedConfirmOpen] = useState(false);
  const [isUpdatingDeck, setIsUpdatingDeck] = useState(false);
  const [updateDeckProgress, setUpdateDeckProgress] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canEdit = isEditorOfThisDeal;

  const [sectorOptions, setSectorOptions] = useState<SectorOption[]>([]);
  const hasNudgedOnceRef = useRef(false);           // show at most once per page load
  const [hasVisitedDataroom, setHasVisitedDataroom] = useState(false);
  const [scoreRefresh, setScoreRefresh] = useState(0);
  const handleScoreUpdate = () => setScoreRefresh((n) => n + 1);

  // section edit state
  const [headerEditOpen, setHeaderEditOpen] = useState(false); // dialog for header+snapshot fields (above tabs)
  const [savingHeader, setSavingHeader] = useState(false);

  const [foundersEditing, setFoundersEditing] = useState(false);
  const [fundingEditing, setFundingEditing] = useState(false);
  const [metricsEditing, setMetricsEditing] = useState(false);
  const [currencyMode, setCurrencyMode] = useState<'actual' | 'usd'>('usd');

  const [activeTab, setActiveTab] = useState<'overview' | 'dataroom' | 'analytics'>(() => {
    const hash = window.location.hash.replace('#', '');
    if (hash === 'dataroom' || hash === 'analytics' || hash === 'overview') {
      return hash as 'overview' | 'dataroom' | 'analytics';
    }
    return 'overview';
  });
  const [nudgeDataroomTab, setNudgeDataroomTab] = useState(false);
  const nudgeDataroomTimerRef = useRef<number | null>(null);

  const isAdmin = !!roleTags?.isAdmin;
  const isSecured = useMemo(() => {
    if (!data?.my_in_pipeline || !data?.my_pipeline_stage) return false;
    const s = data.my_pipeline_stage.toLowerCase();
    return s === "funding" || s === "investment" || s === "closed" || s === "funding/investment";
  }, [data]);

  // - Investor: only if "secured" AND founder is verified.
  // We allow them to see the TAB, but the Dashboard component will show "Request Access" if not approved.
  const canSeeAnalytics = 
    isAdmin || 
    isFounderOfThisDeal || 
    (isInvestor && isSecured && data?.founder_is_verified);


  const next = encodeURIComponent(location.pathname + location.search);
  const goToLogin = () => navigate(`/login?next=${next}`);
  const goToSignup = () => navigate(`/signup?next=${next}`);

  // --- Drafts we edit in the UI ---
  type DraftMetricMatrix = ReturnType<typeof useMemo> extends infer T ? T : never;

  const [startupDraft, setStartupDraft] = useState<{
    name?: string | null;
    website?: string | null;
    country?: string | null;
    region?: string | null;
    one_liner?: string | null;
    sector_id?: string | null;
    sub_sector_id?: string | null;
    linkedin_url?: string | null;
    is_pre_product?: boolean | null;
    number_employees?: string | null;
    annual_revenue_usd?: string | null;
    tags?: string[] | null;
  } | null>(null);

  type DraftTeam = {
    id?: string;
    first_name?: string | null;
    last_name?: string | null;
    email?: string | null;
    linkedin_url?: string | null;
    founder: boolean | null;
    role?: string | null;
    _delete?: boolean;
  };


  const [teamDraft, setTeamDraft] = useState<DraftTeam[]>([]);
  const [pipelineStageDraft, setPipelineStageDraft] = useState<string | null>(null);
  const [openToRecsDraft, setOpenToRecsDraft] = useState<boolean>(false);

  type DraftRound = {
    id?: string;
    round_type?: RoundTypeFE | null;
    instrument?: FundingInstrumentFE | null;
    instrument_type?: ConvertibleInstrumentTypeFE | null;
    fundraising_amount_usd?: string | number | null;
    valuation_amount_usd?: string | number | null;
    valuation_basis?: ValuationBasisFE | null;
    valuation_cap_usd?: string | number | null;
    discount_percent?: string | number | null;
    updated_at?: string;
    _delete?: boolean;
    set_current?: boolean;
  };




  const formatValuationOrCap = (r?: FundingRoundDto | null) => {
    if (!r) return null;
    const toShort = (v?: string | number | null) =>
      v == null ? null : fmtCurrencyShort(typeof v === "string" ? Number(v) : v);
    const inst = (r.instrument || "").toString().toLowerCase();
    if (inst === "convertible" || inst === "convertible financing") {
      const cap = toShort(r.valuation_cap_usd);
      return cap ? `${cap} cap` : null;
    }
    if (inst === "equity") {
      const val = toShort(r.valuation_amount_usd);
      const basis = r.valuation_basis ? titleCaseSnake(r.valuation_basis) : null; // Pre-money/Post-money
      return val ? `${val}${basis ? ` (${basis})` : ""}` : null;
    }
    return null;
  };

  const formatCurrentRoundTerms = (r?: FundingRoundDto | null) => {
    if (!r) return null;
    const toShort = (v?: string | number | null) =>
      v == null ? null : fmtCurrencyShort(typeof v === "string" ? Number(v) : v);
    const inst = (r.instrument || "").toString().toLowerCase();
    if (inst === "convertible" || inst === "convertible_financing") {
      const type = r.instrument_type ? titleCaseSnake(r.instrument_type) : "Convertible";
      const cap = toShort(r.valuation_cap_usd);
      return cap ? `${type} @ ${cap} cap` : type;
    }
    if (inst === "equity") {
      const basis = r.valuation_basis ? titleCaseSnake(r.valuation_basis) : null;
      const val = toShort(r.valuation_amount_usd);
      if (basis && val) return `${basis} ${val}`;
      if (basis) return basis;
      if (val) return `${val}`;
      return "Equity";
    }
    return titleCaseSnake(inst || "Round");
  };


  const [roundsDraft, setRoundsDraft] = useState<DraftRound[]>([]);
  const [currentRoundIdDraft, setCurrentRoundIdDraft] =
    useState<string | null | undefined>(undefined);

  const countryOptions: { code: string; label: string }[] = useMemo(() => {
    return (COUNTRY_OPTIONS as any[]).map((c: any) => {
      const code =
        (c?.code ?? c?.value ?? c?.alpha2 ?? c?.alpha_2 ?? "").toString().toUpperCase();
      const name = (c?.name ?? c?.label ?? c?.country ?? code).toString();
      const emoji = (c?.emoji ?? "").toString();
      return { code, label: `${emoji ? `${emoji} ` : ""}${name} (${code})` };
    }).filter((o) => o.code);
  }, []);



  const saveDealStage = async (next: string | null) => {
    if (!id) return;
    // assuming backend exposes `diligence_stage` on deal
    await dealService.updateDeal(id, { diligence_stage: next }); // keep your DTO/patch name if different
    const fresh = await dealService.getDealDetail(id);
    setData(fresh);
  };


  const normalizeEnum = <T extends string>(
    raw: unknown,
    map: Record<string, T>
  ): T | null => {
    if (raw == null || raw === "") return null;
    const s = String(raw).trim();

    // exact hit
    if (map[s] !== undefined) return map[s];

    // try lowercase
    const lower = s.toLowerCase();
    if (map[lower] !== undefined) return map[lower];

    // try space/dash/underscore-insensitive slug
    const slug = lower.replace(/[\s\-]+/g, "_").replace(/[^\w]/g, "");
    if (map[slug] !== undefined) return map[slug];

    // try space form
    const spaced = lower.replace(/[_\-]+/g, " ");
    if (map[spaced] !== undefined) return map[spaced];

    return null;
  };

  const byCreatedAsc = (arr: FundingRoundDto[]) =>
    arr.slice().sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const latestRound = (arr: FundingRoundDto[]) => (arr?.length ? byCreatedAsc(arr).at(-1)! : null);

  const lastClosedRoundExcluding = (arr: FundingRoundDto[], currentId?: string | null) => {
    const ordered = byCreatedAsc(arr);
    return ordered.filter(r => r.id !== (currentId ?? null)).at(-1) ?? null;
  };

  const labelInstrument = (inst?: string | null) => {
    if (!inst) return null;
    const s = String(inst).toLowerCase();
    if (s === "equity") return "Equity";
    if (s.includes("convertible")) return "Convertible Instrument";
    return titleCaseSnake(s);
  };

  const toQuarterYear = (iso?: string | null): string | null => {
    if (!iso) return null;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return null;
    const quarter = Math.floor(d.getUTCMonth() / 3) + 1;
    return `Q${quarter} ${d.getUTCFullYear()}`;
  };

  const splitValuation = (
    display?: string | null,
  ): { amount: string | null; qualifier: string | null } => {
    if (!display) return { amount: null, qualifier: null };
    const trimmed = display.trim();
    if (!trimmed) return { amount: null, qualifier: null };
    // "$12.5M (Pre-money)" / "$12.5M (Post-money)"
    const paren = trimmed.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
    if (paren) return { amount: paren[1].trim(), qualifier: paren[2].trim() };
    // "$8M cap"
    const cap = trimmed.match(/^(.+?)\s+(cap)$/i);
    if (cap) return { amount: cap[1].trim(), qualifier: cap[2].trim() };
    return { amount: trimmed, qualifier: null };
  };

  const mmmYYYY = (iso?: string | null) => {
    if (!iso) return null;
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d.toLocaleString("en-US", { month: "short", year: "numeric" });
  };

  const toHeaderRoundMap = (r?: FundingRoundDto | null): HeaderRoundMap | null => {
    if (!r) return null;
    const stageDisplay = normalizeStage(r.round_type);
    const typeDisplay = labelInstrument(r.instrument);
    const dateDisplay = mmmYYYY(r.updated_at || r.created_at);
    const amountDisplay = r.fundraising_amount_usd != null ? fmtCurrencyShort(r.fundraising_amount_usd) : null;

    // valuationDisplay: equity → amount (+basis), convertible → cap
    let valuationDisplay: string | null = null;
    if ((r.instrument || "").toLowerCase() === "equity") {
      const basis = r.valuation_basis ? titleCaseSnake(r.valuation_basis) : null; // "Pre-money" / "Post-money"
      valuationDisplay = r.valuation_amount_usd
        ? `${fmtCurrencyShort(r.valuation_amount_usd)}${basis ? ` (${basis})` : ""}`
        : null;
    } else if ((r.instrument || "").toLowerCase().includes("convertible")) {
      valuationDisplay = r.valuation_cap_usd ? `${fmtCurrencyShort(r.valuation_cap_usd)} cap` : null;
    }

    const dateQuarterDisplay = toQuarterYear(r.updated_at || r.created_at);
    const { amount: valuationAmountDisplay, qualifier: valuationQualifierDisplay } =
      splitValuation(valuationDisplay);

    return {
      id: r.id ?? null,
      raw: r,

      round_type: r.round_type ?? null,
      instrument: r.instrument ?? null,
      instrument_type: r.instrument_type ?? null,
      valuation_amount_usd: r.valuation_amount_usd ?? null,
      valuation_basis: r.valuation_basis ?? null,
      valuation_cap_usd: r.valuation_cap_usd ?? null,
      fundraising_amount_usd: r.fundraising_amount_usd ?? null,
      discount_percent: r.discount_percent ?? null,
      updated_at: r.updated_at ?? null,
      created_at: r.created_at ?? null,

      stageDisplay,
      typeDisplay,
      dateDisplay,
      valuationDisplay,
      dateQuarterDisplay,
      valuationAmountDisplay,
      valuationQualifierDisplay,
      amountDisplay,
    };
  };


  // Round / Instrument maps: allow many common label variants to resolve to codes
  const ROUND_TYPE_MAP: Record<string, RoundTypeFE> = {
    idea_mvp: "idea_mvp", "idea mvp": "idea_mvp", "idea-mvp": "idea_mvp",
    pre_seed: "pre_seed", "pre seed": "pre_seed", "pre-seed": "pre_seed",
    seed: "seed",
    series_a: "series_a", "series a": "series_a",
    series_b: "series_b", "series b": "series_b",
    series_c: "series_c", "series c": "series_c",
    series_d: "series_d", "series d": "series_d",
    series_e: "series_e", "series e": "series_e",
  };

  const INSTRUMENT_MAP: Record<string, FundingInstrumentFE> = {
    equity: "equity",
    convertible: "convertible_financing",
    "convertible financing": "convertible_financing",
    convertible_financing: "convertible_financing",
  };

  const CONVERTIBLE_TYPE_MAP: Record<string, ConvertibleInstrumentTypeFE> = {
    post_money_safe: "post_money_safe", "post-money safe": "post_money_safe", "post money safe": "post_money_safe",
    pre_money_safe: "pre_money_safe", "pre-money safe": "pre_money_safe", "pre money safe": "pre_money_safe",
    convertible_note: "convertible_note", "convertible note": "convertible_note",
    kiss: "kiss",
    asa: "asa",
  };

  const VALUATION_BASIS_MAP: Record<string, ValuationBasisFE> = {
    pre_money: "pre_money", "pre-money": "pre_money", "pre money": "pre_money",
    post_money: "post_money", "post-money": "post_money", "post money": "post_money",
  };

  /* deal detail */
  useEffect(() => {
    (async () => {
      if (!id) return;
      try {
        setLoading(true);
        const detail = await dealService.getDealDetail(id);
        setData(detail);
      } catch (e: any) {
        setError(e?.message || "Failed to load deal");
        toast({
          title: "Failed to load deal",
          description: String(e?.message ?? e),
          variant: "destructive",
        });
      } finally {
        setLoading(false);
      }
    })();
  }, [id, user?.id, toast]);

  const refreshDeal = async () => {
    if (!id) return;
    const fresh = await dealService.getDealDetail(id);
    setData(fresh);
  };

  const [investorNotes, setInvestorNotes] = useState<{ investor_name: string; note: string }[]>([]);

  useEffect(() => {
    if (!id || !isFounderOfThisDeal) return;
    dealService.getInvestorNotes(id).then(setInvestorNotes).catch(() => {});
  }, [id, isFounderOfThisDeal]);

  const myInPipeline = (data as any)?.my_in_pipeline ?? false;
  const founderIsFundraising = (data as any)?.founder_is_fundraising ?? false;
  const myPipelineStage = (data as any)?.my_pipeline_stage ?? null;

  // deps: add `loading` and `data` so the guard below runs correctly
  // Sync hash with activeTab
  useEffect(() => {
    const currentHash = window.location.hash.replace('#', '');
    if (currentHash !== activeTab) {
      window.location.hash = activeTab;
    }
  }, [activeTab]);

  // Handle back/forward buttons or direct hash edits
  useEffect(() => {
    const handleHashChange = () => {
      const hash = window.location.hash.replace('#', '') as any;
      if (['overview', 'dataroom', 'analytics'].includes(hash)) {
        setActiveTab(hash);
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  // Guard: if person is on analytics but shouldn't see it, force back to overview
  useEffect(() => {
    if (activeTab === 'analytics' && !loading && data && !canSeeAnalytics) {
      setActiveTab('overview');
    }
  }, [activeTab, loading, data, canSeeAnalytics]);

  useEffect(() => {
    if (isInvestorViewer) return;

    // 1) wait until we actually have data (prevents the undefined->true flash)
    if (loading || !data) {
      setNudgeDataroomTab(false);
      return;
    }

    const missingUrl = !data.startup?.startup_dataroom_url;

    // 2) if a URL exists now, make sure the nudge is off
    if (!missingUrl) {
      setNudgeDataroomTab(false);
      return;
    }

    // 3) only nudge once, only on overview, and only before they visit dataroom
    if (
      activeTab === 'overview' &&
      !hasNudgedOnceRef.current &&
      !hasVisitedDataroom
    ) {
      setNudgeDataroomTab(true);
      hasNudgedOnceRef.current = true;   // safe now: we know URL is actually missing

      if (nudgeDataroomTimerRef.current) window.clearTimeout(nudgeDataroomTimerRef.current);
      nudgeDataroomTimerRef.current = window.setTimeout(
        () => setNudgeDataroomTab(false),
        7000
      );
    }

    return () => {
      if (nudgeDataroomTimerRef.current) window.clearTimeout(nudgeDataroomTimerRef.current);
    };
  }, [
    isInvestorViewer,
    loading,
    data,
    data?.startup?.startup_dataroom_url,
    activeTab,
    hasVisitedDataroom
  ]);


  /* helpers */
  const fmtKM = (value: number | string | null | undefined): string | null => {
    if (value == null) return null;
    const n = typeof value === "string" ? Number(value) : value;
    if (!isFinite(n as number)) return null;
    const abs = Math.abs(n as number);
    if (abs >= 1_000_000) {
      const m = (n as number) / 1_000_000;
      return `$${m.toFixed(m >= 10 ? 1 : 2).replace(/\.0+$/, "")}M`;
    }
    const k = (n as number) / 1_000;
    return `$${k.toFixed(k >= 10 ? 1 : 2).replace(/\.0+$/, "")}K`;
  };

  const fmtAnnualRevenue = (v?: string | number | null) => {
    if (v == null || v === "") return "—";
    if (typeof v === "number") return fmtCurrencyShort(v);
    return String(v);
  };

  const pickValuationRaw = (r?: FundingRoundDto | null) =>
    r ? (r.instrument === "convertible_financing" ? r.valuation_cap_usd : r.valuation_amount_usd) : null;

  const sortByCreatedAsc = (arr: FundingRoundDto[]) =>
    arr.slice().sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const getMostRecentRound = (all: FundingRoundDto[]) => {
    if (!all?.length) return null;
    const ordered = sortByCreatedAsc(all);
    return ordered[ordered.length - 1];
  };

  const getLastClosedRound = (all: FundingRoundDto[], currentId?: string | null) => {
    const ordered = sortByCreatedAsc(all);
    return ordered.filter(r => r.id !== currentId).pop() || null;
  };


  const formatRoundValuationOrCap = (r?: FundingRoundDto | null) => {
    if (!r) return "—";
    if (r.instrument === "convertible_financing") {
      return r.valuation_cap_usd ? `${fmtCurrencyShort(r.valuation_cap_usd)} cap` : "—";
    }
    if (r.instrument === "equity") {
      const basis = r.valuation_basis ? titleCaseSnake(r.valuation_basis) : null; // Pre-money/Post-money
      return r.valuation_amount_usd
        ? `${fmtCurrencyShort(r.valuation_amount_usd)}${basis ? ` (${basis})` : ""}`
        : "—";
    }
    return "—";
  };

  const formatRoundSummary = (r?: FundingRoundDto | null) => {
    if (!r) return "—";
    const stage = normalizeStage(r.round_type);
    const val = formatRoundValuationOrCap(r);
    const when = r.updated_at || r.created_at;
    return `${stage}`;
  };

  /* current-round-first ordering */
  const roundsOrdered = useMemo(() => {
    const all = (data?.funding_rounds ?? []).slice();
    const currentId = data?.current_round?.id;
    all.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    if (!currentId) return all;
    const curr = all.find(r => r.id === currentId);
    const rest = all.filter(r => r.id !== currentId);
    return curr ? [curr, ...rest] : all;
  }, [data?.funding_rounds, data?.current_round?.id]);

  // Most recent *closed* round (i.e., not the current fundraising round)
  const lastClosedRound = useMemo(
    () => getLastClosedRound(data?.funding_rounds ?? [], data?.current_round?.id ?? null),
    [data?.funding_rounds, data?.current_round?.id]
  );
  // —— Metrics pre-processing
  // Build a matrix {columns, rows} from either the new matrix or old flat rows
  const metricsMatrix = useMemo(() => {
    const m: any = data?.startup?.metrics;

    // New shape: { columns: string[], rows: [{ year, is_projection, cells: Record<string, number|""|null> }] }
    if (m && typeof m === "object" && Array.isArray(m.columns) && Array.isArray(m.rows)) {
      const cols: string[] = m.columns.slice();
      const rows = (m.rows as any[]).map((r) => {
        // sanitize year/projection
        const year =
          typeof r?.year === "number" ? r.year :
            typeof r?.year === "string" && /^\d{4}$/.test(r.year) ? Number(r.year) :
              null;
        const isProj =
          r?.is_projection === true || r?.is_projection === false
            ? r.is_projection
            : null;

        // ensure all declared columns have a value key; preserve MoneyCell shape so
        // MetricsSection can switch between actual-currency and USD-converted views.
        const cells: Record<string, MetricCellValue> = Object.fromEntries(
          cols.map((c) => {
            const v = r?.cells?.[c];
            if (v === "" || v === undefined || v === null) return [c, null];
            if (isMoneyCell(v)) return [c, v];
            const n = Number(String(v).replace(/,/g, ""));
            return [c, Number.isFinite(n) ? n : null];
          })
        );
        return { year, is_projection: isProj, cells };
      });

      // sort: year asc; non-projections first
      rows.sort((a, b) => {
        const ya = a.year ?? 0, yb = b.year ?? 0;
        if (ya !== yb) return ya - yb;
        if ((a.is_projection ?? false) !== (b.is_projection ?? false)) {
          return a.is_projection ? 1 : -1;
        }
        return 0;
      });

      return { columns: cols, rows };
    }

    return null;
  }, [data?.startup?.metrics]);

  // Prefer current-year Revenue from the Financial Metrics matrix; fall back to the stored range string.
  // Keeps the Annual Revenue widget in sync when the founder edits Financial Metrics.
  // Declared here (above early returns) so hook order stays stable across renders.
  const currentYearRevenue = useMemo<number | null>(() => {
    const rows = metricsMatrix?.rows ?? [];
    if (!rows.length) return null;
    const nowYear = new Date().getFullYear();
    // Revenue cells may be plain numbers (legacy) or MoneyCell { value, value_usd }.
    // The Annual Revenue card shows USD bands, so always read the USD figure.
    const toNum = (v: unknown): number | null => {
      if (v == null) return null;
      if (isMoneyCell(v as MetricCellValue)) return (v as { value_usd: number | null }).value_usd ?? null;
      const n = typeof v === "number" ? v : Number(v);
      return Number.isFinite(n) ? n : null;
    };
    const current = rows.find((r) => r.year === nowYear && r.cells?.Revenue != null);
    const currentVal = current ? toNum(current.cells.Revenue) : null;
    if (currentVal != null) return currentVal;
    const latestActual = [...rows]
      .filter((r) => r.is_projection === false && r.cells?.Revenue != null)
      .sort((a, b) => (b.year ?? -Infinity) - (a.year ?? -Infinity))[0];
    return latestActual ? toNum(latestActual.cells.Revenue) : null;
  }, [metricsMatrix]);

  // Year picker for "Add column" in edit mode (matches Editors)
  const [newYear, setNewYear] = useState<string>(() => {
    const now = new Date().getFullYear();
    const last =
      (metricsMatrix?.rows ?? [])
        .map(r => Number(r.year))
        .filter(Number.isFinite)
        .sort((a, b) => a - b)
        .pop() ?? now;
    return String(last + 1);
  });

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto p-6">
        <Card><CardContent className="py-10 text-center">Loading…</CardContent></Card>
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="max-w-7xl mx-auto p-6 space-y-4">
        <Card><CardContent className="py-10 text-center text-red-600">{error || "Not found"}</CardContent></Card>
        <Link to="/deals"><Button variant="outline"><ArrowLeft className="mr-2 h-4 w-4" />Back</Button></Link>
      </div>
    );
  }

  const s = data.startup;
  const isFounderOwner = isFounder && isFounderOfThisDeal;
  const needsDataroom = isFounderOwner && !s?.startup_dataroom_url;          // nothing uploaded/linked
  const needsDeck = isFounderOwner && !data.pitch_deck_file_url;
  const needsTeam = isFounderOwner && (data.team?.length ?? 0) === 0;
  const needsMetrics = isFounderOwner && (!metricsMatrix || metricsMatrix.rows.length === 0);
  const needsBasics = isFounderOwner && (
    !s?.one_liner || !s?.website || !s?.sector?.id || !s?.number_employees || !s?.linkedin_url
  );
  const needsFunding = isFounderOwner && (data.funding_rounds?.length ?? 0) === 0;

  const companyName = s?.name || "—";
  const oneLiner = s?.one_liner || "";




  // Financial Metrics matrix (current-year Revenue) overrides stored range / is_pre_product:
  // when the founder updates metrics, the card should reflect that without needing separate edits.
  const annualRevenueDisplay =
    currentYearRevenue != null && currentYearRevenue > 0
      ? arrBandFromNumber(currentYearRevenue)
      : currentYearRevenue === 0 && s?.is_pre_product !== true
        ? "0 - $100k"
        : currentYearRevenue === 0
          ? "Pre-revenue"
          : fmtAnnualRevenue(s?.annual_revenue_usd);

  const isRevenueGenerating =
    currentYearRevenue != null
      ? currentYearRevenue > 0
      : (s?.annual_revenue_usd ?? "").toString().trim().toLowerCase() !== "pre-revenue";

  const effectiveIsPreProduct =
    currentYearRevenue != null && currentYearRevenue > 0
      ? false
      : (s?.is_pre_product ?? null);

  const dataroomUrl = s?.our_dataroom_url || null;
  const startupDealroomUrl = s?.startup_dataroom_url || null;


  // Raising flag (source of truth: founder_is_fundraising or presence of current_round)
  const isCurrentlyRaising =
    Boolean((data as any)?.founder_is_fundraising) || Boolean(data.current_round);

  // Decide current vs last
  let currentRoundRaw: FundingRoundDto | null = null;
  let lastRoundRaw: FundingRoundDto | null = null;

  const allRounds = data?.funding_rounds ?? [];

  if (isCurrentlyRaising) {
    // Prefer API-defined current, else fall back to "latest"
    currentRoundRaw = data.current_round ?? latestRound(allRounds);
    // last closed = latest excluding current
    lastRoundRaw = lastClosedRoundExcluding(allRounds, currentRoundRaw?.id ?? null);

    // If only one round total → lastRound should be empty
    if (allRounds.length <= 1) lastRoundRaw = null;
  } else {
    // Not raising → there is no current round; last = latest
    currentRoundRaw = null;
    lastRoundRaw = latestRound(allRounds);
  }

  // Build the header maps
  const currentRoundMap = toHeaderRoundMap(currentRoundRaw);
  const lastRoundMap = toHeaderRoundMap(lastRoundRaw);

  // options for selects
  const ROUND_TYPE_OPTS = [
    { v: "idea_mvp", l: "Idea / MVP" },
    { v: "pre_seed", l: "Pre Seed" }, { v: "seed", l: "Seed" },
    { v: "series_a", l: "Series A" }, { v: "series_b", l: "Series B" },
    { v: "series_c", l: "Series C" }, { v: "series_d", l: "Series D" }, { v: "series_e", l: "Series E" },
  ];
  const INSTRUMENT_OPTS = [
    { v: "equity", l: "Equity" }, { v: "convertible_financing", l: "Convertible" }
  ];
  const CONVERTIBLE_TYPE_OPTS = [
    { v: "post_money_safe", l: "Post-money SAFE" },
    { v: "pre_money_safe", l: "Pre-money SAFE" },
    { v: "convertible_note", l: "Convertible Note" },
    { v: "kiss", l: "KISS" },
    { v: "asa", l: "ASA" },
  ];
  const VALUATION_BASIS_OPTS = [
    { v: "pre_money", l: "Pre-money" }, { v: "post_money", l: "Post-money" }
  ];


  const onUpdateDeckClick = () => {
    if (data?.pitch_deck_status === 'verified') {
      setModifyVerifiedConfirmOpen(true);
    } else {
      fileInputRef.current?.click();
    }
  };

  const onFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const deckId = data?.pitch_deck_id;

    try {
      setIsUpdatingDeck(true);
      setUpdateDeckProgress(0);
      if (deckId) {
        await dealService.updatePitchDeckResumable(deckId, file, {
          onProgress: ({ pct }) => setUpdateDeckProgress(pct),
        });
        toast({ title: "Deck updated", description: "The pitch deck has been replaced and is being re-processed." });
      } else {
        const { deckId: newDeckId } = await dealService.uploadPitchDeckResumable(file, {
          onProgress: ({ pct }) => setUpdateDeckProgress(pct),
        });
        // Link the freshly-uploaded deck to this deal
        if (id) await dealService.updateDeal(id, { pitch_deck_id: newDeckId });
        toast({ title: "Deck uploaded", description: "Your pitch deck is being processed." });
      }
      refreshDeal();
    } catch (err: any) {
      toast({ title: "Upload failed", description: err?.message || "Something went wrong", variant: "destructive" });
    } finally {
      setIsUpdatingDeck(false);
      setUpdateDeckProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const startEdit = async () => {
    if (!data || !canEdit) return;
    // load sector options once
    if (!sectorOptions.length) {
      try { setSectorOptions(await dealService.getSectorOptions()); } catch {/* ignore */ }
    }

    setPipelineStageDraft(data.diligence_stage ?? null);
    setOpenToRecsDraft(data.open_to_recommendations ?? false);
    // seed drafts
    setStartupDraft({
      name: s?.name ?? null,
      website: s?.website ?? null,
      country: s?.country ?? null,
      region: s?.region ?? (regionFromCountry(s?.country || "") || null),
      one_liner: s?.one_liner ?? null,
      sector_id: s?.sector?.id ?? null,
      sub_sector_id: s?.sub_sector?.id ?? null,
      linkedin_url: s?.linkedin_url ?? null,
      is_pre_product: s?.is_pre_product ?? null,
      number_employees: s?.number_employees ?? null,
      annual_revenue_usd: annualRevenueDisplay || s?.annual_revenue_usd || null,
      tags: (s?.tags ?? null),
    });

    setTeamDraft(
      (data.team ?? []).map(f => ({
        id: f.id,
        first_name: f.first_name ?? null,
        last_name: f.last_name ?? null,
        email: f.email ?? null,
        role: f.role ?? null,
        linkedin_url: f.linkedin_url ?? null,
        founder: f.founder ?? null
      }))
    );

    const seedRounds: DraftRound[] = (data.funding_rounds ?? []).map((r) => ({
      id: r.id,
      round_type: normalizeEnum(r.round_type, ROUND_TYPE_MAP),
      instrument: normalizeEnum(r.instrument, INSTRUMENT_MAP),
      instrument_type: normalizeEnum(r.instrument_type, CONVERTIBLE_TYPE_MAP),
      fundraising_amount_usd: r.fundraising_amount_usd ?? null,
      valuation_amount_usd: r.valuation_amount_usd ?? null,
      valuation_basis: normalizeEnum(r.valuation_basis, VALUATION_BASIS_MAP),
      valuation_cap_usd: r.valuation_cap_usd ?? null,
      discount_percent: r.discount_percent ?? null,
      updated_at: r.updated_at,
      set_current: r.id === data.current_round?.id,
    }));

    setRoundsDraft(seedRounds);
    setCurrentRoundIdDraft(data.current_round?.id ?? null);
  };

  const markRoundCurrent = (idx: number) => {
    const copy = roundsDraft.map((r, i) => ({ ...r, set_current: i === idx }));
    setRoundsDraft(copy);
    setCurrentRoundIdDraft(copy[idx].id ?? undefined);
  };




  // Completeness View
  if (showCompleteness && data) {
    return (
      <DealCompleteness
        deal={data}
        onBack={() => setShowCompleteness(false)}
        onRefreshed={refreshDeal}
        canEdit={canEdit}
      />
    );
  }

  return (
    <div className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 sm:py-8 space-y-6 sm:space-y-8">
      <DealHeaderSection
        myPipelineId={(data as any)?.my_pipeline_id ?? null}
        canEdit={isFounderOfThisDeal}
        isFounderOfThisDeal={isFounderOfThisDeal}
        isStartupOwnerOfThisDeal={isStartupOwnerOfThisDeal}
        isInMyPipeline={myInPipeline}
        dealDiligenceStage={data.diligence_stage || null}
        founder_is_fundraising={founderIsFundraising}
        myPipelineStage={myPipelineStage}
        currentRound={currentRoundMap}
        lastRound={lastRoundMap}
        scoreRefresh={scoreRefresh}
        onEditClick={() => {
          startEdit();
          setHeaderEditOpen(true);
        }}
        isVerified={data?.pitch_deck_status === 'verified'}
        openToRecommendations={data?.open_to_recommendations}
        companyName={companyName}
        oneLiner={oneLiner}
        sectorLabel={s?.sector?.name || s?.sector?.denormalized_name || null}
        numberEmployees={s?.number_employees || null}
        tags={s?.tags || []}
        stageDisplay={
          normalizeStage(data.current_round?.round_type || data.diligence_stage || undefined)
        }
        regionCountry={[codeToName.get(s?.country), s?.region].filter(Boolean).join(", ")}
        website={s?.website || null}
        linkedin={s?.linkedin_url || null}
        isCurrentlyRaising={isCurrentlyRaising}
        annualRevenueDisplay={annualRevenueDisplay}
        isPreProduct={effectiveIsPreProduct}
        isRevenueGenerating={isRevenueGenerating}
        dealId={id!}
        userId={user?.id ?? null}
        roleTags={{
          isFounder: !!roleTags.isFounder,
          isInvestor: !!roleTags.isInvestor,
          isConnector: !!roleTags.isConnector,
        }}
        // Enable founder inline pipeline-stage editing in header
        dealStageEditable={data.diligence_stage ?? null}
        onSaveDealStage={saveDealStage}
        onViewCompleteness={isFounderOfThisDeal ? () => setShowCompleteness(true) : undefined}
      />

      <div className="relative">
        {/* CONTENT (blurred for guests) */}
        <div
          aria-hidden={isGuest}
          className={isGuest
            ? "blur-[3px] md:blur-[4px] opacity-40 pointer-events-none select-none"
            : ""}
        >
          <Tabs
            value={activeTab}
            onValueChange={(v) => {
              setActiveTab(v as 'overview' | 'dataroom' | 'analytics');
              if (v === 'dataroom') {
                setHasVisitedDataroom(true);      // remembers they saw the dataroom
                setNudgeDataroomTab(false);       // kill any active nudge
              }
            }}
            className="space-y-8"
          >
            <TabsList className={cn(
              "h-auto bg-transparent border-0 border-b border-border/40 rounded-none p-0 w-full justify-start gap-0",
              canSeeAnalytics ? "grid grid-cols-3" : "grid grid-cols-2"
            )}>
              {/* --- Overview --- */}
              <TabsTrigger
                value="overview"
                className="relative bg-transparent rounded-none border-0 pb-3 pt-2 px-1 font-semibold text-sm text-muted-foreground transition-colors
                  data-[state=active]:text-tag-text data-[state=active]:bg-transparent data-[state=active]:shadow-none
                  after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:rounded-full after:bg-tag-text after:scale-x-0 after:transition-transform
                  data-[state=active]:after:scale-x-100"
              >
                Overview
              </TabsTrigger>

              {/* --- Dataroom --- */}
              <TabsTrigger
                value="dataroom"
                className={cn(
                  "relative bg-transparent rounded-none border-0 pb-3 pt-2 px-1 font-semibold text-sm text-muted-foreground transition-colors",
                  "data-[state=active]:text-tag-text data-[state=active]:bg-transparent data-[state=active]:shadow-none",
                  "after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:rounded-full after:bg-tag-text after:scale-x-0 after:transition-transform",
                  "data-[state=active]:after:scale-x-100",
                  nudgeDataroomTab ? "ring-0 text-tag-text/80" : ""
                )}
                onMouseEnter={() => setNudgeDataroomTab(false)}
                title={needsDataroom ? "Add your dataroom link or upload files" : undefined}
              >
                <span className="relative flex flex-col items-center gap-1">
                  <span>Data Room</span>
                  <span className="text-[9px] uppercase tracking-widest font-bold px-1.5 py-0.5 rounded border border-border/60 text-muted-foreground/70 leading-none">
                    ALPHA
                  </span>
                  {needsDataroom && <AttentionDot title="Add your dataroom" />}
                </span>
              </TabsTrigger>

              {/* --- Analytics --- */}
              {canSeeAnalytics && (
                <TabsTrigger
                  value="analytics"
                  className="relative bg-transparent rounded-none border-0 pb-3 pt-2 px-1 font-semibold text-sm text-muted-foreground transition-colors
                    data-[state=active]:text-tag-text data-[state=active]:bg-transparent data-[state=active]:shadow-none
                    after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:rounded-full after:bg-tag-text after:scale-x-0 after:transition-transform
                    data-[state=active]:after:scale-x-100"
                >
                  {!data?.analytics_approved && isInvestor && <Lock className="h-3 w-3 mr-1 opacity-70" />}
                  Analytics
                </TabsTrigger>
              )}
            </TabsList>

            <div className={cn(isGuest && "pointer-events-none select-none blur-sm")}>
              <TabsContent value="overview">
                <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-4 sm:gap-6 items-start">
                  {/* ── LEFT COLUMN ── */}
                  <div className="space-y-8">
                    {/* Pitch Deck */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">Presentation Deck</h3>
                        <div className="flex items-center gap-2">
                          {canEdit && (
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={onUpdateDeckClick}
                              disabled={isUpdatingDeck}
                              className="h-8 px-3 rounded-lg border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-semibold gap-1.5"
                            >
                              {isUpdatingDeck
                                ? <><RefreshCw className="h-3.5 w-3.5 animate-spin" /> {Math.round(updateDeckProgress)}%</>
                                : <><Pencil className="h-3.5 w-3.5" /> {data?.pitch_deck_id ? "Replace" : "Upload"}</>
                              }
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 px-3 rounded-lg border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-semibold gap-1.5"
                            onClick={() => data.pitch_deck_file_url && window.open(data.pitch_deck_file_url, '_blank')}
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            Open
                          </Button>
                        </div>
                      </div>
                      <DeckPreview url={data.pitch_deck_file_url} companyName={s?.name} />
                      <input
                        type="file"
                        ref={fileInputRef}
                        className="hidden"
                        accept=".pdf,.ppt,.pptx"
                        onChange={onFileChange}
                      />
                    </div>

                    {/* Performance Metrics (AI category scores) */}
                    <PerformanceMetricsCard
                      dealId={id!}
                      showInvestorCta={(isInvestor || isConnector) && !isFounderOfThisDeal}
                      showFounderCta={isFounderOfThisDeal}
                      onImproveScore={isFounderOfThisDeal ? () => setShowCompleteness(true) : undefined}
                    />

                    {/* Financial Projection */}
                    <div id="metrics-section">
                      <MetricsSection
                        dealId={id!}
                        canEdit={canEdit}
                        metrics={metricsMatrix}
                        onRefreshed={(fresh) => setData(fresh)}
                        toast={({ title, description, variant }) => toast({ title, description, variant })}
                        isEditing={metricsEditing}
                        onEditingChange={setMetricsEditing}
                        dealCurrency={data.currency ?? 'USD'}
                        currencyMode={currencyMode}
                        onCurrencyModeChange={setCurrencyMode}
                      />
                    </div>

                    {/* Funding Milestones */}
                    <div id="funding-section">
                      <FundingMilestones
                        rounds={data.funding_rounds ?? []}
                        currentRoundId={data.current_round?.id ?? null}
                        canEdit={canEdit}
                        dealId={id}
                        dealCurrency={data.currency ?? "USD"}
                        onRefresh={refreshDeal}
                        currencyMode={currencyMode}
                        onCurrencyModeChange={setCurrencyMode}
                      />
                    </div>
                  </div>

                  {/* ── RIGHT SIDEBAR ── */}
                  <div className="lg:self-start lg:sticky lg:top-4">
                    <div className="space-y-3">
                      {/* Company Summary (core business description) */}
                      <CompanySummaryCard
                        summary={data.startup?.company_summary ?? null}
                        deckId={data.pitch_deck_id}
                        teamMembers={data.team ?? []}
                        currentEditorEmail={currentDealEditorEmail}
                        dealId={id!}
                        canEditFounders={canEdit}
                        canTransferEditor={canEdit}
                        onFoundersSaved={refreshDeal}
                        isVerified={data?.pitch_deck_status === 'verified'}
                        isEditing={foundersEditing}
                        onEditingChange={setFoundersEditing}
                        showEmails={isAdmin || isFounderOfThisDeal}
                        hideTeam
                        compact
                        isInvestor={isInvestor}
                      />
                      <FoundingTeamSidebar
                        teamMembers={data.team ?? []}
                        isFounderOfThisDeal={isFounderOfThisDeal}
                        isInvestor={isInvestor}
                        companyName={s?.name ?? null}
                        canTransferEditor={canEdit}
                        canWriteNote={isInvestor}
                        initialNote={(data as any).my_investor_note ?? null}
                        investorDealId={(data as any).my_pipeline_id ?? null}
                        investorUserId={isInvestor ? user?.id ?? null : null}
                        investorNotes={isFounderOfThisDeal ? investorNotes : []}
                        dealId={id!}
                        onRefresh={refreshDeal}
                      />
                    </div>
                  </div>
                </div>{/* ── end grid ── */}

                {/* Header edit dialog (fields above tabs) */}
                <Dialog
                  open={headerEditOpen}
                  onOpenChange={(o) => { if (!o) { setHeaderEditOpen(false); } }}
                >
                  {/* Softer, blurred overlay */}
                  <DialogOverlay className="fixed inset-0 bg-black/40 backdrop-blur-[2px]" />

                  <DialogContent
                    className="
    max-w-2xl
    rounded-3xl border shadow-xl bg-background/95
    p-0
    data-[state=open]:animate-in data-[state=closed]:animate-out
  "
                    // prevent scroll cut-off for nested popovers/selects
                    style={{
                      // Let Radix portal the popovers outside the clipping area
                      overflow: "visible",
                    }}
                  >
                    <div
                      className="max-h-[90vh] overflow-y-auto overscroll-contain"
                      onWheel={(e) => e.stopPropagation()}
                      onTouchMove={(e) => e.stopPropagation()}
                    >
                      <DialogHeader className="px-6 py-4 border-b">
                        <DialogTitle className="text-base font-semibold">Edit basic details</DialogTitle>
                      </DialogHeader>

                      {/* Soft card wrapper for the form */}
                      <div className="p-4 sm:p-6">
                        {startupDraft && (
                          <div className="space-y-5">
                            <div className="rounded-2xl border bg-card/40 shadow-sm p-4 sm:p-6">
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">

                                {/* Name */}
                                <div className="sm:col-span-2">
                                  <Label className="text-xs text-muted-foreground">Company name</Label>
                                  <Input
                                    className="soft-input"
                                    value={startupDraft.name ?? ""}
                                    onChange={(e) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), name: e.target.value || null }))
                                    }
                                  />
                                </div>

                                {/* One-liner */}
                                <div className="sm:col-span-2">
                                  <Label className="text-xs text-muted-foreground">One-liner</Label>
                                  <Input
                                    className="soft-input"
                                    value={startupDraft.one_liner ?? ""}
                                    onChange={(e) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), one_liner: e.target.value || null }))
                                    }
                                  />
                                </div>

                                {/* Sector */}
                                <div>
                                  <Label className="text-xs text-muted-foreground">Sector</Label>
                                  <Select
                                    value={startupDraft.sector_id ?? ""}
                                    onValueChange={(val) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), sector_id: val || null, sub_sector_id: null }))
                                    }
                                  >
                                    <SelectTrigger className="soft-input">
                                      <SelectValue placeholder="Choose sector" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl shadow-lg">
                                      {sectorOptions.map((opt) => (
                                        <SelectItem key={opt.id} value={opt.id}>
                                          {opt.name}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>



                                {/* Team size */}
                                <div>
                                  <Label className="text-xs text-muted-foreground">Team size</Label>
                                  <Select
                                    value={startupDraft.number_employees ?? ""}
                                    onValueChange={(val) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), number_employees: val || null }))
                                    }
                                  >
                                    <SelectTrigger className="soft-input">
                                      <SelectValue placeholder="Choose team size" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl shadow-lg">
                                      {EMPLOYEE_RANGE_OPTIONS.map((opt) => (
                                        <SelectItem key={opt} value={opt}>
                                          {opt}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>

                                {/* Tags */}
                                <div className="sm:col-span-2">
                                  <Label className="text-xs text-muted-foreground">Tags</Label>
                                  <TagsInput
                                    value={(startupDraft.tags ?? []) as string[]}
                                    onChange={(next) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), tags: next.length ? next : null }))
                                    }
                                    placeholder="Type a tag and press Enter"
                                  />
                                </div>

                                {/* Country */}
                                <div>
                                  <Label className="text-xs text-muted-foreground">Country</Label>
                                  <CountryCombobox
                                    value={startupDraft.country ?? ""}
                                    options={countryOptions}
                                    onChange={(code) =>
                                      setStartupDraft((d) => {
                                        const next = { ...(d ?? {}) };
                                        next.country = code || null;
                                        next.region = code ? regionFromCountry(code) || null : null;
                                        return next;
                                      })
                                    }
                                  />
                                </div>

                                {/* Region (auto) */}
                                <div>
                                  <Label className="text-xs text-muted-foreground">Region (auto)</Label>
                                  <Input className="soft-input" value={startupDraft.region ?? ""} readOnly disabled />
                                </div>

                                {/* Website */}
                                <div>
                                  <Label className="text-xs text-muted-foreground">Website</Label>
                                  <Input
                                    className="soft-input"
                                    value={startupDraft.website ?? ""}
                                    onChange={(e) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), website: e.target.value || null }))
                                    }
                                    placeholder="https://…"
                                  />
                                </div>

                                {/* LinkedIn */}
                                <div>
                                  <Label className="text-xs text-muted-foreground">LinkedIn URL</Label>
                                  <Input
                                    className="soft-input"
                                    value={startupDraft.linkedin_url ?? ""}
                                    onChange={(e) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), linkedin_url: e.target.value || null }))
                                    }
                                  />
                                </div>

                                {/* ARR range + pre-product */}
                                <div>
                                  <Label className="text-xs text-muted-foreground">Annual revenue range (USD)</Label>
                                  <Select
                                    value={startupDraft.annual_revenue_usd ?? ""}
                                    onValueChange={(val) =>
                                      setStartupDraft((d) => ({ ...(d ?? {}), annual_revenue_usd: val || null }))
                                    }
                                  >
                                    <SelectTrigger className="soft-input">
                                      <SelectValue placeholder="Select range" />
                                    </SelectTrigger>
                                    <SelectContent className="rounded-xl shadow-lg">
                                      {ARR_RANGE_OPTIONS.map((opt) => (
                                        <SelectItem key={opt} value={opt}>
                                          {opt}
                                        </SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                </div>

                                <div className="flex items-center gap-2 pt-5">
                                  <Checkbox
                                    id="dlg_is_pre_product"
                                    checked={!!startupDraft.is_pre_product}
                                    onCheckedChange={(v) => setStartupDraft((d) => ({ ...(d ?? {}), is_pre_product: !!v }))}
                                    className="rounded-md"
                                  />
                                  <Label htmlFor="dlg_is_pre_product">Pre-product</Label>
                                </div>

                                <div className="flex items-center gap-2 pt-5">
                                  <Checkbox
                                    id="dlg_open_to_recs"
                                    checked={openToRecsDraft}
                                    onCheckedChange={(v) => setOpenToRecsDraft(!!v)}
                                    className="rounded-md"
                                  />
                                  <Label htmlFor="dlg_open_to_recs">Open to Recommendations</Label>
                                </div>
                              </div>
                              {/* Pipeline / Deal Stage (editable from header dialog) */}



                            </div>

                            {/* Actions */}
                            <div className="flex justify-end gap-2">
                              <Button variant="ghost" onClick={() => setHeaderEditOpen(false)}>
                                Discard
                              </Button>
                              <Button
                                className="rounded-xl bg-primary text-primary-foreground hover:bg-primary/90"
                                disabled={savingHeader || !id}
                                onClick={async () => {
                                  if (!id || !startupDraft) return;
                                  try {
                                    setSavingHeader(true);
                                    const patch: UpdateDealPatch = {};
                                    const orig = data.startup;
                                    const base: any = {};
                                    const setIfChanged = (k: keyof typeof startupDraft, ov: any) => {
                                      if ((startupDraft as any)[k] !== ov) (base as any)[k] = (startupDraft as any)[k];
                                    };
                                    setIfChanged("name", orig.name);
                                    setIfChanged("one_liner", orig.one_liner);
                                    setIfChanged("sector_id", orig.sector?.id ?? null);
                                    setIfChanged("sub_sector_id", orig.sub_sector?.id ?? null);
                                    setIfChanged("number_employees", orig.number_employees);
                                    setIfChanged("tags", orig.tags ?? null);
                                    setIfChanged("country", orig.country);
                                    setIfChanged("region", orig.region);
                                    setIfChanged("website", orig.website);
                                    setIfChanged("linkedin_url", orig.linkedin_url);
                                    setIfChanged("annual_revenue_usd", orig.annual_revenue_usd);
                                    setIfChanged("is_pre_product", orig.is_pre_product);
                                    if (Object.keys(base).length) patch.startup = base;

                                    if ((pipelineStageDraft ?? null) !== (data.diligence_stage ?? null)) {
                                      (patch as any).diligence_stage = pipelineStageDraft ?? null;
                                    }
                                     if (openToRecsDraft !== (data.open_to_recommendations ?? false)) {
                                       patch.open_to_recommendations = openToRecsDraft;
                                     }
                                    await dealService.updateDeal(id, patch);
                                    const fresh = await dealService.getDealDetail(id);
                                    setData(fresh);
                                    setHeaderEditOpen(false);
                                    toast({ title: "Saved", description: "Details updated." });
                                  } catch (e: any) {
                                    toast({ title: "Save failed", description: String(e?.message ?? e), variant: "destructive" });
                                  } finally {
                                    setSavingHeader(false);
                                  }
                                }}
                              >
                                {savingHeader ? "Saving…" : "Save"}
                              </Button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                  </DialogContent>
                </Dialog>

              </TabsContent>

              <TabsContent value="dataroom">
                <DataroomPanel
                  dealId={id}
                  startupId={data.startup.id}
                  dealRoomUrl={dataroomUrl}
                  startupDealRoom={startupDealroomUrl}
                  roleTags={roleTags}
                  isFounderOfThisDeal={isFounderOfThisDeal}
                />
              </TabsContent>

              {canSeeAnalytics && (
                <TabsContent value="analytics">
                  <AnalyticsTab dealId={id} />
                </TabsContent>
              )}
            </div>
          </Tabs>
        </div>
        {isGuest && (
          <div className="pointer-events-none absolute inset-0 z-10 bg-background/60 backdrop-blur-[2px]" />
        )}
        <Dialog open={isGuest} modal onOpenChange={() => { }}>
          <DialogContent
            className="sm:max-w-md"
            onEscapeKeyDown={(e) => e.preventDefault()}
            onPointerDownOutside={(e) => e.preventDefault()}
          >
            <DialogHeader>
              <DialogTitle className="text-center text-xl">Sign in to view the full deal</DialogTitle>
            </DialogHeader>

            <div className="text-center text-sm text-muted-foreground mb-4">
              Unlock the full deal, data room, and analytics.
            </div>

            <div className="space-y-3">
              {/* Go to LOGIN */}
              <Button className="w-full" onClick={() => navigate(`/login?next=${nextUrl}`)}>
                Log in
              </Button>

              {/* Go to SIGNUP */}
              <Button variant="outline" className="w-full" onClick={() => navigate(`/signup?next=${nextUrl}`)}>
                Create account
              </Button>

              {/* tiny helper row */}
              <div className="text-xs text-center text-muted-foreground pt-1">
                Already have an account?{" "}
                <button
                  className="underline underline-offset-2 text-foreground"
                  onClick={() => navigate(`/login?next=${nextUrl}`)}
                >
                  Log in
                </button>
                {"  ·  "}
                New here?{" "}
                <button
                  className="underline underline-offset-2 text-foreground"
                  onClick={() => navigate(`/signup?next=${nextUrl}`)}
                >
                  Sign up
                </button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <AlertDialog open={modifyVerifiedConfirmOpen} onOpenChange={setModifyVerifiedConfirmOpen}>
        <AlertDialogContent className="max-w-md rounded-2xl">
          <AlertDialogHeader>
            <div className="flex items-center gap-2 mb-1">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </span>
              <AlertDialogTitle className="text-amber-700 text-lg">Modify Verified Deck?</AlertDialogTitle>
            </div>
            <AlertDialogDescription asChild>
              <div className="text-sm text-muted-foreground space-y-2">
                <p>This deck is currently <span className="font-semibold text-tag-text">VERIFIED</span>. Uploading a new version will:</p>
                <ul className="list-disc ml-5 space-y-1">
                  <li>Reset the deck status to <span className="font-medium text-foreground">unverified</span> (pending re-verification).</li>
                  <li>Notify investors who have access to this deal about the update.</li>
                </ul>
                <p className="pt-1">Are you sure you want to proceed?</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 sm:gap-2 mt-2">
            <AlertDialogCancel className="flex-1 sm:flex-none">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="flex-1 sm:flex-none bg-amber-600 hover:bg-amber-700 text-white font-medium shadow-sm"
              onClick={() => {
                setModifyVerifiedConfirmOpen(false);
                fileInputRef.current?.click();
              }}
            >
              Yes, Upload New Version
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default DealDetail;
