import { useEffect, useRef, useState } from "react"
import { UserRole } from "@/types/user"
import { useToast } from "@/hooks/use-toast"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/contexts/AuthContext"
import { authService } from "@/services/authService"
import { dealService } from "@/services/dealService";
import { deriveRoleTags } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card"
import type { User, SignupOnboardingDto } from "@/types/user";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ArrowRight, ArrowLeft, User as UserIcon, Building2, Target, Loader2 } from "lucide-react";
import { claimFounderInvite } from "@/services/pitchDeckService";
import { REGION_MAP, REGION_OPTIONS } from "@/lib/country_codes";
import type { SectorOption } from "@/services/dealService"
import { getUnverifiedForFounder } from "@/services/pitchDeckService";
import { buildSectorMapFromIds } from "@/lib/sectorMaps";
import { BRAND } from "@/config/brand";

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined

export const resolvePostAuthRoute = async (me: User, roleTags: { isFounder: boolean }): Promise<string> => {
  try {
    if (roleTags.isFounder) {
      const pending = await getUnverifiedForFounder(); // 200 only for founders
      if (Array.isArray(pending) && pending.length > 0) {
        return "/unverified-decks";
      }
      else { return "/deals/new"; }

    }
  } catch {
    // ignore errors and fall back
  }
  return "/deals";
};

type Role = "" | "founder" | "connector" | "investor"; //These are the roles shown to the user on signup

interface SignupData {
  role: Role;
  isAlsoInvestor: boolean;
  isFundraisingForNextRound?: boolean;
  firstName: string;
  lastName: string;
  email: string;
  linkedInURL: string;
  orgName: string;
  orgWebsite: string;
  orgLinkedIn: string;
  investorType: string;
  investorRegions?: ((typeof REGION_OPTIONS)[number])[];
  investorSectorIds?: string[]; // store SectorOption.id values
  investorStages?: Stage[];
}

const INITIAL_DATA: SignupData = {
  role: "",
  isAlsoInvestor: false,
  isFundraisingForNextRound: false,
  firstName: "",
  lastName: "",
  email: "",
  linkedInURL: "",
  orgName: "",
  orgWebsite: "",
  orgLinkedIn: "",
  investorType: "",
  investorRegions: [],
  investorSectorIds: [],
  investorStages: [],
}

const INVESTOR_TYPES = ["Angel", "Syndicate", "HNWI or FO", "VC Fund"] as const;
// ---- Deal stages
export type Stage =
  | "idea_mvp"
  | "pre_seed"
  | "seed"
  | "series_a"
  | "series_b"
  | "series_c"
  | "series_d"
  | "series_e";

export const STAGE_OPTIONS: Stage[] = [
  "idea_mvp", "pre_seed", "seed", "series_a", "series_b", "series_c", "series_d", "series_e",
];

export const STAGE_LABELS: Record<Stage, string> = {
  idea_mvp: "Idea/MVP",
  pre_seed: "Pre-seed",
  seed: "Seed",
  series_a: "Series A",
  series_b: "Series B",
  series_c: "Series C",
  series_d: "Series D",
  series_e: "Series E",
};

export const INVESTOR_DEFAULT_STAGES: Record<InvestorDenorm, Stage[]> = {
  angel: ["idea_mvp", "pre_seed", "seed"],
  syndicate: ["pre_seed", "seed", "series_a"],
  hnwi_or_family_office: ["seed", "series_a", "series_b"],
  vc_fund: ["pre_seed", "seed", "series_a", "series_b"],
};

// The denormalized investor types we already use
type InvestorDenorm = "angel" | "syndicate" | "hnwi_or_family_office" | "vc_fund";

// --- Validation & formatting helpers ---

type LinkedInKind = "profile" | "company";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i;

// very light slug: trims, removes leading @, squashes spaces/underscores to dashes
const toSlug = (s: string) =>
  s.trim()
    .replace(/^@+/, "")
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-zA-Z0-9\-\.]/g, "")
    .replace(/-+/g, "-");

const normalizeHttps = (u: URL) => {
  u.protocol = "https:"; // force https
  // remove hash & query for cleanliness
  u.hash = "";
  u.search = "";
  return u;
};

const isLinkedInHost = (host: string) =>
  /(^|\.)linkedin\.com$/i.test(host.replace(/^www\./i, ""));
/** Build a canonical LinkedIn URL from a handle or URL (handle-first). */
const buildLinkedInUrl = (input: string, kind: LinkedInKind): string | null => {
  const raw = input.trim();
  if (!raw) return null;

  // --- 1) HANDLE-LIKE? build immediately (no URL parsing yet) ---
  const looksHandleLike = (() => {
    // starts with @   OR   contains no ":" or "/" and doesn't contain "linkedin"
    if (/^@/.test(raw)) return true;
    if (!/[/:]/.test(raw) && !/\s*linkedin/i.test(raw)) return true;
    return false;
  })();

  if (looksHandleLike) {
    const handle = toSlug(raw);
    if (!handle) return null;
    const base = kind === "profile" ? "in" : "company";
    return `https://www.linkedin.com/${base}/${handle}/`;
  }

  // --- 2) URL-ish input → normalize/validate/convert ---
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    if (!isLinkedInHost(url.hostname)) return null;

    const segments = url.pathname.replace(/\/+/g, "/").split("/").filter(Boolean);
    const first = (segments[0] || "").toLowerCase();

    if (kind === "profile" && (first === "in" || first === "pub")) {
      const vanity = segments.slice(1).join("/");
      if (!vanity) return null;
      const u = new URL(`https://www.linkedin.com/in/${vanity.replace(/\/+$/, "")}/`);
      return normalizeHttps(u).toString();
    }

    if (kind === "company" && first === "company") {
      const vanity = segments.slice(1).join("/");
      if (!vanity) return null;
      const u = new URL(`https://www.linkedin.com/company/${vanity.replace(/\/+$/, "")}/`);
      return normalizeHttps(u).toString();
    }

    // if it's linkedin.com/<something>, coerce by kind when a single tail exists
    if (segments.length === 1 && segments[0]) {
      const base = kind === "profile" ? "in" : "company";
      const u = new URL(`https://www.linkedin.com/${base}/${toSlug(segments[0])}/`);
      return normalizeHttps(u).toString();
    }

    return null;
  } catch {
    // last-resort: treat as handle
    const handle = toSlug(raw);
    if (!handle) return null;
    const base = kind === "profile" ? "in" : "company";
    return `https://www.linkedin.com/${base}/${handle}/`;
  }
};


