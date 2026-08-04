import React from "react";
import { useCallback, useEffect, useMemo, useReducer, useState, useRef } from "react";
import { Link } from "react-router-dom";
import { ToastAction } from "@/components/ui/toast";

import {
  ArrowLeft, ArrowRight, Upload, FileText, CheckCircle,
  Loader2, AlertTriangle, ExternalLink, FolderOpen, Sparkles, Plus, Trash2, RotateCcw
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { dealService, PitchDeckStatus, UploadEligibilityRow } from "@/services/dealService";
import { REGION_OPTIONS, regionFromCountry } from "@/lib/country_codes";
import { useSearchParams, useLocation, useNavigate } from "react-router-dom";
import FounderShareDialog from "@/components/FounderShareDialog";
import { getPitchDeckById } from "@/services/pitchDeckService";
import { sendInviteToFounder } from "@/services/pitchDeckService";
import ThirdPartyInviteDialog from "@/components/ThirdPartyInviteDialog";
import { CountrySelectField } from "@/components/deal/CountrySelectField";
import {
  TextField, TextareaField, NumberField, SelectField, BooleanField,
  reducer, Field, SectorOption, MLResult, isYYYY, isEmail,
  ClassificationEditor, TeamEditor, FundingHistoryEditor, ARR_RANGE_OPTIONS,
  EMPLOYEE_RANGE_OPTIONS, emptyField, deepClone, Classification, CompanyInfo, StartupInfo, FundingHistory, TeamMemberField,
  RoundFields, emptyFundingHistory, newId, verify, Metric, normalize, ROUND_LABEL, MetricsTableEditor
} from "@/components/Editors";
import { BRAND } from "@/config/brand";
import {
  DEAL_SCORE_STATUS,
  type DealScoreStatusDtoFE,
} from "@/services/dealService";


// ------- Timing knobs (UX + polling) -------
const PARSE_POLL_INTERVAL_MS = 2500;          // snappier progress updates (ML speed unchanged)
const PARSE_TIMEOUT_MS = 20 * 60 * 1000;      // 10 min (as requested)

const PARSE_PROGRESS_TICK_MS = 1500;          // slower progress feel
const PARSE_PROGRESS_INCREMENT = 1;           // 1% per tick → up to ~95%

const SCORE_POLL_INTERVAL_MS = 6000;          // longer interval between checks
const SCORE_TIMEOUT_MS = 10 * 60 * 1000;      // ≥ 5 min; keeping 10 for safety

const SCORE_PROGRESS_TICK_MS = 1500;          // slower progress feel
const SCORE_PROGRESS_INCREMENT = 1;           // 1% per tick → up to ~95%

const SCORE_MESSAGE_ROTATE_MS = 4500;         // rotate “focus” every ~4.5s

const HEARTBEAT_STALL_MS = 1200_000; // 50 minute

const FAST_POLL_MS = 1000;

// Map stage label ("Seed") → funding_history key ("seed")
const roundKeyFromLabel = (label?: string): keyof FundingHistory | null => {
  if (!label) return null;
  for (const k of Object.keys(ROUND_LABEL) as (keyof typeof ROUND_LABEL)[]) {
    if (ROUND_LABEL[k] === label) return k as keyof FundingHistory;
  }
  return null;
};

// Remove the round that matches the CURRENT stage from funding_history
const removeCurrentStageFromHistory = (
  fh: FundingHistory,
  stageLabel?: string
): FundingHistory => {
  const key = roundKeyFromLabel(stageLabel);
  if (!key) return fh;
  const copy = deepClone(fh);
  if (key in copy) {
    // wipe it so we don’t show “Seed” as both Current and Historical
    copy[key] = {
      fundraising_amount: { value: "", confidence: 0, reason: "" },
      instrument: { value: "", confidence: 0, reason: "" },
      instrument_type: { value: "", confidence: 0, reason: "" },
      valuation_amount: { value: "", confidence: 0, reason: "" },
      valuation_cap: { value: "", confidence: 0, reason: "" },
      valuation_basis: { value: "", confidence: 0, reason: "" },
      discount_percent: { value: "", confidence: 0, reason: "" },
    };
  }
  return copy;
};


/** Deal completion: X/Y (leaf fields only) */
const countLeaves = (root: unknown) => {
  let total = 0;
  let filled = 0;
  const walk = (n: any) => {
    if (!n || typeof n !== "object") return;
    if ("value" in n && "confidence" in n && "reason" in n) {
      total += 1;
      if (n.value !== "" && n.value !== undefined && n.value !== null) filled += 1;
      if (n.reason === "verified") filled += 0; // already counted; no double
      return;
    }
    if (Array.isArray(n)) { n.forEach(walk); return; }
    Object.values(n).forEach(walk);
  };
  walk(root);
  return { filled, total };
};

const acceptedFileTypes = [".pdf", ".ppt", ".pptx"];

const pickApiError = (e: any) => {
  const code = e?.data?.code ?? e?.code;
  const message =
    e?.data?.message ??
    e?.message ??
    'Something went wrong';
  return { code, message };
};


const SUPPORTED_CURRENCIES = ['USD','EUR','GBP','CAD','AUD','JPY','INR','SGD','CHF'] as const;
type SupportedCurrency = typeof SUPPORTED_CURRENCIES[number];

const NewDeal = () => {
  const { user, roleTags } = useAuth();
  const location = useLocation() as any;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  // For the ThirdPartyInviteDialog Component
  const isInvestor = !!roleTags?.isInvestor;
  const isFounder = !!roleTags?.isFounder;
  const isConnector = !!roleTags?.isConnector;
  const isThirdParty = isInvestor || isConnector;

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteSubmitting, setInviteSubmitting] = useState(false);

  const [step, setStep] = useState(1);
  const [currentDeckRow, setCurrentDeckRow] = useState<any | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [urlInput, setUrlInput] = useState("");
  const [urlError, setUrlError] = useState("");
  const [fileError, setFileError] = useState("");
  const [isValidating, setIsValidating] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [parseProgress, setParseProgress] = useState(0);

  const [state, dispatch] = useReducer(reducer, null);
  const [preQueue, setPreQueue] = useState(false);

  const [isVerifying, setIsVerifying] = useState(false);
  const [deckId, setDeckId] = useState<string | null>(null);
  const [deckStatus, setDeckStatus] = useState<PitchDeckStatus | null>(null);
  const [parseSource, setParseSource] = useState<"file" | "url" | null>(null);

  const [uploadProgress, setUploadProgress] = useState<number>(0);


  const { toast } = useToast();

  type FounderGuard = {
    blocked: boolean;
    hasDeals?: boolean;
    hasPendingInvite?: boolean;
    deals?: Array<UploadEligibilityRow>;
  };
  const [founderGuard, setFounderGuard] = useState<FounderGuard | null>(null);

  const [sectors, setSectors] = useState<SectorOption[] | undefined>(undefined);
  const [sectorsLoading, setSectorsLoading] = useState<boolean>(false);
  const [sectorsError, setSectorsError] = useState<string>("");

  // --- Scoring (AI) step state ---
  const [dealId, setDealId] = useState<string | null>(null);
  const [isScoring, setIsScoring] = useState(false);
  const [scoreProgress, setScoreProgress] = useState(0);
  const [scoreStatus, setScoreStatus] = useState<DealScoreStatusDtoFE | null>(null);
  const [scoreMessageIndex, setScoreMessageIndex] = useState(0);


  const cameFromUnverified = Boolean(location?.state?.viaUnverified);
  const wasInvitedByInvestor = location?.state?.invited === true;
  const invitingInvestorName = location?.state?.invitedBy as string | undefined;
  const [shareOpen, setShareOpen] = useState(false);
  const [shareBusy, setShareBusy] = useState(false);
  const [currency, setCurrency] = useState<SupportedCurrency>('USD');
  const pendingVerifyPayloadRef = useRef<any | null>(null);

  const invitedAfterVerifyRef = useRef(false);
  const invitedDeckRef = useRef<string | null>(null);

  // Lock inputs while work is happening
  const inputsDisabled = (isValidating || isParsing) || founderGuard?.blocked === true;

  // utility
  const openInviteSafely = useCallback((targetDeckId?: string) => {
    const effectiveDeckId = targetDeckId || deckId || null;
    if (!effectiveDeckId) return;

    if (isThirdParty && !inviteOpen && invitedDeckRef.current !== effectiveDeckId) {
      setInviteOpen(true);
      toast({
        title: "Invite a founder while we parse",
        description: "Parsing continues in the background. You can send the invite now.",
      });
    }
  }, [isThirdParty, inviteOpen, toast, deckId]);


  // prefer the root field, fall back to profile_metadata just in case
  const isRaisingNextRound =
    Boolean(user?.is_fundraising_next_round ??
      user?.profile_metadata?.founder?.is_fundraising_next_round);

  // Final label text:
  // - For founders: "Current stage (or last round if you are not raising)"
  // - For everyone else: keep "Stage"
  const stageLabelText = isFounder
    ? (isRaisingNextRound ? "Current stage" : "Last round")
    : "Stage";

  const val = (f?: { value?: any }) => (f?.value ?? "").toString();

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!roleTags?.isFounder) return; // investors/connectors unaffected
      try {
        const elig = await dealService.getUploadEligibility(); // current user
        if (!alive) return;

        if (!elig.eligible) {
          // Block + show the first few associations (deals or pending invites)
          setFounderGuard({
            blocked: true,
            hasDeals: !!elig.hasDeals,
            hasPendingInvite: !!elig.hasPendingInvite,
            deals: (elig.deals ?? [])
              .slice(0, 3)
              .map(x => ({
                invite_id: x.invite_id ?? "",                // required by FounderGuard
                source: x.source,                             // "deal" | "invite"
                startup_id: x.startup_id ?? "",               // required by FounderGuard
                deal_id: x.deal_id ?? "",                     // may be "" for invites
                startup_name: x.startup_name || "Startup",
                website: x.website ?? null,                   // keep nullability
              })),
          });
          const reason =
            (elig.reasons?.length ? elig.reasons.join(" ") :
              (elig.hasDeals && elig.hasPendingInvite
                ? "You already have a deal on the platform and also have a pending verification invite."
                : elig.hasDeals
                  ? "You already have a deal on the platform."
                  : "You have a pending verification invite."));

          toast({
            title: "Upload not available",
            description: reason,
          });
        } else {
          setFounderGuard({ blocked: false });
        }
      } catch {
        // if eligibility check fails, don't block — server still hard-blocks on upload
        setFounderGuard({ blocked: false });
      }
    })();
    return () => {
      alive = false;
    };
  }, [roleTags?.isFounder, toast]);

  useEffect(() => {
    const id = searchParams.get("deckId");
    if (!id || step !== 1) return;

    let alive = true;
    let stopPoll = false;
    let onVisible: () => void = () => {};

    (async () => {
      try {
        setIsParsing(true);
        setParseProgress(10);
        setDeckId(id);
        setParseSource("file");

        openInviteSafely(id);

        const fetchWithRetry = async (deckId: string, retries = 3): Promise<any> => {
          for (let attempt = 1; attempt <= retries; attempt++) {
            try {
              return await getPitchDeckById(deckId);
            } catch (e) {
              if (attempt === retries) throw e;
              await new Promise(r => setTimeout(r, 2000));
            }
          }
          throw new Error('Failed to load deck');
        };

        const pollUntilDone = async () => {
          const t0 = Date.now();
          while (alive && !stopPoll) {
            let row: any;
            try {
              row = await fetchWithRetry(id);
            } catch (e: any) {
              setIsParsing(false);
              toast({
                title: "Could not load deck",
                description: e?.message || "Check your connection. You can find your deck under Deals → Deals Pending Verification.",
                variant: "destructive",
              });
              return;
            }
            if (!alive) return;
            setCurrentDeckRow(row);
            const { percent, stage, stageLabel, status } = readDeckProgress(row);
            setParseProgress(prev => Math.max(prev, percent));
            setDeckStatus(status as PitchDeckStatus);
            setCurrentDeckRow({ ...row, __stageLabel: stageLabel, __stage: stage });

            if (status === "failed") {
              setIsParsing(false);
              toast({
                title: "Parsing failed",
                description: row.error_message || "Please try another file.",
                variant: "destructive",
              });
              return;
            }
            if (
              (status === "unverified" || percent >= 100 || stage === "done") &&
              row.parsed_data_json
            ) {
              try {
                const normalized = normalizeMLInput(row.parsed_data_json);
                dispatch({ type: "SET_ALL", payload: normalized });
                setParseProgress(100);
                setIsParsing(false);
                setStep(2);
                openInviteSafely(id);
                return;
              } catch (e: any) {
                console.error("normalizeMLInput error:", e);
                setIsParsing(false);
                toast({ title: "Parsing error", description: "Failed to read extracted data.", variant: "destructive" });
                return;
              }
            }
            if (Date.now() - t0 > PARSE_TIMEOUT_MS) {
              setIsParsing(false);
              toast({
                title: "Parsing is taking longer than expected",
                description: "Find this deck under Deals → Deals Pending Verification.",
                variant: "destructive",
              });
              return;
            }
            await new Promise(r => setTimeout(r, PARSE_POLL_INTERVAL_MS));
          }
        };

        onVisible = async () => {
          if (document.visibilityState !== "visible" || !alive) return;
          try {
            const row = await getPitchDeckById(id);
            if (!alive) return;
            const { percent, stage, stageLabel, status } = readDeckProgress(row);
            setCurrentDeckRow({ ...row, __stageLabel: stageLabel, __stage: stage });
            setParseProgress(prev => Math.max(prev, percent));
            setDeckStatus(status as PitchDeckStatus);
            if (status === "failed") {
              setIsParsing(false);
              toast({ title: "Parsing failed", description: row.error_message || "Please try another file.", variant: "destructive" });
              return;
            }
            if (
              (status === "unverified" || percent >= 100 || stage === "done") &&
              row.parsed_data_json
            ) {
              try {
                const normalized = normalizeMLInput(row.parsed_data_json);
                dispatch({ type: "SET_ALL", payload: normalized });
                setParseProgress(100);
                setIsParsing(false);
                setStep(2);
                openInviteSafely(id);
              } catch (e: any) {
                console.error("normalizeMLInput error:", e);
                setIsParsing(false);
                toast({ title: "Parsing error", description: "Failed to read extracted data.", variant: "destructive" });
              }
            }
          } catch {
            // ignore; next poll will retry
          }
        };
        document.addEventListener("visibilitychange", onVisible);

        let row: any;
        try {
          row = await fetchWithRetry(id);
        } catch {
          document.removeEventListener("visibilitychange", onVisible);
          setIsParsing(false);
          toast({
            title: "Could not load deck",
            description: "Check your connection. You can find your deck under Deals → Deals Pending Verification.",
            variant: "destructive",
          });
          return;
        }
        if (!alive) return;
        setCurrentDeckRow(row);
        setDeckStatus(row.status);

        if (row.status === "failed") {
          setIsParsing(false);
          toast({
            title: "Parsing failed",
            description: row.error_message || "Please try another file.",
            variant: "destructive",
          });
          return;
        }

        if (row.parsed_data_json) {
          try {
            const normalized = normalizeMLInput(row.parsed_data_json);
            dispatch({ type: "SET_ALL", payload: normalized });
            setParseProgress(100);
            setIsParsing(false);
            setStep(2);
            openInviteSafely(id);
            return;
          } catch (e: any) {
            console.error("normalizeMLInput error:", e);
            setIsParsing(false);
            toast({ title: "Parsing a pre-existing deck failed", description: "Invalid extracted data.", variant: "destructive" });
            return;
          }
        }

        void pollUntilDone();
      } catch (e: any) {
        setIsParsing(false);
        toast({
          title: "Could not load deck",
          description: e?.message || "Please try again. You can also find your deck under Deals → Deals Pending Verification.",
          variant: "destructive",
        });
      }
    })();

    return () => {
      alive = false;
      stopPoll = true;
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [searchParams, step, toast, dispatch, openInviteSafely]);


  // Rotating “what’s happening” messages during AI scoring
  const SCORING_MESSAGES = useMemo(
    () => [
      { kind: 'focus', title: 'Business', blurb: 'Analyzing problem–solution fit and value proposition.' },
      { kind: 'focus', title: 'Market', blurb: 'Sizing ICP, sales cycles, competition, and GTM motion.' },
      { kind: 'focus', title: 'Defensibility', blurb: 'Reviewing product moats, IP, and switching costs.' },
      { kind: 'focus', title: 'Team', blurb: 'Assessing founder experience and functional coverage.' },
      { kind: 'focus', title: 'Traction', blurb: 'Evaluating ARR, growth indicators, and customer logos.' },
      { kind: 'focus', title: 'Unit Economics', blurb: 'Checking ACV/ARPU, margins, CAC, payback, expansion.' },
      { kind: 'focus', title: 'Signals', blurb: 'Validating social proof, investors, pilots, and waitlists.' },
    ],
    []
  );

  const parsedFounders = useMemo(() => {
    const out: Array<{ id: number; firstName: string; lastName: string; email: string; role: string }> = [];

    // Preferred source: normalized state (available after full parse normalization)
    const normalizedTeam = state?.startup_info?.team ?? [];
    normalizedTeam.forEach((m, originalIdx) => {
      if (m?.founder?.value === true) {
        out.push({
          id: originalIdx, // keep original index for handleSendInvestorInvite
          firstName: String(m?.first_name?.value ?? ""),
          lastName: String(m?.last_name?.value ?? ""),
          email: String(m?.email?.value ?? ""),
          role: String(m?.role?.value ?? ""),
        });
      }
    });

    // If founder flags are not populated yet, still allow picking from parsed team list.
    if (out.length === 0 && normalizedTeam.length > 0) {
      normalizedTeam.forEach((m, originalIdx) => {
        const first = String(m?.first_name?.value ?? "").trim();
        const last = String(m?.last_name?.value ?? "").trim();
        const email = String(m?.email?.value ?? "").trim();
        if (!first && !last && !email) return;
        out.push({
          id: originalIdx,
          firstName: first,
          lastName: last,
          email,
          role: String(m?.role?.value ?? ""),
        });
      });
    }

    if (out.length > 0) return out;

    // Fallback source: live raw payload while parsing is still in progress
    const rawTeam: any[] = Array.isArray(currentDeckRow?.parsed_data_json?.startup_info?.team)
      ? currentDeckRow.parsed_data_json.startup_info.team
      : [];

    rawTeam.forEach((m, originalIdx) => {
      const founderRaw = m?.founder;
      const isFounder = founderRaw === true || founderRaw?.value === true;
      if (!isFounder) return;

      const first = m?.first_name?.value ?? m?.first_name ?? "";
      const last = m?.last_name?.value ?? m?.last_name ?? "";
      const email = m?.email?.value ?? m?.email ?? "";
      const role = m?.role?.value ?? m?.role ?? "";

      out.push({
        id: originalIdx,
        firstName: String(first),
        lastName: String(last),
        email: String(email),
        role: String(role),
      });
    });

    // If founder flags are absent in early ML output, allow list selection from any detected team member.
    if (out.length === 0) {
      rawTeam.forEach((m, originalIdx) => {
        const first = String(m?.first_name?.value ?? m?.first_name ?? "").trim();
        const last = String(m?.last_name?.value ?? m?.last_name ?? "").trim();
        const email = String(m?.email?.value ?? m?.email ?? "").trim();
        if (!first && !last && !email) return;
        const role = String(m?.role?.value ?? m?.role ?? "");
        out.push({
          id: originalIdx,
          firstName: first,
          lastName: last,
          email,
          role,
        });
      });
    }

    return out;
  }, [state, currentDeckRow?.parsed_data_json]);


  const isBlank = (f?: Field) => !f || f.value === "" || f.value === undefined || f.value === null;

  const parsingRef = useRef<HTMLDivElement | null>(null);


  const scrollIntoViewWithOffset = useCallback((el: HTMLElement, offset = 0) => {
    const y = el.getBoundingClientRect().top + window.scrollY - offset;
    const smooth = !window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    window.scrollTo({ top: y, behavior: smooth ? "smooth" : "auto" });
  }, []);


  useEffect(() => {
    if (isParsing && parsingRef.current) {
      // give the card a tick to mount
      setTimeout(() => {
        if (parsingRef.current) scrollIntoViewWithOffset(parsingRef.current, 0);
      }, 0);
    }
  }, [isParsing, scrollIntoViewWithOffset]);


  const onRevenueChange = useCallback((next: Metric) => {
    dispatch({ type: "SET_METRICS", payload: next });
  }, [dispatch]);


  const validateRequired = (ml: MLResult) => {
    const errs: string[] = [];
    const ci = ml.startup_info.company_info;

    // Classification
    if (isBlank(ml.classification.sector)) errs.push("Sector is required.");
    if (!Array.isArray(ml.classification.tags) || ml.classification.tags.length === 0)
      errs.push("Add at least one tag.");

    // Team
    const team = ml.startup_info.team || [];
    if (!team.length) errs.push("Add at least one team member.");

    // require at least one founder=true
    const founders = team.filter(m => m?.founder?.value === true);
    const anyFounder = founders.length > 0;
    if (!anyFounder) errs.push("Mark at least one team member as Founder.");

    // first/last required for every team member
    team.forEach((x, i) => {
      if (isBlank(x.first_name)) errs.push(`Team Member #${i + 1}: First name is required.`);
      if (isBlank(x.last_name)) errs.push(`Team Member #${i + 1}: Last name is required.`);

      // founder must be boolean or "" if present
      const fv = x?.founder?.value;
      if (!(fv === "" || typeof fv === "boolean")) {
        errs.push(`Team Member #${i + 1}: Founder must be true/false or blank.`);
      }

      // Email is optional for each member…
      // …but if provided, it must be valid
      const rawEmail = String(x.email?.value ?? "").trim();
      if (rawEmail && !isEmail(rawEmail)) {
        errs.push(`Team Member #${i + 1}: Enter a valid email or leave it blank.`);
      }
    });

    //  require at least ONE founder to have a valid email
    if (anyFounder) {
      const anyFounderWithValidEmail = founders.some(f =>
        !!String(f.email?.value ?? "").trim() && isEmail(String(f.email?.value ?? "").trim())
      );
      if (!anyFounderWithValidEmail) {
        errs.push("At least one founder must have a valid email.");
      }
    }

    // Company
    if (isBlank(ci.number_employees)) errs.push("Team size is required.");
    if (isBlank(ci.country)) errs.push("Country is required.");
    if (isBlank(ci.region)) errs.push("Region is required.");
    if (isBlank(ci.startup_stage)) errs.push("Stage is required.");
    if (isBlank(ci.annual_revenue_usd)) errs.push("Annual revenue (range) is required.");
    const pre = ci.is_pre_product?.value;
    const hasPre =
      typeof pre === "boolean" ||
      (typeof pre === "string" && /^(yes|no)$/i.test(pre.trim()));

    if (!hasPre) errs.push("Pre-product is required.");

    // Current round
    const tor = ml.startup_info.terms_of_current_round;
    if (isBlank(tor?.fundraising_amount)) errs.push("Current round: Amount (USD) is required.");
    if (isBlank(tor?.instrument)) errs.push("Current round: Instrument is required.");

    const tbl = ml?.startup_info?.metrics;

    if (tbl) {
      if (!Array.isArray(tbl.columns) || tbl.columns.length === 0) {
        errs.push("Metrics table: Columns are required.");
      }
      if (!Array.isArray(tbl.rows)) {
        errs.push("Metrics table: Rows must be an array.");
      } else {
        tbl.rows.forEach((row: any, i: number) => {
          if (!isYYYY(String(row?.year?.value ?? ""))) {
            errs.push(`Metrics row #${i + 1}: Year (YYYY) is required.`);
          }

          // is_projection is optional; if provided, it must be boolean or "".
          const proj = row?.is_projection?.value;
          if (proj !== "" && typeof proj !== "boolean") {
            errs.push(`Metrics row #${i + 1}: Projection must be true/false or blank.`);
          }

          // Each non-empty cell must be a number ≥ 0
          const cells: Record<string, any> = row?.cells ?? {};
          (tbl.columns as string[]).forEach((col) => {
            const v = cells?.[col]?.value;
            if (v === "" || v === null || v === undefined) return;
            const n = Number(String(v).replace(/,/g, ""));
            if (!Number.isFinite(n) || n < 0) {
              errs.push(`Metrics row #${i + 1} (“${col}”): must be a number ≥ 0.`);
            }
          });
        });
      }
    }

    return errs;
  };

  const computeExpectedRequiredTotal = (ml: MLResult) => {
    // Keep in sync with validateRequired above
    let total = 0;

    // classification (3)
    total += 3;

    // founders: 3 required fields per founder; minimum 1 founder
    const team = ml.startup_info.team || [];
    total += Math.max(1, team.length) * 3;

    // company (4): stage, team size, ARR amount, pre-product
    total += 4;

    // current round (2): amount + instrument
    total += 2;

    total += 1;

    // metrics: only Year is required per row
    const revs = ml.startup_info.metrics?.rows ?? [];
    total += revs.length;

    return total;
  };

  const requiredProgress = useMemo(() => {
    if (!state) return { filled: 0, total: 0 };
    const total = computeExpectedRequiredTotal(state);
    const missing = validateRequired(state).length;
    return { filled: Math.max(0, total - missing), total };
  }, [state]);


  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setSectorsLoading(true);
        setSectorsError('');
        const apiSectors = await dealService.getSectorOptions({ useCache: false });
        const mapped: SectorOption[] = (apiSectors ?? []).map((s: any) => ({
          value: s.denormalized_name,
          label: s.name,
        }));
        if (alive) setSectors(mapped);
      } catch (e) {
        console.error('[sectors] failed', e);
        if (alive) setSectorsError((e as any)?.message ?? 'Failed to load sectors');
      } finally {
        if (alive) setSectorsLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  /* --------- validators & uploads ---------- */
  const validateFile = (file: File): boolean => {
    const fileName = file.name.toLowerCase();
    const okExt = acceptedFileTypes.some(ext => fileName.endsWith(ext));
    if (!okExt) { setFileError(`Upload a PDF, PPT, or PPTX. Received: ${file.name}`); return false; }
    if (file.size > 100 * 1024 * 1024) { setFileError("File must be < 100MB"); return false; }
    setFileError(""); return true;
  };
  const validateUrl = async (url: string): Promise<boolean> => {
    if (!url) { setUrlError("Please enter a URL"); return false; }
    if (!/^https?:\/\/.+/.test(url)) { setUrlError("Enter a valid HTTP/HTTPS URL"); return false; }
    setIsValidating(true); setUrlError(""); await new Promise(r => setTimeout(r, 800));
    setIsValidating(false); return true;
  };

  const handleDrag = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") setDragActive(true);
    else if (e.type === "dragleave") setDragActive(false);
  }, []);
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation(); setDragActive(false);
    if (e.dataTransfer.files?.[0]) {
      const f = e.dataTransfer.files[0];
      if (validateFile(f)) { setUploadedFile(f); }
    }
  }, []);
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (validateFile(f)) {
      setUploadedFile(f);
      if (urlInput) {                            // clear URL if a file is chosen
        setUrlInput("");
        setUrlError("");
      }
    }
  };
  const canProceedStep1 =
    (!!uploadedFile && !fileError && !urlInput) || (!!urlInput && !urlError && !uploadedFile);



  const startParsing = async () => {
    try {
      if (founderGuard?.blocked) {
        toast({
          title: "Deal Limit Reached",
          description: "You already have a deal associated with your account."
        });
        return;
      }

      let id: string | undefined;

      // ---------- FILE path (signed URL; single PUT) ----------
      if (uploadedFile) {
        setParseSource("file");
        setIsParsing(true);
        setParseProgress(10);     // parse progress
        setUploadProgress(0);    // file upload progress (0..100)
        setPreQueue(true);
        invitedAfterVerifyRef.current = false;

        try {
          // 1) Start → PUT → Complete (backend then enqueues ML)
          const { deckId: newDeckId } = await dealService.uploadPitchDeckViaSignedUrl(
            uploadedFile,
            {
              onProgress: ({ pct }) => setUploadProgress(pct), // only while PUT is happening
            }
          );

          setUploadProgress(100);
          id = newDeckId;

        } catch (e: any) {
          setIsParsing(false);
          const { code, message } = pickApiError(e);
          if (code === 'FOUNDER_ALREADY_HAS_DEAL') {
            setFounderGuard({
              blocked: true,
              hasDeals: !!e?.data?.hasDeals,
              hasPendingInvite: !!e?.data?.hasPendingInvite,
              deals: e?.data?.associations?.slice?.(0, 3) || []
            });
            toast({
              title: 'You already have a deal',
              description: message,
              variant: 'destructive'
            });
          } else {
            toast({
              title: 'Upload failed',
              description: message || 'We could not upload your file. Please try again.',
              variant: 'destructive'
            });
          }
          return;
        }
      }

      // ---------- URL path (unchanged) ----------
      if (!id && urlInput) {
        const ok = await validateUrl(urlInput);
        if (!ok) return;

        setParseSource("url");
        setIsParsing(true);
        setParseProgress(10);
        setPreQueue(true);
        invitedAfterVerifyRef.current = false;

        try {
          const res = await dealService.uploadLink({ url: urlInput });
          id = res.id;
        } catch (e: any) {
          setIsParsing(false);
          const { code, message } = pickApiError(e);
          if (code === 'FOUNDER_ALREADY_HAS_DEAL') {
            setFounderGuard({
              blocked: true,
              hasDeals: !!e?.data?.hasDeals,
              hasPendingInvite: !!e?.data?.hasPendingInvite,
              deals: e?.data?.associations?.slice?.(0, 3) || []
            });
            toast({
              title: 'You already have a deal',
              description: message,
              variant: 'destructive',
            });
          } else {
            setUrlError(message || "We couldn’t verify or access that link.");
            toast({
              title: "Link verification failed",
              description: message || "Make sure the URL is publicly accessible, or upload the deck file instead.",
              variant: "destructive",
            });
          }
          return;
        }
      }

      // Nothing chosen
      if (!id) return;

      // ---------- Common: poll until parsed ----------
      setDeckId(id);
      setDeckStatus('pending');

      let stop = false;
      const pollUntilReady = async (deckId: string) => {
        const t0 = Date.now();
        while (!stop) {
          let row: any;
          try {
            row = await getPitchDeckById(deckId);
          } catch (e: any) {
            console.error("pollUntilReady fetch error:", e);
            // Wait and retry instead of crashing the loop
            await new Promise(r => setTimeout(r, PARSE_POLL_INTERVAL_MS));
            continue;
          }
          const { percent, stage, stageLabel, status, heartbeatAt } = readDeckProgress(row);

          // Drive UI from server
          setParseProgress(prev => Math.max(prev, percent));
          setDeckStatus(status as PitchDeckStatus);
          setCurrentDeckRow({ ...(row ?? {}), __stageLabel: stageLabel, __stage: stage });

          // Pre-queue → queued (let investors open invite dialog)
          if (hasReachedQueued(stage)) {
            if (preQueue) setPreQueue(false);
            if (isThirdParty && !inviteOpen && !invitedAfterVerifyRef.current) {
              invitedAfterVerifyRef.current = true;
              toast({ title: "Link verified", description: "You can invite a founder now." });
              openInviteSafely(deckId);
            }
          }

          // Watchdog: stalled heartbeat
          if (heartbeatAt) {
            const age = Date.now() - new Date(heartbeatAt).getTime();
            if (age > HEARTBEAT_STALL_MS) {
              setIsParsing(false);
              toast({
                title: "Parsing stalled",
                description: "The process paused for over 50 minutes. Please retry.",
                variant: "destructive",
              });
              return;
            }
          }

          // Terminal
          if (status === 'failed') {
            setIsParsing(false);
            toast({
              title: "Parsing failed",
              description: row.error_message || "Please try another file.",
              variant: "destructive",
            });
            return;
          }

          // Success
          if ((status === 'unverified' || percent >= 100 || stage === 'done') && row.parsed_data_json) {
            try {
              const normalized = normalizeMLInput(row.parsed_data_json);
              dispatch({ type: "SET_ALL", payload: normalized });
              setParseProgress(100);
              setIsParsing(false);
              setStep(2);
              openInviteSafely(deckId);
              return;
            } catch (e: any) {
              console.error("normalizeMLInput failed:", e);
              setIsParsing(false);
              toast({ title: "Parsing error", description: "Failed to read extracted data.", variant: "destructive" });
              return;
            }
          }

          // Timeout guard
          if (Date.now() - t0 > PARSE_TIMEOUT_MS) {
            setIsParsing(false);
            toast({
              title: "Parsing is taking longer than expected",
              description: "Please wait a bit and refresh, or try again.",
              variant: "destructive",
            });
            return;
          }

          const nextWait = preQueue ? FAST_POLL_MS : PARSE_POLL_INTERVAL_MS;
          await new Promise(r => setTimeout(r, nextWait));
        }
      };

      void pollUntilReady(id);
    } catch (e: any) {
      setIsParsing(false);
      const { message } = pickApiError(e);
      console.log(message || "Unexpected error");
      toast({
        title: "Something went wrong",
        description: message || "We got an unexpected error, please contact support",
        variant: "destructive"
      });
    }
  };
  /* --------- parse & poll ---------- */
  const startParsingCurrent = async () => {
    try {
      let id: string | undefined;

      if (uploadedFile) {
        setParseSource("file");
        setIsParsing(true);
        setParseProgress(10);
        const res = await dealService.uploadFile(uploadedFile);
        id = res.id;
        setPreQueue(true);
        invitedAfterVerifyRef.current = false;
        invitedDeckRef.current = null;

      } else if (urlInput) {
        const ok = await validateUrl(urlInput);
        if (!ok) return;
        setParseSource("url");

        try {
          setIsParsing(true);
          setParseProgress(10);
          const res = await dealService.uploadLink({ url: urlInput });
          id = res.id;

          // we’ll wait for ML to report `queued` before opening the dialog
          setPreQueue(true);
          invitedAfterVerifyRef.current = false; // reset for this run
          invitedDeckRef.current = null;
        } catch (e: any) {
          setIsParsing(false);
          setUrlError(
            "We couldn’t verify or access that link. Please make sure it’s publicly accessible (anyone with the link can view) or use the file upload option."
          );
          toast({
            title: "Link verification failed",
            description: "Make sure the URL is publicly accessible, or upload the deck file instead.",
            variant: "destructive",
          });
          return;
        }
      }

      setDeckId(id!);
      setDeckStatus('pending');

      let stop = false;

      const pollUntilReady = async (id: string) => {
        const t0 = Date.now();
        while (!stop) {
          const row = await getPitchDeckById(id);

          const { percent, stage, stageLabel, status, heartbeatAt } = readDeckProgress(row);

          // Drive UI from server
          setParseProgress(percent);
          setDeckStatus(status as PitchDeckStatus);

          // Optional: show stage text somewhere (see UI patch below)
          setCurrentDeckRow({ ...(row ?? {}), __stageLabel: stageLabel, __stage: stage });
          if (hasReachedQueued(stage)) {
            if (preQueue) setPreQueue(false);
            if (isThirdParty && !inviteOpen && !invitedAfterVerifyRef.current) {
              invitedAfterVerifyRef.current = true;
              toast({ title: "Link verified", description: "You can invite a founder now." });
              openInviteSafely(id);
            }
          }

          // watchdog: stalled heartbeat
          if (heartbeatAt) {
            const age = Date.now() - new Date(heartbeatAt).getTime();
            if (age > HEARTBEAT_STALL_MS) {
              setIsParsing(false);
              toast({
                title: "Parsing stalled",
                description: "The process paused for over a minute. Please retry.",
                variant: "destructive",
              });
              return;
            }
          }

          // terminal states
          if (status === 'failed') {
            setIsParsing(false);
            toast({
              title: "Parsing failed",
              description: row.error_message || "Please try another file.",
              variant: "destructive",
            });
            return;
          }

          // happy path
          if ((status === 'unverified' || percent >= 100 || stage === 'done') && row.parsed_data_json) {
            try {
              const normalized = normalizeMLInput(row.parsed_data_json);
              dispatch({ type: "SET_ALL", payload: normalized });
              setParseProgress(100);
              setIsParsing(false);
              setStep(2);
              openInviteSafely(id);
              return;
            } catch (e: any) {
              console.error("normalizeMLInput failed:", e);
              setIsParsing(false);
              toast({ title: "Parsing error", description: "Failed to read extracted data.", variant: "destructive" });
              return;
            }
          }

          // timeout guard
          if (Date.now() - t0 > PARSE_TIMEOUT_MS) {
            setIsParsing(false);
            toast({
              title: "Parsing is taking longer than expected",
              description: "Please wait a bit and refresh, or try again.",
              variant: "destructive",
            });
            return;
          }

          const nextWait =
            preQueue ? FAST_POLL_MS : PARSE_POLL_INTERVAL_MS;

          await new Promise(r => setTimeout(r, nextWait));
        }
      };


      // kick off background polling
      void pollUntilReady(id!);

      // ensure we stop polling if component unmounts or flow changes
      return () => { stop = true; };

    } catch (e: any) {
      setIsParsing(false);
      console.log(e?.message || "Unexpected error")
      toast({ title: "Something went wrong", description: "We got an unexpected error, please contact support", variant: "destructive" });
    }
  };

  const handleSendInvestorInvite = async (
    selectedIndex: number,
    email: string,
    overrideFirst?: string,
    overrideLast?: string
  ) => {
    if (!deckId) return;
    setInviteSubmitting(true);

    const isOther = selectedIndex === -1;
    const member = !isOther ? state?.startup_info.team?.[selectedIndex] : undefined;

    const founderFirstName = isOther ? (overrideFirst || "") : String(member?.first_name?.value ?? "");
    const founderLastName = isOther ? (overrideLast || "") : String(member?.last_name?.value ?? "");

    const startupName =
      state?.startup_info?.company_info?.startup_name?.value ||
      currentDeckRow?.startup_name || "";

    const goToExplore = () => navigate("/explore", { replace: true });

    try {
      // ⬅️ If the API fails, this will throw with your JSON error payload
      const res = await sendInviteToFounder({
        deckId,
        founderEmail: email,
        founderFirstName,
        founderLastName,
        startupName,
        deckFilename: currentDeckRow?.file_name || currentDeckRow?.filename || "",
        investorName: [user?.first_name, user?.last_name].filter(Boolean).join(" "),
      });

      // ✅ Success → close dialog (dialog unmounts) and *offer* navigation; don’t auto-redirect
      invitedDeckRef.current = deckId;
      setInviteOpen(false);
      
      let title = "Invite sent";
      let desc = "We emailed the founder a verification link.";
      
      if (res.status === "pending_parsing") {
        title = "Invite queued";
        desc = "Parsing continues. We'll email the founder once the deck is ready.";
      } else if (res.status === "automatically_accepted") {
        title = `Founder already on ${BRAND.name}`;
        desc = "This founder already has an account. They have been linked to this deck and notified via email.";
      }

      toast({
        title: title,
        description: desc,
        action: (
          <ToastAction altText="Open Explore" onClick={goToExplore}>
            Open Explore
          </ToastAction>
        ),
      });

    } catch (e: any) {
      // ❌ Failure → DO NOT navigate, DO NOT close dialog.
      // Let the dialog’s catch/render path show the server message + associations.
      const status = e?.status ?? e?.response?.status;
      const code = e?.data?.code ?? e?.response?.data?.code;

      if (status === 409 && code === "FOUNDER_ALREADY_VERIFIED") {
        invitedDeckRef.current = deckId;
        setInviteOpen(false);
        toast({
          title: "Founder already verified",
          description: "This deck already has an accepted founder. No further invite is needed.",
        });
        return;
      }

      if (status === 409 || code === "FOUNDER_INVITE_ALREADY_EXISTS") {
        toast({
          title: "Invite already exists",
          description: "You can review the existing invite on Explore.",
          action: (
            <ToastAction altText="Open Explore" onClick={goToExplore}>
              Open Explore
            </ToastAction>
          ),
        });
        return;
      } else {
        // Optional: lightweight toast; the dialog shows the detailed error block already.
        toast({
          title: "Invite failed",
          description: e?.message || "Please try again.",
          variant: "destructive",
        });
      }
      // IMPORTANT: rethrow only true failures so dialog can show actionable details
      throw e;
    } finally {
      setInviteSubmitting(false);
    }
  };


  /* --------- save ---------- */
  const finalizeUserEdits = (json: MLResult) => {
    const copy = deepClone(json);
    const walk = (node: any) => {
      if (!node || typeof node !== 'object') return;
      if ('value' in node && 'confidence' in node && 'reason' in node) {
        if (node.reason === 'user_editing') node.reason = 'verified';
        return;
      }
      Object.values(node).forEach(walk);
    };
    walk(copy);
    return copy;
  };

  const roundIsCompletelyEmpty = (r?: RoundFields): boolean => {
    if (!r) return true;
    return (
      String(r.fundraising_amount?.value ?? "") === "" &&
      String(r.instrument?.value ?? "") === "" &&
      String(r.instrument_type?.value ?? "") === "" &&
      String(r.valuation_amount?.value ?? "") === "" &&
      String(r.valuation_cap?.value ?? "") === "" &&
      String(r.valuation_basis?.value ?? "") === "" &&
      String(r.discount_percent?.value ?? "") === ""
    );
  };

  const pruneEmptyFundingHistory = (fh: FundingHistory): Partial<FundingHistory> => {
    const copy: Partial<FundingHistory> = {};
    (Object.keys(fh) as (keyof FundingHistory)[]).forEach(k => {
      const r = fh[k];
      if (!roundIsCompletelyEmpty(r)) copy[k] = r;
    });
    return copy;
  };

  const submitVerification = async () => {
    if (!deckId || !state || isVerifying) return;

    const errors = validateRequired(state);
    if (errors.length) {
      toast({
        title: "Please complete required fields",
        description: (
          <ul className="list-disc pl-4">
            {errors.slice(0, 5).map((e, i) => <li key={i}>{e}</li>)}
          </ul>
        ) as unknown as string,
        variant: "destructive",
        duration: 5000,
      });
      return;
    }


    try {
      const payload = finalizeUserEdits(state);
      const prunedFH = pruneEmptyFundingHistory(payload.startup_info.funding_history);
      payload.startup_info.funding_history = prunedFH as any;

      // Show share dialog only for investor-invited founder verification.
      if (!isThirdParty && cameFromUnverified && wasInvitedByInvestor) {
        pendingVerifyPayloadRef.current = payload;
        setShareOpen(true);
        return; // stop here; onConfirm will continue
      }

      setIsVerifying(true);

      const res: any = await dealService.verifyPitchDeck(deckId, payload, {
        recommendToOthers: false,
        currency,
      });

      setIsVerifying(false);

      const newDealId = res?.deal_id;
      if (!newDealId) {
        toast({ title: "Verification succeeded, but no deal id returned", description: "Cannot start scoring", variant: "destructive" });
        return;
      }

      setDealId(newDealId);

      toast({ title: "Pitch deck verified", description: "Starting AI scoring…", duration: 2000 });

      // Kick off Step 3: AI Scoring
      void startScoringFlow(deckId, newDealId);

      dealService.provisionDealRoom(deckId, {
        writerEmails: [user.email],
        fireAndForget: true,              // default on server, but explicit is fine
      }).catch(() => {
        // non-fatal — can show a soft toast if you want
      });

    } catch (e: any) {
      toast({ title: "Save failed", description: e?.message || "Could not verify", variant: "destructive" });
    } finally {
      setIsVerifying(false); // <-- always clear loading state
    }
  };

  function normalizeMLInput(raw: any): MLResult {
    const safe = (x: any): Field =>
      x && typeof x === "object" && "value" in x && "confidence" in x && "reason" in x
        ? x
        : emptyField();

    // ---- Classification ----
    const classification: Classification = {
      sector: safe(raw?.classification?.sector),
      sub_sector: safe(raw?.classification?.sub_sector),
      tags: Array.isArray(raw?.classification?.tags) ? raw.classification.tags : [],
    };

    // ---- Company Info ----
    const ci = raw?.startup_info?.company_info ?? {};
    const company_info: CompanyInfo = {
      startup_name: safe(ci?.startup_name),
      website: safe(ci?.website),
      country: safe(ci?.country),
      region: safe(ci?.region),
      one_liner: safe(ci?.one_liner),
      startup_stage: safe(ci?.startup_stage),
      number_employees: safe(ci?.number_employees),
      annual_revenue_usd: safe(ci?.annual_revenue_usd ?? ci?.annual_revenue_range),
      is_pre_product: safe(ci?.is_pre_product),
    };

    // ---- Founders ----
    const teamRaw: any[] = Array.isArray(raw?.startup_info?.team) ? raw.startup_info.team : [];
    const team: TeamMemberField[] = teamRaw.map((f) => ({
      first_name: safe(f?.first_name),
      last_name: safe(f?.last_name),
      email: safe(f?.email),
      founder: safe(f?.founder),
      role: safe(f?.role),
      linkedin_url: safe(f?.linkedin_url)
    }));

    // ---- Terms of current round ----
    const torRaw = raw?.startup_info?.terms_of_current_round ?? {};
    const terms_of_current_round: RoundFields = {
      fundraising_amount: safe(torRaw?.fundraising_amount),
      instrument: safe(torRaw?.instrument),
      instrument_type: safe(torRaw?.instrument_type),
      valuation_amount: safe(torRaw?.valuation_amount),
      valuation_cap: safe(torRaw?.valuation_cap),
      valuation_basis: safe(torRaw?.valuation_basis),
      discount_percent: safe(torRaw?.discount_percent),
    };

    // ---- Funding history ----
    const fhRaw = raw?.startup_info?.funding_history ?? {};
    const funding_history: FundingHistory = {
      ...emptyFundingHistory(),
      ...Object.fromEntries(
        (Object.keys(fhRaw) as (keyof FundingHistory)[]).map((k) => [
          k,
          {
            fundraising_amount: safe(fhRaw[k]?.fundraising_amount),
            instrument: safe(fhRaw[k]?.instrument),
            instrument_type: safe(fhRaw[k]?.instrument_type),
            valuation_amount: safe(fhRaw[k]?.valuation_amount),
            valuation_cap: safe(fhRaw[k]?.valuation_cap),
            valuation_basis: safe(fhRaw[k]?.valuation_basis),
            discount_percent: safe(fhRaw[k]?.discount_percent),
          } as RoundFields,
        ])
      ),
    };

    // ---- Metrics (matrix): prefer startup_info.metrics; fallback to legacy company_info.(metrics|ext_metrics)
    const matrixRaw =
      raw?.startup_info?.metrics ??
      raw?.startup_info?.company_info?.metrics ??
      raw?.startup_info?.company_info?.ext_metrics;

    // Always return a matrix object (even if empty) to satisfy typing + UI
    let metrics: Metric = { columns: [], rows: [] };

    if (matrixRaw && Array.isArray(matrixRaw.columns) && Array.isArray(matrixRaw.rows)) {
      const cols: string[] = matrixRaw.columns.slice();
      const toField = (x: any): Field => safe(x);

      metrics = {
        columns: cols,
        rows: matrixRaw.rows.map((r: any) => {
          const cells: Record<string, Field> = Object.fromEntries(
            cols.map((c) => [c, toField(r?.cells?.[c])])
          );
          return {
            year: toField(r?.year),
            is_projection: toField(r?.is_projection),
            cells,
          };
        }),
      };
    }

    return {
      classification,
      startup_info: {
        company_info,
        team,
        terms_of_current_round,
        funding_history,
        metrics,
      },
    };
  }



  // Runs the AI scoring flow after verify: start job, show step 3, poll until done, then move to step 4
  // startScoringFlow
  const startScoringFlow = useCallback(async (deckId: string, dealId: string) => {
    setIsScoring(true);
    setScoreProgress(0);
    setScoreStatus(DEAL_SCORE_STATUS.PENDING);
    setStep(3);

    try {
      await dealService.startDealScoring(deckId);
    } catch (e: any) {
      setIsScoring(false);
      setScoreStatus(DEAL_SCORE_STATUS.FAILED);
      toast({
        title: "Could not start AI scoring",
        description: e?.message || "Please try again.",
        variant: "destructive"
      });
      return;
    }

    // Slower progress & slower rotating messages
    const progTick = setInterval(
      () => setScoreProgress(p => Math.min(p + SCORE_PROGRESS_INCREMENT, 95)),
      SCORE_PROGRESS_TICK_MS
    );
    const msgTick = setInterval(
      () => setScoreMessageIndex(i => (i + 1) % SCORING_MESSAGES.length),
      SCORE_MESSAGE_ROTATE_MS
    );

    try {
      const finalStatus = await dealService.pollDealScoreStatus(dealId, {
        intervalMs: SCORE_POLL_INTERVAL_MS,
        timeoutMs: SCORE_TIMEOUT_MS,   // 10 min (>= 5)
      });

      clearInterval(progTick);
      clearInterval(msgTick);

      const next = finalStatus === DEAL_SCORE_STATUS.NONE
        ? DEAL_SCORE_STATUS.PENDING
        : finalStatus;

      setScoreStatus(next);
      setScoreProgress(100);
      setIsScoring(false);

      if (finalStatus === DEAL_SCORE_STATUS.COMPLETED) {
        setStep(4);
      } else {
        toast({
          title: "AI scoring failed",
          description: "You can try again now, or wait a couple of minutes and retry.",
          variant: "destructive"
        });
      }
    } catch (e: any) {
      clearInterval(progTick);
      clearInterval(msgTick);
      setIsScoring(false);
      setScoreStatus(DEAL_SCORE_STATUS.FAILED);
      toast({
        title: "AI scoring timed out",
        description: "You can retry now, or wait a minute and try again.",
        variant: "destructive"
      });
    }
  }, [SCORING_MESSAGES.length, toast]);

  /* --------- Completion ---------- */
  const completion = useMemo(() => state ? countLeaves(state.startup_info) : { filled: 0, total: 0 }, [state]);

  const handleShareConfirm = async ({ recommendToOthers }: { recommendToOthers: boolean }) => {
    if (!deckId || !pendingVerifyPayloadRef.current) { setShareOpen(false); return; }
    setShareBusy(true);
    setIsVerifying(true);
    try {
      const res: any = await dealService.verifyPitchDeck(deckId, pendingVerifyPayloadRef.current, {
        recommendToOthers,
        currency,
      });
      // continue success path (start scoring, etc.)
      setShareOpen(false);
      pendingVerifyPayloadRef.current = null;

      const newDealId = res?.deal_id;
      if (!newDealId) {
        toast({
          title: "Verification succeeded, but no deal id returned",
          description: "Cannot start scoring",
          variant: "destructive",
        });
        return;
      }
      setDealId(newDealId);
      toast({ title: "Pitch deck verified", description: "Starting AI scoring…", duration: 2000 });
      void startScoringFlow(deckId, newDealId);
      dealService.provisionDealRoom(deckId, { writerEmails: [user.email], fireAndForget: true }).catch(() => { });
    } catch (e: any) {
      toast({ title: "Save failed", description: e?.message || "Could not verify", variant: "destructive" });
    } finally {
      setShareBusy(false);
      setIsVerifying(false);
    }
  };

  const handleShareCancel = () => {
    setShareOpen(false);
    pendingVerifyPayloadRef.current = null;
  };

  const STAGE_LABELS: Record<string, string> = {
    queued: 'Preparing your deck',
    extract_text: 'Reading your deck',
    extract_values: 'Finding key details',
    classify: 'Grouping related themes',
    postprocess: 'Polishing the gathered data',
  };

  const STAGE_WEIGHTS: Record<string, number> = {
    queued: 0.00,
    extract_text: 0.40,
    extract_values: 0.30,
    classify: 0.20,
    postprocess: 0.10,
  };

  const ORDERED_STAGES = ['queued', 'extract_text', 'extract_values', 'classify', 'postprocess'] as const;
  const hasReachedQueued = (stage?: string) => {
    const i = ORDERED_STAGES.indexOf(String(stage) as any);
    const q = ORDERED_STAGES.indexOf('queued');
    return i >= q && i !== -1;
  };

  const overallPercent = (stage: string, frac: number) => {
    const order = ORDERED_STAGES;
    let done = 0;
    for (const k of order) {
      if (k === stage) break;
      done += STAGE_WEIGHTS[k] ?? 0;
    }
    const pct = (done + (STAGE_WEIGHTS[stage] ?? 0) * Math.max(0, Math.min(1, frac ?? 0))) * 100;
    return Math.round(pct);
  };

  const readDeckProgress = (row: any) => {
    const prog =
      row?.processing_state ??             // <—  this is what your API sends
      row?.processing_state_json ??
      row?.processing_json ??
      row?.ml_progress ??
      row?.progress ??
      null;

    const meta = prog?.meta ?? {};
    const hb =
      prog?.heartbeat_at ??
      prog?.last_heartbeat_at ??
      prog?.heartbeatAt ??
      null;

    // Prefer server-computed percent; otherwise compute from stage + meta.pages_done/total_pages
    let percent = Number.isFinite(Number(prog?.percent))
      ? Number(prog.percent)
      : (
        meta?.total_pages
          ? overallPercent(String(prog?.stage ?? ''), (Number(meta.pages_done) || 0) / (Number(meta.total_pages) || 1))
          : 0
      );

    percent = Math.max(0, Math.min(100, Math.round(percent)));
    // For UX, avoid tiny non-zero values; once parsing starts, show at least 10%.
    if (percent <= 10) {
      percent = 10;
    }

    return {
      percent,
      stage: String(prog?.stage ?? ''),
      stageLabel: STAGE_LABELS[String(prog?.stage ?? '')] ?? '',
      status: String(prog?.status ?? row?.status ?? ''),
      heartbeatAt: hb ? new Date(hb).toISOString() : null,
      meta,
    };
  };

  const handleRetryScoring = useCallback(async () => {
    if (!deckId || !dealId) return;
    // Reset local UI state
    setScoreStatus(DEAL_SCORE_STATUS.PENDING);
    setScoreProgress(0);
    setIsScoring(true);
    // Kick off the flow again
    await startScoringFlow(deckId, dealId);
  }, [deckId, dealId, startScoringFlow]);

  const sectorLabelByValue = useMemo(() => {
    const m = new Map<string, string>();
    (sectors ?? []).forEach(s => m.set(s.value, s.label));
    return m;
  }, [sectors]);

  const getSectorLabel = (raw?: string) => {
    if (!raw) return "-";
    return sectorLabelByValue.get(raw) ?? raw; // or "–" if you prefer to hide raw
  };

  const currentStage = currentDeckRow?.__stage as string | undefined;
  const currentStageLabel = currentDeckRow?.__stageLabel as string | undefined;
  const isValidatingPhase = !hasReachedQueued(currentStage);

  const parsingTitle = isValidatingPhase
    ? (parseSource === "file" ? "Uploading file…" : "Validating link…")
    : (currentStageLabel || "Parsing with AI…");

  const parsingBlurb = isValidatingPhase
    ? (parseSource === "file"
      ? "Uploading your deck and preparing it for analysis."
      : "Checking access and preparing your link.")
    : "We’re preparing everything for review.";

  // Are we currently uploading the file (before parsing)?
  const isUploading = parseSource === "file" && isParsing && uploadProgress < 100;

  // One smart value to feed the <Progress/> bar
  // visibleProgress is either upload (0..100) or parse (0..100). 
  // We clamp it to 10 minimum once we start the parsing phase to avoid the 10->0 flickering.
  const rawProgress = isUploading ? uploadProgress : parseProgress;
  const visibleProgress = isParsing ? Math.max(10, rawProgress) : rawProgress;

  // Titles/descriptions that change when uploading
  const uploadingTitle = "Uploading file…";
  const uploadingBlurb = "Sending your deck to secure storage.";
  const visibleTitle = isUploading ? uploadingTitle : parsingTitle;
  const visibleBlurb = isUploading ? uploadingBlurb : parsingBlurb;


  /* --------- UI ---------- */
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Create New Deal</h1>
          <p className="text-muted-foreground mt-1">Upload your pitch deck or URL to get started</p>
        </div>
        <Link to="/deals">
          <Button variant="outline" className="text-tag-text border-tag-text/40 hover:text-tag-text hover:bg-tag-bg"><ArrowLeft className="mr-2 h-4 w-4" />Back to Deals</Button>
        </Link>
      </div>

      {/* Steps */}
      <div className="flex items-center justify-center space-x-4 mb-8">
        {[
          { num: 1, label: "Upload", icon: Upload },
          { num: 2, label: "Parse & Review", icon: Sparkles },
          { num: 3, label: "AI Scoring", icon: Loader2 },
          { num: 4, label: "Confirmation", icon: CheckCircle },
        ].map((s, i) => (
          <div key={s.num} className="flex items-center">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium border-2 ${s.num <= step ? "bg-primary text-primary-foreground border-primary" : "bg-background text-muted-foreground border-border"
              }`}>
              {s.num < step ? <CheckCircle className="h-5 w-5" /> : <s.icon className="h-5 w-5" />}
            </div>
            <span className={`ml-2 text-sm ${s.num <= step ? "text-foreground font-medium" : "text-muted-foreground"}`}>{s.label}</span>
            {i < 3 && <div className={`w-12 h-0.5 mx-4 ${s.num < step ? "bg-primary" : "bg-border"}`} />}
          </div>
        ))}
      </div>

      {/* Step 1: Upload */}
      {step === 1 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center"><Upload className="mr-2 h-5 w-5" />Upload Your Pitch Deck</CardTitle>
            <CardDescription>Choose to upload a file or provide a URL</CardDescription>
          </CardHeader>
          {founderGuard?.blocked && (
            <div className="mb-4 rounded-md border border-amber/40 bg-amber-bg p-4 text-sm">
              <div className="font-medium mb-1">You can’t create a new deal right now</div>
              <div className="text-muted-foreground">
                {/*
        Show precise reason:
        - If there are existing deals → they already have a deal
        - Else treat as pending invite case
      */}
                {founderGuard.hasDeals
                  ? <>You already have a deal on the platform. Manage your existing deal instead.</>
                  : <>You have a pending invite to verify a pitch deck.</>
                }
                {' '}If this is unexpected, contact <a className="underline" href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>.
              </div>

              {!!founderGuard.deals?.length && (
                <ul className="mt-2 list-disc pl-5">
                  {founderGuard.deals.map(d => (
                    <li key={d.deal_id}>
                      {d.startup_name || 'Startup'} {d.website ? <span className="text-muted-foreground">({d.website})</span> : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}



          <CardContent className="space-y-6">
            {/* File */}
            <div className="space-y-4">
              <Label className="text-base font-medium">Upload File</Label>
              <div
                className={`border-2 border-dashed rounded-lg p-8 text-center transition-colors ${dragActive ? "border-primary bg-primary/5"
                  : uploadedFile ? "border-success/40 bg-success-bg dark:border-success/40/40 dark:bg-success/10"
                    : fileError ? "border-destructive/40 bg-destructive-bg dark:border-destructive/40/40 dark:bg-destructive/10"
                      : "border-border hover:border-primary/50"
                  }`}
                onDragEnter={handleDrag} onDragLeave={handleDrag} onDragOver={handleDrag} onDrop={handleDrop}
              >
                {uploadedFile ? (
                  <div className="space-y-2">
                    <FileText className="mx-auto h-12 w-12 text-success dark:text-success" />
                    <p className="text-sm font-medium text-success dark:text-success">{uploadedFile.name}</p>
                    <p className="text-xs text-success dark:text-success">{(uploadedFile.size / 1024 / 1024).toFixed(2)} MB</p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => { if (!isParsing) setUploadedFile(null); }}
                      disabled={isParsing /* locked while parsing unless you add cancel */}
                    >
                      Remove File
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <Upload className="mx-auto h-12 w-12 text-muted-foreground" />
                    <div><p className="text-base font-medium">Drag & drop your deck here</p><p className="text-sm text-muted-foreground">or click to browse</p></div>
                    <p className="text-xs text-muted-foreground">PDF, PPT, PPTX (max 100MB)</p>
                    <input type="file" onChange={handleFileUpload} accept={acceptedFileTypes.join(",")} className="hidden" id="file-upload" />
                    <label htmlFor="file-upload"><Button variant="outline" asChild className="cursor-pointer text-tag-text border-tag-text/40 hover:text-tag-text hover:bg-tag-bg"><span>Browse Files</span></Button></label>
                  </div>
                )}
              </div>
              {fileError && <div className="flex items-center text-sm text-destructive dark:text-destructive"><AlertTriangle className="mr-2 h-4 w-4" />{fileError}</div>}
            </div>

            <div className="relative">
              <Separator />
              <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 bg-card px-3 text-sm text-muted-foreground">or</span>
            </div>

            {/* URL */}
            <div className="space-y-4">
              <Label className="text-base font-medium">Paste URL</Label>
              <div className="flex gap-2">
                <div className="flex-1">
                  <Input
                    placeholder="https://docs.google.com/presentation/d/..."
                    value={urlInput}
                    onChange={(e) => {
                      const v = e.target.value;
                      setUrlInput(v);
                      setUrlError("");
                      if (uploadedFile) setUploadedFile(null);     // clear file if URL is being used
                    }}
                    disabled={inputsDisabled}


                    className={urlError ? "border-destructive/40" : ""}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        startParsing();
                      }
                    }}
                  />
                  {urlError && (
                    <p className="text-sm text-destructive mt-1 flex items-center">
                      <AlertTriangle className="mr-1 h-4 w-4" />{urlError}
                    </p>
                  )}
                </div>
              </div>
            </div>


            <div className="flex justify-end pt-4">
              <Button onClick={startParsing} disabled={!canProceedStep1 || inputsDisabled} size="lg" aria-busy={isValidating || isParsing}>
                {(isValidating || isParsing) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    {isValidating ? "Verifying link…" : "Parsing with AI…"}
                  </>
                ) : (
                  <>
                    Next: Parse Content
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {isParsing && (
        <div ref={parsingRef}>
          <Card>
            <CardContent className="p-8">
              <div className="text-center space-y-4">
                <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
                  <Sparkles className="h-8 w-8 text-primary animate-pulse" />
                </div>

                <h3 className="text-lg font-semibold">{visibleTitle}</h3>
                <p className="text-muted-foreground">{visibleBlurb}</p>

                <div className="max-w-sm mx-auto">
                  <Progress value={visibleProgress} className="h-3" />
                  <div className="text-xs text-muted-foreground mt-2">
                    {visibleProgress}% complete
                    {/* While parsing (after upload), show stage text if available */}
                    {!isUploading && !!currentDeckRow?.__stageLabel && !preQueue && (
                      <span> • {currentDeckRow.__stageLabel}</span>
                    )}
                    {/* While uploading, show a tiny hint that parsing starts next */}
                    {isUploading && <span> • Preparing to parse…</span>}
                  </div>
                  <p className="text-xs text-muted-foreground mt-3">
                    If you refresh, find your deck under <Link to="/unverified-decks" className="underline">Deals → Deals Pending Verification</Link>.
                  </p>
                </div>

                {/* Optional: show both bars at once (upload + parse). Uncomment if you prefer. */}
                {/* {!isUploading && parseSource==="file" && (
            <div className="max-w-sm mx-auto mt-3 text-left">
              <div className="text-xs mb-1">Upload</div>
              <Progress value={uploadProgress} className="h-2" />
            </div>
          )} */}
              </div>
            </CardContent>
          </Card>
        </div>
      )}


      {/* Step 2: Review */}
      {step === 2 && !isParsing && (
        !isThirdParty ? (
          state && (
            <>
              {/* Currency selector */}
              <Card className="mb-4">
                <CardHeader>
                  <CardTitle className="flex items-center">Reporting Currency</CardTitle>
                  <CardDescription>All monetary values in this deck will be recorded in this currency.</CardDescription>
                </CardHeader>
                <CardContent>
                  <select
                    id="deck-currency"
                    aria-label="Reporting currency"
                    className="block w-40 rounded-md border bg-background px-3 py-2 text-sm"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as SupportedCurrency)}
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </CardContent>
              </Card>

              <Card>
              <CardHeader>
                <CardTitle className="flex items-center">Review Parsed Information</CardTitle>
                <CardDescription>Review and edit the information extracted from your pitch deck. Fields needing attention are highlighted.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-8">

                {/* Deal completion */}
                <div className="flex items-center justify-between p-4 border rounded-lg">
                  <div>
                    <h3 className="font-medium">Deal Completion</h3>
                    <p className="text-sm text-muted-foreground">Fill missing fields.</p>
                  </div>
                  <Badge className="text-lg px-4 py-2">{requiredProgress.filled} / {requiredProgress.total} required</Badge>
                </div>

                {/* Classification */}
                <div className="space-y-2">
                  {sectorsLoading && (
                    <div className="text-sm text-muted-foreground">Loading sectors…</div>
                  )}
                  {sectorsError && (
                    <div className="text-sm text-destructive flex items-center">
                      <AlertTriangle className="h-4 w-4 mr-1" /> {sectorsError}
                    </div>
                  )}
                </div>
                <ClassificationEditor
                  data={state.classification}
                  sectors={sectors}
                  pitchDeckId={deckId}
                  onChange={(next) => dispatch({ type: "SET_CLASSIFICATION", payload: next })}
                />

                {/* Company Info */}
                <section className="space-y-4">
                  <h3 className="text-lg font-semibold">Company Info</h3>
                  {(() => {
                    const ci = state.startup_info.company_info;
                    const set = (key: keyof CompanyInfo, updater: (f: Field) => void) => {
                      const next = deepClone(ci);
                      // @ts-ignore
                      updater(next[key]);
                      dispatch({ type: "SET_COMPANY_INFO", payload: next });
                    };
                    return (
                      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <TextField
                          label="Startup Name"
                          field={ci.startup_name}
                          onChange={(v) => set("startup_name", x => { x.value = v; x.reason = "user_editing"; })}
                          onBlur={() => set("startup_name", verify)}
                          required
                        />
                        <TextField
                          label="Website"
                          field={ci.website}
                          onChange={(v) => set("website", x => { x.value = v; x.reason = "user_editing"; })}
                          onBlur={() => set("website", verify)}
                        />

                        <CountrySelectField
                          label="Country"
                          field={ci.country}
                          onChange={(code) => {
                            const next = deepClone(ci);
                            next.country.value = (code || "").toUpperCase();
                            next.country.reason = "user_editing";
                            dispatch({ type: "SET_COMPANY_INFO", payload: next });
                          }}
                          onBlur={(finalCode) => {
                            const next = deepClone(state!.startup_info.company_info);
                            const code = (finalCode || "").toUpperCase();
                            const mapped = regionFromCountry(code);

                            next.country.value = code;
                            verify(next.country);

                            if (mapped) {
                              next.region.value = mapped;
                              next.region.reason = "mapped from ISO country via REGION_MAP";
                              next.region.confidence = 0.95;
                            } else {
                              next.region.value = "";
                              next.region.reason = "";
                              next.region.confidence = 0;
                            }
                            dispatch({ type: "SET_COMPANY_INFO", payload: next });
                          }}
                        />

                        <SelectField
                          label="Region"
                          field={ci.region}
                          options={[...REGION_OPTIONS]}
                          onChange={(v) => set("region", x => { x.value = v; x.reason = "user_editing"; })}
                          onBlur={() => set("region", verify)}
                        />
                        <TextareaField
                          label="One-liner"
                          field={ci.one_liner}
                          onChange={(v) => set("one_liner", x => { x.value = v; x.reason = "user_editing"; })}
                          onBlur={() => set("one_liner", verify)}
                          required
                        />
                        <SelectField
                          label={stageLabelText}
                          field={ci.startup_stage}
                          options={Object.values(ROUND_LABEL)}   // ["Pre Seed","Seed","Series A",...]
                          onChange={(v) => {
                            // live update
                            set("startup_stage", x => { x.value = v; x.reason = "user_editing"; });
                            // prune duplicate round in history
                            const prunedFH = removeCurrentStageFromHistory(state!.startup_info.funding_history, v);
                            dispatch({ type: "SET_FH", payload: prunedFH });
                          }}
                          onBlur={() => set("startup_stage", verify)}
                          required
                        />
                        <SelectField
                          label="Team size (employees)"
                          field={ci.number_employees}
                          options={[...EMPLOYEE_RANGE_OPTIONS]}
                          onChange={(v) => set("number_employees", x => { x.value = v; x.reason = "user_editing"; })}
                          onBlur={() => set("number_employees", verify)}
                          required
                        />

                        <SelectField
                          label="Annual revenue (USD)"
                          field={ci.annual_revenue_usd}
                          options={[...ARR_RANGE_OPTIONS]}
                          onChange={(v) => set("annual_revenue_usd", x => { x.value = v; x.reason = "user_editing"; })}
                          onBlur={() => set("annual_revenue_usd", verify)}
                          required
                        />
                        <SelectField
                          label="Pre-product?"
                          field={{
                            ...ci.is_pre_product,
                            // Show what's REALLY stored:
                            // ""    -> "" (so placeholder "Unknown" shows)
                            // true  -> "Yes"
                            // false -> "No"
                            value:
                              ci.is_pre_product.value === ""
                                ? ""
                                : (ci.is_pre_product.value ? "Yes" : "No"),
                          }}
                          // Keep an explicit Unknown slot so users can see it's missing
                          options={["Yes", "No"]}
                          placeholder="Unknown"
                          onChange={(v) =>
                            set("is_pre_product", (x) => {
                              // Persist tri-state correctly
                              if (v === "") {
                                x.value = "";                 // Unknown
                              } else {
                                x.value = v === "Yes";        // boolean
                              }
                              x.reason = "user_editing";
                            })
                          }
                          onBlur={() => set("is_pre_product", verify)}
                          required
                        />

                      </div>
                    );
                  })()}
                </section>

                {/* Founders */}
                <TeamEditor
                  team={state.startup_info.team}
                  onChange={(next) => dispatch({ type: "SET_TEAM", payload: next })}
                />

                <MetricsTableEditor table={state?.startup_info.metrics} currency={currency} onChange={(next) => {
                  dispatch({ type: "SET_METRICS", payload: next });
                }} />

                {/* Funding History */}
                <FundingHistoryEditor
                  data={state.startup_info.funding_history}
                  terms={state.startup_info.terms_of_current_round}
                  currency={currency}
                  stageLabelFromCompany={String(state.startup_info.company_info.startup_stage?.value || "")}
                  onChangeFundingHistory={(next) => dispatch({ type: "SET_FH", payload: next })}
                  onChangeTerms={(next) => dispatch({ type: "SET_TOR", payload: next })}
                  onChangeStageLabel={(label) => {
                    // 1) update company stage
                    const ci = state.startup_info.company_info;
                    const nextCI = deepClone(ci);
                    nextCI.startup_stage.value = label;
                    if (nextCI.startup_stage.reason !== "verified") nextCI.startup_stage.reason = "user_editing";
                    dispatch({ type: "SET_COMPANY_INFO", payload: nextCI });

                    // 2) remove the same stage from funding_history
                    const prunedFH = removeCurrentStageFromHistory(state.startup_info.funding_history, label);
                    dispatch({ type: "SET_FH", payload: prunedFH });
                  }}
                />


                {/* Data room placeholder */}
                <div className="border rounded-lg p-4 bg-muted/30">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center">
                      <FolderOpen className="mr-3 h-5 w-5 text-muted-foreground" />
                      <div>
                        <p className="font-medium">Google Drive Data Room</p>
                        <p className="text-sm text-muted-foreground">A secure folder will be created automatically</p>
                      </div>
                    </div>
                    <Badge variant="secondary">Auto-generated</Badge>
                  </div>
                </div>

                <div className="flex justify-between pt-4">
                  <Button variant="outline" onClick={() => setStep(1)}>
                    <ArrowLeft className="mr-2 h-4 w-4" />Back to Upload
                  </Button>

                  {!isThirdParty ? (
                    <Button onClick={submitVerification} disabled={!state || isVerifying} aria-busy={isVerifying} size="lg">
                      {isVerifying ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Saving…
                        </>
                      ) : (
                        <>
                          Save & Verify
                          <ArrowRight className="ml-2 h-4 w-4" />
                        </>
                      )}
                    </Button>
                  ) : (
                    <Button size="lg" onClick={() => setInviteOpen(true)}>
                      Invite Founder
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  )}
                </div>

              </CardContent>
            </Card>
            </>
          )
        ) : (
          <Card>
            <CardHeader>
              <CardTitle>Invite founder to verify</CardTitle>
              <CardDescription>
                We’ve extracted details from this deck. For privacy, deck contents aren’t shown to investors.
                Invite a founder to review and confirm the information.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <div className="text-sm text-muted-foreground">
                {parsedFounders.length
                  ? `Found ${parsedFounders.length} founder${parsedFounders.length > 1 ? "s" : ""} in the deck.`
                  : "No founders were detected; you can still invite by email."}
              </div>
              <Button size="lg" onClick={() => setInviteOpen(true)} disabled={inviteSubmitting}>
                Invite Founder
                <ArrowRight className="ml-2 h-4 w-4" />
              </Button>
            </CardContent>
          </Card>
        )
      )}

      {/* Step 3: AI Scoring */}
      {step === 3 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              AI Scoring in Progress
            </CardTitle>
            <CardDescription>
              The system is evaluating key categories to produce an objective score.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-8 space-y-6">
            <div className="max-w-lg mx-auto text-center space-y-4">
              <div className="mx-auto w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center">
                <Sparkles className="h-8 w-8 text-primary animate-pulse" />
              </div>

              <div>
                <h3 className="text-lg font-semibold">Crunching the numbers…</h3>
                <p className="text-muted-foreground">
                  AI is reviewing evidence across multiple dimensions.
                </p>
              </div>

              <div className="max-w-sm mx-auto">
                <Progress value={scoreProgress} className="h-3" />
                <p className="text-xs text-muted-foreground mt-2">{scoreProgress}% complete</p>
              </div>

              {/* Rolling “what’s happening now” */}
              <div className="mt-4 border rounded-lg p-4 bg-muted/40 text-left">
                <p className="text-sm text-muted-foreground">Current focus</p>
                <p className="font-medium">
                  {SCORING_MESSAGES[scoreMessageIndex]?.title}
                </p>
                <p className="text-sm text-muted-foreground">
                  {SCORING_MESSAGES[scoreMessageIndex]?.blurb}
                </p>
              </div>

              {!isScoring && scoreStatus === DEAL_SCORE_STATUS.FAILED && (
                <div className="mt-4 flex items-center justify-center gap-3">
                  <Button onClick={handleRetryScoring}>
                    <RotateCcw className="mr-2 h-4 w-4" />
                    Retry scoring
                  </Button>
                  <p className="text-xs text-muted-foreground">
                    If it fails again, wait a minute or two and retry.
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )
      }


      {/* Step 4: Confirmation */}
      {step === 4 && state && (
        <Card>
          <CardContent className="p-8">
            <div className="text-center space-y-6">
              <div className="mx-auto w-16 h-16 bg-success-bg rounded-full flex items-center justify-center">
                <CheckCircle className="h-8 w-8 text-success" />
              </div>

              <div>
                <h2 className="text-2xl font-bold text-foreground mb-2">Deal Verified!</h2>
                <p className="text-muted-foreground">
                  Your deal for “{state.startup_info.company_info.startup_name.value || "Startup"}” is saved.
                </p>
              </div>

              {/* Summary */}
              <div className="bg-muted/50 rounded-lg p-4 max-w-md mx-auto">
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Company:</span>
                    <span className="font-medium">
                      {String(state.startup_info.company_info.startup_name.value || "-")}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Stage:</span>
                    <span className="font-medium">
                      {String(state.startup_info.company_info.startup_stage.value || "-")}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Sector:</span>
                    <span className="font-medium">
                      {String(state.classification?.sector?.value || "-")}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Region:</span>
                    <span className="font-medium">
                      {getSectorLabel(String(state.startup_info.company_info.region.value || ""))}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Deal Completion:</span>
                    <span className="font-medium">
                      {requiredProgress.filled}/{requiredProgress.total}
                    </span>
                  </div>
                </div>
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                {/* Open Data Room → Deal detail page, dataroom tab */}
                <Link to={dealId ? `/deals/${dealId}?tab=dataroom` : "/deals"}>
                  <Button variant="outline" className="flex items-center">
                    <FolderOpen className="mr-2 h-4 w-4" />
                    Open Data Room
                    <ExternalLink className="ml-2 h-3 w-3" />
                  </Button>
                </Link>

                {/* View Deal Details → Deal detail page */}
                <Link to={dealId ? `/deals/${dealId}` : "/deals"}>
                  <Button>
                    View Deal Details
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </Link>
              </div>

              <div className="pt-4 border-t">
                <Link to="/deals">
                  <Button variant="ghost" className="text-tag-text hover:text-tag-text hover:bg-tag-bg">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back to Deals
                  </Button>
                </Link>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {isThirdParty && (
        <ThirdPartyInviteDialog
          open={inviteOpen}
          founders={parsedFounders}
          submitting={inviteSubmitting}
          onClose={() => setInviteOpen(false)}
          onInvite={handleSendInvestorInvite} // must throw on error (as above)
        />

      )}

      {/* Founder share decision (only when came via Unverified and was investor-invited) */}
      {!isThirdParty && wasInvitedByInvestor && (
        <FounderShareDialog
          open={shareOpen}
          loading={shareBusy}
          investorName={invitingInvestorName}
          defaultAlsoRecommend={false}
          onCancel={handleShareCancel}
          onConfirm={handleShareConfirm}
        />
      )}

    </div >
  );
};

export default NewDeal;