/** Validate canonical LinkedIn URL for the specific kind */
const isValidLinkedInUrl = (url: string, kind: LinkedInKind) => {
  const re =
    kind === "profile"
      ? /^https:\/\/(www\.)?linkedin\.com\/in\/[A-Za-z0-9\-_.%]+\/?$/i
      : /^https:\/\/(www\.)?linkedin\.com\/company\/[A-Za-z0-9\-_.%]+\/?$/i;
  return re.test(url);
};

/** Build a canonical https URL for general websites. Accepts bare domains. */
const buildWebsiteUrl = (input: string): string | null => {
  const raw = input.trim();
  if (!raw) return null;
  try {
    // add scheme if missing
    const parsed = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    // basic sanity: must have a hostname with a dot (avoid "localhost" etc for signup)
    if (!parsed.hostname || !parsed.hostname.includes(".")) return null;
    return normalizeHttps(parsed).toString();
  } catch {
    return null;
  }
};

const isValidWebsiteUrl = (url: string) => {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.includes(".");
  } catch {
    return false;
  }
};


// add this map + helper
const INVESTOR_TYPE_MAP: Record<(typeof INVESTOR_TYPES)[number], "angel" | "syndicate" | "hnwi_or_family_office" | "vc_fund"> = {
  "Angel": "angel",
  "Syndicate": "syndicate",
  "HNWI or FO": "hnwi_or_family_office",
  "VC Fund": "vc_fund",
};
const toDenormInvestorType = (label: SignupData["investorType"]) =>
  (label ? INVESTOR_TYPE_MAP[label as keyof typeof INVESTOR_TYPE_MAP] : "");

const mapSignupToUserPatch = (d: SignupData, allSectors?: SectorOption[]): SignupOnboardingDto => {
  const roles: UserRole[] = [];
  const isConnector = d.role === "connector";
  const isInvestorFlow = d.role === "investor" || (isConnector && d.isAlsoInvestor);
  const isFounderOnly = d.role === "founder" && !isInvestorFlow;
  const isConnectorOnly = isConnector && !isInvestorFlow;

  if (d.role === "founder") roles.push(UserRole.STARTUP);
  if (isConnector) roles.push(UserRole.CONNECTOR);
  if (isInvestorFlow) roles.push(UserRole.INVESTOR);

  const role_types: Partial<Record<UserRole, string[]>> = {};
  if (d.role === "founder") role_types[UserRole.STARTUP] = ["founder"];
  if (isInvestorFlow) {
    const denorm = toDenormInvestorType(d.investorType);
    role_types[UserRole.INVESTOR] = [denorm || ""];
  }

  // Build profile_metadata
  let profile_metadata: Record<string, any> | undefined;

  if (isInvestorFlow) {
    const investor_type = toDenormInvestorType(d.investorType);
    const regions = (d.investorRegions || []).filter(Boolean);
    const countrySet = new Set<string>();
    regions.forEach(r => (REGION_MAP[r] || new Set()).forEach(c => countrySet.add(c)));
    const countries = Array.from(countrySet).sort();
    const sectorIds = d.investorSectorIds || [];
    const sectors = buildSectorMapFromIds(sectorIds, allSectors || []);

    const stages = (d.investorStages && d.investorStages.length > 0)
      ? d.investorStages
      : (investor_type ? INVESTOR_DEFAULT_STAGES[investor_type] : []);

    profile_metadata = {
      investor: {
        investor_type,               // "angel" | "syndicate" | "hnwi_or_family_office" | "vc_fund"
        regions,
        countries,                   // all ISO codes from the selected region
        sectors,                    // canonical { ids, names }
        stages,
      },
    };
  } else if (isFounderOnly) {
    profile_metadata = {
      founder: {
        is_fundraising_next_round: !!d.isFundraisingForNextRound,
      },
    };
  } else if (isConnectorOnly) {
    profile_metadata = undefined;
  }

  return {
    roles,
    role_types,
    is_fundraising_next_round: !!d.isFundraisingForNextRound,
    first_name: d.firstName || "",
    last_name: d.lastName || "",
    user_linkedin: d.linkedInURL || "",
    organization_name: d.orgName || "",
    organization_website: d.orgWebsite || "",
    organization_linkedin: d.orgLinkedIn || "",
    profile_metadata,
  };
};

const Signup = () => {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [data, setData] = useState<SignupData>(INITIAL_DATA)

  // email password only used in step 1 (email path)
  const [password, setPassword] = useState("")
  const [confirmPassword, setConfirmPassword] = useState("")

  const [busy, setBusy] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [gisReady, setGisReady] = useState(false)
  const googleBtnHost = useRef<HTMLDivElement | null>(null)

  const [submitting, setSubmitting] = useState(false)
  const [showStep4Warnings, setShowStep4Warnings] = useState(false);

  const [search] = useSearchParams();
  const inviteTokenFromUrl = search.get("invite") || null;
  const inviteDeckFromUrl = search.get("deck") || null;

  const [sectorOptions, setSectorOptions] = useState<SectorOption[]>([]);
  const [sectorsLoading, setSectorsLoading] = useState(false);

  const { toast } = useToast()
  const navigate = useNavigate()

  const { user, adoptTokenSession, refreshMe } = useAuth()

  const isInvestorFlow = data.role === "investor" || (data.role === "connector" && data.isAlsoInvestor)
  const maxStep: number = isInvestorFlow ? 5 : 3

  // load once when investor flow becomes active
  useEffect(() => {
    if (!isInvestorFlow) return;
    let cancelled = false;
    (async () => {
      try {
        setSectorsLoading(true);
        const opts = await dealService.getSectorOptions({ useCache: true });
        if (!cancelled) setSectorOptions(opts || []);
      } catch (e) {
        console.error("[sectors] fetch failed", e);
      } finally {
        if (!cancelled) setSectorsLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isInvestorFlow]);

  // Auto-populate stages whenever investorType changes
  useEffect(() => {
    if (!isInvestorFlow || !data.investorType) return;
    const denorm = toDenormInvestorType(data.investorType);
    if (!denorm) return;
    const defaults = INVESTOR_DEFAULT_STAGES[denorm] || [];
    setData(prev => ({ ...prev, investorStages: [...defaults] }));
  }, [data.investorType, isInvestorFlow]);


  // toggle helpers
  const toggleStage = (s: Stage) =>
    setData(prev => {
      const curr = new Set(prev.investorStages || []);
      curr.has(s) ? curr.delete(s) : curr.add(s);
      return { ...prev, investorStages: Array.from(curr) as Stage[] };
    });

  const toggleRegion = (r: (typeof REGION_OPTIONS)[number]) =>
    setData(prev => {
      const curr = new Set(prev.investorRegions || []);
      curr.has(r) ? curr.delete(r) : curr.add(r);
      return { ...prev, investorRegions: Array.from(curr) };
    });

  const toggleSector = (id: string) =>
    setData(prev => {
      const curr = new Set(prev.investorSectorIds || []);
      curr.has(id) ? curr.delete(id) : curr.add(id);
      return { ...prev, investorSectorIds: Array.from(curr) };
    });


  // best-effort extractor for Axios/Nest/Fetch/Class-Validator shapes
  const getErrorMessage = (e: any): string => {
    if (!e) return "Something went wrong";

    // 🧠  if someone threw Error(JSON.stringify(...)), handle it
    if (typeof e?.message === "string" && e.message.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(e.message);
        if (parsed?.message) return parsed.message;
      } catch {
        /* ignore */
      }
    }

    const data = e?.response?.data ?? e?.data ?? e;

    if (Array.isArray(data?.message)) return data.message.join("\n");
    if (typeof data?.message === "string") return data.message;

    if (typeof data === "string") {
      try {
        const parsed = JSON.parse(data);
        return parsed?.message || parsed?.error || data;
      } catch {
        return data;
      }
    }

    if (typeof e?.message === "string") return e.message;

    return "Something went wrong";
  };



  const updateData = (field: keyof SignupData, value: any) =>
    setData(prev => ({ ...prev, [field]: value }))

  const [previews, setPreviews] = useState<{
    linkedInURL?: string;
    orgLinkedIn?: string;
  }>({});

  const [errors, setErrors] = useState<{
    email?: string;
    linkedInURL?: string;
    orgLinkedIn?: string;
    orgWebsite?: string;   // ⬅️ add this
    password?: string;
    confirmPassword?: string;
  }>({});

  const [open, setOpen] = useState<{ sectors: boolean; geo: boolean; stages: boolean }>({
    sectors: true,
    geo: false,
    stages: false,
  });

  // search for countries
  const [geoQuery, setGeoQuery] = useState("");

  // toggle util
  const toggleIn = (arr: string[], v: string) =>
    arr.includes(v) ? arr.filter(x => x !== v) : [...arr, v];

  // cheap keyboard support for chips
  const onKeyToggle = (e: React.KeyboardEvent, onToggle: () => void) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onToggle();
    }
  };



  useEffect(() => {
    if (user?.onboarding_completed === false && step === 1) {
      setStep(2);
    }
  }, [user?.onboarding_completed]);

  // Sync session user into data for onboarding continuity
  useEffect(() => {
    if (!user) return;
    const tags = deriveRoleTags(user);
    setData(prev => ({
      ...prev,
      firstName: prev.firstName || user.first_name || "",
      lastName: prev.lastName || user.last_name || "",
      email: prev.email || user.email || "",
      role: prev.role || (tags.isFounder ? "founder" : tags.isInvestor ? "investor" : tags.isConnector ? "connector" : ""),
    }));
  }, [user]);

  useEffect(() => {
    const s = Number(search.get('step'));
    const isInvestorFlow = data.role === "investor" || (data.role === "connector" && data.isAlsoInvestor);
    const maxStep = isInvestorFlow ? 5 : 3; // keep your existing calc in sync

    if (Number.isFinite(s) && s >= 2 && s <= maxStep) {
      setStep(s as any);
    }
  }, [search]);


  // stash once so we still have it after auth step changes
  useEffect(() => {
    if (inviteTokenFromUrl) localStorage.setItem("dx.inviteToken", inviteTokenFromUrl);
    if (inviteDeckFromUrl) localStorage.setItem("dx.inviteDeck", inviteDeckFromUrl);
  }, [inviteTokenFromUrl, inviteDeckFromUrl]);


  // ---------- Google Identity Services ----------
  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return
    const existing = document.getElementById("google-identity")
    const onLoad = () => {
      try {
        const google = (window as any).google
        if (!google?.accounts?.id) return
        google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: onGoogleCredential,
        })
        if (googleBtnHost.current) {
          google.accounts.id.renderButton(googleBtnHost.current, {
            type: "standard", theme: "outline", size: "large", width: "320", text: "continue_with",
          })
        }
        setGisReady(true)
      } catch (e) {
        console.error("[GIS init] error", e)
      }
    }
    if (existing) onLoad()
    else {
      const s = document.createElement("script")
      s.src = "https://accounts.google.com/gsi/client"
      s.async = true
      s.defer = true
      s.id = "google-identity"
      s.onload = onLoad
      document.head.appendChild(s)
    }
  }, [])

  const parseJwt = (t: string) => JSON.parse(atob(t.split('.')[1]));

  const onGoogleCredential = async (resp: { credential?: string }) => {
    if (!resp?.credential) {
      setGoogleLoading(false)
      toast({ title: "Google sign-in failed", description: "No credential received.", variant: "destructive" })
      return
    }
    try {
      setGoogleLoading(true)

      // create the account/session on backend
      const { token, user: thin } = await authService.googleLogin({ credential: resp.credential })
      if (!token) throw new Error("No token from Google login")
      await adoptTokenSession(token)
      // prefill name/email from id token if we don't have them
      const p = parseJwt(resp.credential);
      setData(prev => ({
        ...prev,
        firstName: prev.firstName || p.given_name || '',
        lastName: prev.lastName || p.family_name || '',
        email: prev.email || p.email || '',
      }))

      // stay in wizard → go to step 2 (role)
      setStep(2)
      toast({ title: "Connected with Google", description: "Continue your setup" })
    } catch (err: any) {
      const message = getErrorMessage(err);
      toast({ title: "Signup failed", description: message, variant: "destructive" });
    } finally {
      setGoogleLoading(false)
    }
  }

  const handleGoogleClick = () => {
    if (!GOOGLE_CLIENT_ID) {
      toast({ title: "Missing Google Client ID", description: "Set VITE_GOOGLE_CLIENT_ID", variant: "destructive" })
      return
    }
    if (!(window as any).google?.accounts?.id || !gisReady) {
      toast({ title: "Google not ready", description: "Please try again.", variant: "destructive" })
      return
    }
    setGoogleLoading(true)
      ; (window as any).google.accounts.id.prompt((n: any) => {
        if (n?.isNotDisplayed && n.isNotDisplayed()) setGoogleLoading(false)
        if (n?.isSkippedMoment && n.isSkippedMoment()) setGoogleLoading(false)
      })
  }

  // ---------- Email create account (Step 1) -----
  const passwordsValid = () =>
    password.length >= 8 && password === confirmPassword

  const createAccountWithEmail = async () => {
    if (!data.firstName || !data.lastName || !data.email) {
      console.log(data);
      toast({ title: "Missing fields", description: "First name, last name and email are required.", variant: "destructive" })
      return
    }
    if (!EMAIL_RE.test(data.email)) {
      toast({ title: "Invalid email", description: "That doesn’t look like a valid email address.", variant: "destructive" });
      return;
    }
    if (!password || !confirmPassword) {
      toast({ title: "Set a password", description: "Enter a password & confirm it, or use Google.", variant: "destructive" })
      return
    }
    if (!passwordsValid()) {
      toast({ title: "Invalid password", description: "Passwords must match and be at least 8 characters.", variant: "destructive" })
      return
    }

    try {
      setBusy(true)
      const { token } = await authService.signup({
        first_name: data.firstName,
        last_name: data.lastName,
        email: data.email,
        password,
      })
      if (!token) throw new Error("No token returned from server")
      await adoptTokenSession(token);
      setStep(2)
      toast({ title: "Account created", description: "Let’s finish your setup" })
    } catch (err: any) {
      const message = getErrorMessage(err);
      console.log(message);
      console.log(err);
      toast({ title: "Signup failed", description: message, variant: "destructive" });
    } finally {
      setBusy(false)
    }
  }
  // ----------------------------------------------

  const validateCurrentStep = (): boolean => {
    if (step === 2 && !data.role) {
      toast({ title: "Please select your role", variant: "destructive" });
      return false;
    }

    // Step 3: investor types OR founder profile/org
    if (step === 3) {
      if (isInvestorFlow) {
        if (!data.investorType) {
          toast({ title: "Please select at least one investor type", variant: "destructive" });
          return false;
        }
      } else {
        const profileOk = data.linkedInURL && isValidLinkedInUrl(buildLinkedInUrl(data.linkedInURL, "profile") || "", "profile");
        const orgOk = data.orgLinkedIn && isValidLinkedInUrl(buildLinkedInUrl(data.orgLinkedIn, "company") || "", "company");
        const websiteCanonical = buildWebsiteUrl(data.orgWebsite || "");
        const websiteOk = !!websiteCanonical && isValidWebsiteUrl(websiteCanonical);
        if (!profileOk || !data.orgName || !websiteOk || !orgOk) {
          toast({
            title: "Please complete your profile & organization fields",
            description: !profileOk
              ? "Add a valid LinkedIn profile (we can auto-format from a handle)."
              : !orgOk
                ? "Add a valid LinkedIn company URL (we can auto-format from a handle)."
                : !websiteOk
                  ? "Add a valid website (we’ll add https:// automatically)."
                  : undefined,
            variant: "destructive",
          });
          return false;
        }
        if (websiteCanonical && data.orgWebsite !== websiteCanonical) {
          updateData("orgWebsite", websiteCanonical);
        }
      }
    }

    if (step === 4 && isInvestorFlow) {
      const regionCount = (data.investorRegions || []).length;
      const sectorCount = (data.investorSectorIds || []).length;
      const stageCount = (data.investorStages || []).length;

      if (regionCount < 1 || sectorCount < 3 || stageCount < 1) {
        setShowStep4Warnings(true);
        toast({
          title: "Almost there",
          description: [
            regionCount < 1 ? "Pick at least one region." : null,
            sectorCount < 3 ? "Select 3+ sectors you care about." : null,
            stageCount < 1 ? "Select at least one stage." : null, // ⬅️ NEW
          ].filter(Boolean).join(" "),
          variant: "destructive",
        });
        return false;
      }
    }
    // when they pass step 4, hide warnings again
    if (step === 4 && isInvestorFlow) setShowStep4Warnings(false);


    // Step 4: profile (investor/connector flows only)
    if (step === 5 && isInvestorFlow) {
      const profileOk = data.linkedInURL && isValidLinkedInUrl(buildLinkedInUrl(data.linkedInURL, "profile") || "", "profile");
      if (!profileOk) {
        toast({
          title: "Please complete your profile",
          description: "Add a valid LinkedIn profile (we can auto-format from a handle).",
          variant: "destructive",
        });
        return false;
      }
      const websiteCanonical = data.orgWebsite ? buildWebsiteUrl(data.orgWebsite) : null;
      if (websiteCanonical && isValidWebsiteUrl(websiteCanonical) && websiteCanonical !== data.orgWebsite) {
        updateData("orgWebsite", websiteCanonical);
      }
      if (data.orgLinkedIn) {
        const orgMaybe = buildLinkedInUrl(data.orgLinkedIn, "company");
        if (orgMaybe && isValidLinkedInUrl(orgMaybe, "company") && orgMaybe !== data.orgLinkedIn) {
          updateData("orgLinkedIn", orgMaybe);
        }
      }
    }
    return true;
  };


  const handleNext = () => {
    if (step === 1) return;
    if (!validateCurrentStep()) return;
    const next = Math.min(step + 1, maxStep);
    setStep(next as any);
  };

  const next = search.get("next");

  const handleBack = () => setStep((s) => (Math.max(1, s - 1) as any))


  const completeRegistration = async () => {
    try {
      setBusy(true);

      // Save everything
      const patch = mapSignupToUserPatch({
        ...data,
        firstName: data.firstName || user?.first_name || "",
        lastName: data.lastName || user?.last_name || "",
      }, sectorOptions);

      await authService.saveOnboarding(patch);

      // Sync the latest user into context (roles/role_types just changed)
      await refreshMe();

      // Fetch a fresh copy for role derivation (or read from context if you prefer)
      const me = await authService.me();
      const tags = deriveRoleTags(me);

      if (next) {
        window.location.href = next;
        return;
      }

      // Investors (including connector+investor) go to onboarding
      if (tags.isInvestor) {
        toast({ title: "All set!", description: "Welcome to your deal explorer." });
        window.location.href = "/explore";
        return;
      }

      // Founders (or others) follow your existing redirect logic
      toast({ title: "All set!", description: `Welcome to ${BRAND.name}` });
      const target = await resolvePostAuthRoute(me, { isFounder: tags.isFounder });
      window.location.href = target;
    } catch (err: any) {
      const message = getErrorMessage(err);
      console.log(message);
      toast({ title: "Signup failed", description: message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };

  const renderProgressBar = () => {
    return (
      <div className="flex items-center justify-center mb-8">
        {Array.from({ length: maxStep }, (_, i) => i + 1).map((stepNum) => (
          <div key={stepNum} className="flex items-center">
            <div className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-medium ${stepNum <= step ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}>
              {stepNum}
            </div>
            {stepNum < maxStep && (
              <div className={`w-12 h-1 mx-2 ${stepNum < step ? "bg-primary" : "bg-muted"}`} />
            )}
          </div>
        ))}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Navigation */}
      <nav className="border-b border-border bg-card">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16 items-center">
            <Link to="/" className="brand-mark text-3xl leading-none text-foreground hover:text-accent transition-colors">{BRAND.name}</Link>
            <div className="flex items-center space-x-4">
              <span className="text-sm text-muted-foreground">Already have an account?</span>
              <Link to="/login">
                <Button variant="ghost">Log in</Button>
              </Link>
            </div>
          </div>
        </div>
      </nav>

      <div className="py-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-2xl mx-auto">
          <div className="text-center mb-8">
            <h1 className="text-4xl font-bold text-foreground mb-4">Join {BRAND.name}</h1>
            <p className="text-lg text-muted-foreground">Create your account and finish setup</p>
          </div>

          {renderProgressBar()}

          <Card className="shadow-lg">
            <CardContent className="p-6 md:p-8 flex flex-col">

              {/* STEP 1: Create Account (Email OR Google) */}
              {step === 1 && (
                <div className="space-y-6">
                  <div className="text-center mb-8">
                    <UserIcon className="h-12 w-12 text-primary mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-foreground mb-2">Create your account</h2>
                    <p className="text-muted-foreground">Use email (first/last name, password) or continue with Google.</p>
                  </div>

                  {/* Email form */}
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="firstName">First Name *</Label>
                      <Input id="firstName" value={data.firstName || user?.first_name || ""} onChange={(e) => updateData("firstName", e.target.value)} placeholder="John" />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="lastName">Last Name *</Label>
                      <Input id="lastName" value={data.lastName || user?.last_name || ""} onChange={(e) => updateData("lastName", e.target.value)} placeholder="Doe" />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Email *</Label>
                    <Input
                      id="email"
                      type="email"
                      value={data.email}
                      onChange={(e) => {
                        const v = e.target.value;
                        updateData("email", v);
                      }}
                      onBlur={() => {
                        if (data.email && !EMAIL_RE.test(data.email)) {
                          setErrors((p) => ({ ...p, email: "That doesn’t look like a valid email." }));
                        } else {
                          setErrors((p) => ({ ...p, email: undefined }));
                        }
                      }}
                      placeholder="john@company.com"
                    />
                    {errors.email && <p className="mt-1 text-sm text-destructive">{errors.email}</p>}
                  </div>

                  <Input
                    id="password"
                    type="password"
                    value={password}
                    onChange={(e) => {
                      const v = e.target.value;
                      setPassword(v);
                      setErrors((p) => ({
                        ...p,
                        password: v.length >= 8 ? undefined : "Use at least 8 characters.",
                      }));
                    }}
                    onBlur={() => {
                      setErrors((p) => ({
                        ...p,
                        password: password.length >= 8 ? undefined : "Use at least 8 characters.",
                      }));
                    }}
                    placeholder="Create a password"
                  />
                  {errors.password ? (
                    <p className="mt-1 text-sm text-destructive">{errors.password}</p>
                  ) : password && !/\d/.test(password) ? (
                    <p className="mt-1 text-sm text-muted-foreground">Tip: Adding a digit improves strength.</p>
                  ) : null}
                  <Input
                    id="confirmPassword"
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => {
                      const v = e.target.value;
                      setConfirmPassword(v);
                      setErrors((p) => ({
                        ...p,
                        confirmPassword: v === password ? undefined : "Passwords must match.",
                      }));
                    }}
                    onBlur={() => {
                      setErrors((p) => ({
                        ...p,
                        confirmPassword: confirmPassword === password ? undefined : "Passwords must match.",
                      }));
                    }}
                    placeholder="Confirm your password"
                  />
                  {errors.confirmPassword && (
                    <p className="mt-1 text-sm text-destructive">{errors.confirmPassword}</p>
                  )}

                  <Button onClick={createAccountWithEmail} className="w-full" disabled={busy || googleLoading}>
                    {busy ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Creating account…</>) : "Create account with email"}
                  </Button>

                  <div className="text-center text-sm text-muted-foreground">or</div>

                  {/* Google option */}
                  <div className="space-y-3">
                    <Button type="button" variant="outline" className="w-full" onClick={handleGoogleClick} disabled={googleLoading || busy}>
                      {googleLoading ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Connecting to Google…</>) : "Continue with Google"}
                    </Button>
                    <div ref={googleBtnHost} style={{ position: "absolute", left: -9999, top: -9999 }} />
                  </div>
                </div>
              )}


              {step === 2 && (
                <div className="space-y-6">
                  <div className="text-center mb-8">
                    <UserIcon className="h-12 w-12 text-primary mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-foreground mb-2">What describes you best?</h2>
                    <p className="text-muted-foreground">Choose the option that best fits your role</p>
                  </div>

                  <RadioGroup value={data.role} onValueChange={(value: Role) => updateData("role", value)}>
                    <div className="space-y-4">
                      {(["founder", "investor", "connector"] as Role[]).map((r) => (
                        <div key={r} className={`flex items-center space-x-3 p-4 border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors ${data.role === r ? "border-primary bg-primary/5" : "border-border"}`}>
                          <RadioGroupItem value={r} id={r} />
                          <Label htmlFor={r} className="flex-1 cursor-pointer">
                            {/* capitalize belongs on the role name only; on the
                                whole label it Title Cased the sentence below. */}
                            <div className="font-medium capitalize">{r}</div>
                            <div className="text-sm text-muted-foreground">
                              {r === "founder" ? "Use our AI to build your deal page and dataroom. Find investors & connect with investors."
                                : r === "investor" ? "Get curated dealflow. Skip manual review. Use our AI to synthesize and screen deals."
                                  : "Bring startups to the community. Help founders and investors find each other."}
                            </div>
                          </Label>
                        </div>
                      ))}
                    </div>
                  </RadioGroup>

                  {data.role === "connector" && (
                    <div className="mt-6 p-6 bg-muted/30 rounded-lg">
                      <h3 className="font-medium mb-4">Are you also an investor?</h3>
                      <RadioGroup value={data.isAlsoInvestor ? "yes" : "no"} onValueChange={(v) => updateData("isAlsoInvestor", v === "yes")}>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="yes" id="also-investor-yes" />
                          <Label htmlFor="also-investor-yes">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="no" id="also-investor-no" />
                          <Label htmlFor="also-investor-no">No</Label>
                        </div>
                      </RadioGroup>
                    </div>
                  )}

                  {data.role === "founder" && (
                    <div className="mt-6 p-6 bg-muted/30 rounded-lg">
                      <h3 className="font-medium mb-4">Are you fundraising for your next round?</h3>
                      <RadioGroup value={data.isFundraisingForNextRound ? "yes" : "no"} onValueChange={(v) => updateData("isFundraisingForNextRound", v === "yes")}>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="yes" id="fundraising-yes" />
                          <Label htmlFor="fundraising-yes">Yes</Label>
                        </div>
                        <div className="flex items-center space-x-2">
                          <RadioGroupItem value="no" id="fundraising-no" />
                          <Label htmlFor="fundraising-no">No</Label>
                        </div>
                      </RadioGroup>
                    </div>
                  )}

                </div>
              )}


              {/* STEP 3: 
              - Founder → Profile & Org 
              - Investor/Connector+Investor → Investor Types (moved earlier)
            */}
              {step === 3 && (
                isInvestorFlow ? (
                  <div className="space-y-6">
                    <div className="text-center mb-8">
                      <Target className="h-12 w-12 text-primary mx-auto mb-4" />
                      <h2 className="text-2xl font-bold text-foreground mb-2">What type of investor are you?</h2>
                      <p className="text-muted-foreground">Select one</p>
                    </div>

                    <RadioGroup
                      value={data.investorType}
                      onValueChange={(val) => updateData("investorType", val)}
                    >
                      <div className="space-y-4">
                        {INVESTOR_TYPES.map((type) => {
                          const selected = data.investorType === type;
                          const selectThis = () => updateData("investorType", type);
                          return (
                            <div
                              key={type}
                              role="button"
                              tabIndex={0}
                              onClick={selectThis}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault();
                                  selectThis();
                                }
                              }}
                              className={`flex items-center space-x-3 p-4 border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors ${selected ? "border-primary bg-primary/5" : "border-border"
                                }`}
                            >
                              <RadioGroupItem value={type} id={`investor-${type}`} />
                              <Label htmlFor={`investor-${type}`} className="text-base font-medium cursor-pointer flex-1">
                                {type}
                              </Label>
                            </div>
                          );
                        })}
                      </div>
                    </RadioGroup>
                  </div>
                ) : (
                  <div className="space-y-6">
                    <div className="text-center mb-8">
                      <UserIcon className="h-12 w-12 text-primary mx-auto mb-4" />
                      <h2 className="text-2xl font-bold text-foreground mb-2">Your profile & organization</h2>
                      <p className="text-muted-foreground">Share your LinkedIn and your company's details</p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="linkedInURL">Your LinkedIn URL *</Label>
                      <Input
                        id="linkedInURL"
                        type="url"
                        value={data.linkedInURL}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateData("linkedInURL", v);

                          // live preview, but do not force until blur
                          const maybe = buildLinkedInUrl(v, "profile");
                          setPreviews((p) => ({ ...p, linkedInURL: maybe || undefined }));
                          // clear error while editing
                          setErrors((p) => ({ ...p, linkedInURL: undefined }));
                        }}
                        onBlur={() => {
                          // try to build from whatever’s in the field
                          let maybe = buildLinkedInUrl(data.linkedInURL, "profile");

                          // fallback to live preview if present
                          if (!maybe && previews.linkedInURL) maybe = previews.linkedInURL;

                          if (maybe && isValidLinkedInUrl(maybe, "profile")) {
                            updateData("linkedInURL", maybe);
                            setErrors((p) => ({ ...p, linkedInURL: undefined }));
                            setPreviews((p) => ({ ...p, linkedInURL: undefined }));
                          } else {
                            setErrors((p) => ({
                              ...p,
                              linkedInURL: "Enter a LinkedIn profile (e.g. https://www.linkedin.com/in/handle/).",
                            }));
                          }
                        }}
                        placeholder="@jane-doe or linkedin.com/in/jane-doe"
                      />
                      {previews.linkedInURL && !errors.linkedInURL && (
                        <p className="mt-1 text-sm text-muted-foreground">
                          We’ll use: <span className="font-medium">{previews.linkedInURL}</span>
                        </p>
                      )}
                      {errors.linkedInURL && <p className="mt-1 text-sm text-destructive">{errors.linkedInURL}</p>}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="orgName">{data.role === "founder" ? "Company Name" : "Organization Name"} *</Label>
                      <Input id="orgName" value={data.orgName} onChange={(e) => updateData("orgName", e.target.value)} placeholder={data.role === "founder" ? "Your startup name" : "Your organization"} />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="orgWebsite">
                        {data.role === "founder" ? "Company Website" : "Organization Website"} *
                      </Label>
                      <p className="text-xs text-muted-foreground mb-1">
                        You can enter a full URL or a bare domain (e.g. <code>acme.com</code>) — we’ll add <code>https://</code>.
                      </p>
                      <Input
                        id="orgWebsite"
                        value={data.orgWebsite}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateData("orgWebsite", v);
                          setErrors((p) => ({ ...p, orgWebsite: undefined }));
                        }}
                        onBlur={() => {
                          if (!data.orgWebsite) {
                            setErrors((p) => ({ ...p, orgWebsite: undefined }));
                            return;
                          }
                          const websiteCanonical = buildWebsiteUrl(data.orgWebsite || "");
                          if (websiteCanonical && isValidWebsiteUrl(websiteCanonical)) {
                            updateData("orgWebsite", websiteCanonical);
                            setErrors((p) => ({ ...p, orgWebsite: undefined }));
                          } else {
                            setErrors((p) => ({ ...p, orgWebsite: "Enter a valid website (e.g. https://acme.com)." }));
                          }
                        }}

                        placeholder="acme.com or https://acme.com"
                      />
                      {errors.orgWebsite && (
                        <p className="mt-1 text-sm text-destructive">{errors.orgWebsite}</p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="orgLinkedIn">{data.role === "founder" ? "Company LinkedIn" : "Organization LinkedIn"} *</Label>

                      <Input
                        id="orgLinkedIn"
                        type="url"
                        value={data.orgLinkedIn}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateData("orgLinkedIn", v);

                          const maybe = buildLinkedInUrl(v, "company");
                          setPreviews((p) => ({ ...p, orgLinkedIn: maybe || undefined }));
                          setErrors((p) => ({ ...p, orgLinkedIn: undefined }));
                        }}
                        onBlur={() => {
                          const maybe = buildLinkedInUrl(data.orgLinkedIn, "company");
                          if (maybe && isValidLinkedInUrl(maybe, "company")) {
                            updateData("orgLinkedIn", maybe);
                            setErrors((p) => ({ ...p, orgLinkedIn: undefined }));
                            setPreviews((p) => ({ ...p, orgLinkedIn: undefined }));
                          } else {
                            setErrors((p) => ({ ...p, orgLinkedIn: "Enter a LinkedIn company page (e.g. https://www.linkedin.com/company/handle/)." }));
                          }
                        }}
                        placeholder="acme or linkedin.com/company/acme"
                      />
                      {previews.orgLinkedIn && !errors.orgLinkedIn && (
                        <p className="mt-1 text-sm text-muted-foreground">
                          We’ll use: <span className="font-medium">{previews.orgLinkedIn}</span>
                        </p>
                      )}
                      {errors.orgLinkedIn && <p className="mt-1 text-sm text-destructive">{errors.orgLinkedIn}</p>}
                    </div>
                  </div>
                ))
              }

              {/* STEP 4: Investor focus (Region + Sectors) */}
              {step === 4 && isInvestorFlow && (
                <div className="space-y-8">
                  <div className="text-center mb-4">
                    <Target className="h-12 w-12 text-primary mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-foreground mb-2">Pick your investing focus</h2>
                    <p className="text-muted-foreground">
                      Select your primary regions (you can choose more than one) and at least <span className="font-semibold">3</span> sectors.
                    </p>
                  </div>

                  <div className="flex items-baseline justify-between mb-2">
                    <Label className="block">Stages *</Label>
                    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-none
      ${(data.investorStages?.length ?? 0) >= 1 ? "text-muted-foreground" : (showStep4Warnings ? "text-destructive border-destructive" : "text-muted-foreground")}`}>
                      {(data.investorStages?.length ?? 0)} selected · min 1
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {STAGE_OPTIONS.map(s => {
                      // you can limit visible options if desired; we keep all to allow edits
                      const selected = (data.investorStages || []).includes(s);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => toggleStage(s)}
                          className={`px-3 py-1.5 text-sm rounded-full border transition
            ${selected ? "bg-primary text-primary-foreground border-primary" : "bg-muted hover:bg-muted/70 border-border"}`}
                        >
                          {STAGE_LABELS[s]}
                        </button>
                      );
                    })}
                  </div>

                  {(data.investorStages?.length ?? 0) < 1 ? (
                    <p className={`mt-2 text-xs ${showStep4Warnings ? "text-destructive" : "text-muted-foreground"}`}>
                      Select at least one stage. We’ve preselected defaults based on your investor type.
                    </p>
                  ) : null}

                  {/* Regions */}
                  <div>
                    <div className="flex items-baseline justify-between mb-2">
                      <Label className="block">Regions *</Label>
                      <span className="inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-none text-muted-foreground">
                        {(data.investorRegions?.length ?? 0)} selected
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {REGION_OPTIONS.map(r => {
                        const selected = (data.investorRegions || []).includes(r);
                        return (
                          <button
                            key={r}
                            type="button"
                            onClick={() => toggleRegion(r)}
                            className={`px-3 py-1.5 text-sm rounded-full border transition
              ${selected ? "bg-primary text-primary-foreground border-primary" : "bg-muted hover:bg-muted/70 border-border"}`}
                          >
                            {r}
                          </button>
                        );
                      })}
                    </div>

                    {/* Soft hint (only red if they tried to continue) */}
                    {(data.investorRegions?.length ?? 0) < 1 ? (
                      <p className={`mt-2 text-xs ${showStep4Warnings ? "text-destructive" : "text-muted-foreground"}`}>
                        Choose at least one region (you can select multiple).
                      </p>
                    ) : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        You can select more regions if you invest across markets.
                      </p>
                    )}
                  </div>

                  {/* Sectors */}
                  <div>
                    <div className="flex items-baseline justify-between">
                      <Label className="mb-2 block">Sectors of interest *</Label>
                      <span
                        className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] leading-none
          ${((data.investorSectorIds || []).length >= 3) ? "text-muted-foreground" : (showStep4Warnings ? "text-destructive border-destructive" : "text-muted-foreground")}`}
                      >
                        {data.investorSectorIds?.length || 0} selected · min 3
                      </span>
                    </div>

                    {sectorsLoading ? (
                      <div className="text-sm text-muted-foreground">Loading sectors…</div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {sectorOptions.map(s => {
                          const active = (data.investorSectorIds || []).includes(s.id);
                          return (
                            <button
                              key={s.id}
                              type="button"
                              onClick={() => toggleSector(s.id)}
                              className={`px-3 py-1.5 text-sm rounded-full border transition
                ${active ? "bg-primary text-primary-foreground border-primary" : "bg-muted hover:bg-muted/70 border-border"}`}
                              title={s.denormalized_name || s.name}
                            >
                              {s.name}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {(data.investorSectorIds || []).length < 3 && (
                      <div className={`mt-2 text-xs ${showStep4Warnings ? "text-destructive" : "text-muted-foreground"}`}>
                        Please select at least <strong>3</strong> sectors to personalize your experience.
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* STEP 5:
                - Founder → (no step 5)
                - Investor/Connector+Investor → Profile & Org (after types)
              */}
              {step === 5 && isInvestorFlow && (
                <div className="space-y-6">
                  <div className="text-center mb-8">
                    <UserIcon className="h-12 w-12 text-primary mx-auto mb-4" />
                    <h2 className="text-2xl font-bold text-foreground mb-2">Your profile & organization</h2>
                    <p className="text-muted-foreground">Share your LinkedIn and your organization's details</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="linkedInURL">Your LinkedIn URL *</Label>
                    <Input
                      id="linkedInURL"
                      type="url"
                      value={data.linkedInURL}
                      onChange={(e) => {
                        const v = e.target.value;
                        updateData("linkedInURL", v);

                        // live preview, but do not force until blur
                        const maybe = buildLinkedInUrl(v, "profile");
                        setPreviews((p) => ({ ...p, linkedInURL: maybe || undefined }));
                        // clear error while editing
                        setErrors((p) => ({ ...p, linkedInURL: undefined }));
                      }}
                      onBlur={() => {
                        // try to build from whatever’s in the field
                        let maybe = buildLinkedInUrl(data.linkedInURL, "profile");

                        // fallback to live preview if present
                        if (!maybe && previews.linkedInURL) maybe = previews.linkedInURL;

                        if (maybe && isValidLinkedInUrl(maybe, "profile")) {
                          updateData("linkedInURL", maybe);
                          setErrors((p) => ({ ...p, linkedInURL: undefined }));
                          setPreviews((p) => ({ ...p, linkedInURL: undefined }));
                        } else {
                          setErrors((p) => ({
                            ...p,
                            linkedInURL: "Enter a LinkedIn profile (e.g. https://www.linkedin.com/in/handle/).",
                          }));
                        }
                      }}
                      placeholder="@jane-doe or linkedin.com/in/jane-doe"
                    />
                    {previews.linkedInURL && !errors.linkedInURL && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        We’ll use: <span className="font-medium">{previews.linkedInURL}</span>
                      </p>
                    )}
                    {errors.linkedInURL && <p className="mt-1 text-sm text-destructive">{errors.linkedInURL}</p>}

                  </div>

                  {/* Organization Name (NOT required for investors/connectors) */}
                  <div className="space-y-2">
                    <Label htmlFor="orgName">Organization Name</Label>
                    <Input id="orgName" value={data.orgName} onChange={(e) => updateData("orgName", e.target.value)} placeholder="Your organization" />
                  </div>

                  {/* Organization Website (NOT required for investors/connectors) */}
                  <div className="space-y-2">
                    <Label htmlFor="orgWebsite">Organization Website</Label>
                    <p className="text-xs text-muted-foreground mb-1">
                      You can enter a full URL or a bare domain (e.g. <code>acme.com</code>) — we’ll add <code>https://</code>.
                    </p>
                    <Input
                      id="orgWebsite"
                      value={data.orgWebsite}
                      onChange={(e) => {
                        const v = e.target.value;
                        updateData("orgWebsite", v);
                        setErrors((p) => ({ ...p, orgWebsite: undefined }));
                      }}
                      onBlur={() => {
                        if (!data.orgWebsite) {
                          setErrors((p) => ({ ...p, orgWebsite: undefined }));
                          return;
                        }
                        const websiteCanonical = buildWebsiteUrl(data.orgWebsite || "");
                        if (websiteCanonical && isValidWebsiteUrl(websiteCanonical)) {
                          updateData("orgWebsite", websiteCanonical);
                          setErrors((p) => ({ ...p, orgWebsite: undefined }));
                        } else {
                          setErrors((p) => ({ ...p, orgWebsite: "Enter a valid website (e.g. https://acme.com)." }));
                        }
                      }}
                      placeholder="acme.com or https://acme.com"
                    />
                    {errors.orgWebsite && (
                      <p className="mt-1 text-sm text-destructive">{errors.orgWebsite}</p>
                    )}
                  </div>

                  {/* Organization LinkedIn (NOT required for investors/connectors) */}
                  <div className="space-y-2">
                    <Label htmlFor="orgLinkedIn">Organization LinkedIn</Label>
                    <Input
                      id="orgLinkedIn"
                      type="url"
                      value={data.orgLinkedIn}
                      onChange={(e) => {
                        const v = e.target.value;
                        updateData("orgLinkedIn", v);

                        const maybe = buildLinkedInUrl(v, "company");
                        setPreviews((p) => ({ ...p, orgLinkedIn: maybe || undefined }));
                        setErrors((p) => ({ ...p, orgLinkedIn: undefined }));
                      }}
                      onBlur={() => {
                        if (!data.orgLinkedIn) {
                          setErrors((p) => ({ ...p, orgLinkedIn: undefined })); // allow empty
                          setPreviews((p) => ({ ...p, orgLinkedIn: undefined }));
                          return;
                        }
                        const maybe = buildLinkedInUrl(data.orgLinkedIn, "company");
                        if (maybe && isValidLinkedInUrl(maybe, "company")) {
                          updateData("orgLinkedIn", maybe);
                          setErrors((p) => ({ ...p, orgLinkedIn: undefined }));
                          setPreviews((p) => ({ ...p, orgLinkedIn: undefined }));
                        } else {
                          setErrors((p) => ({ ...p, orgLinkedIn: "Enter a LinkedIn company page (e.g. https://www.linkedin.com/company/handle/)." }));
                        }
                      }}
                      placeholder="acme or linkedin.com/company/acme"
                    />
                    {previews.orgLinkedIn && !errors.orgLinkedIn && (
                      <p className="mt-1 text-sm text-muted-foreground">
                        We’ll use: <span className="font-medium">{previews.orgLinkedIn}</span>
                      </p>
                    )}
                    {errors.orgLinkedIn && <p className="mt-1 text-sm text-destructive">{errors.orgLinkedIn}</p>}
                  </div>
                </div>
              )}




              {step >= 2 && step <= maxStep && (
                <div className="flex justify-between pt-8 border-t">
                  <Button variant="outline" onClick={handleBack} className="flex items-center">
                    <ArrowLeft className="mr-2 h-4 w-4" />
                    Back
                  </Button>

                  {step === maxStep ? (
                    <Button
                      onClick={async () => {
                        if (!validateCurrentStep()) return;
                        await completeRegistration();
                      }}
                      className="flex items-center"
                      disabled={busy || googleLoading}
                    >
                      {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : "Complete Registration"}
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  ) : (
                    <Button onClick={handleNext} className="flex items-center">
                      Continue
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  )}
                </div>
              )}





            </CardContent>
          </Card>

          <div className="text-center mt-8">
            <p className="text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link to={`/login${search.toString() ? `?${search.toString()}` : ''}`} className="text-primary hover:underline font-medium">Log in</Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Signup