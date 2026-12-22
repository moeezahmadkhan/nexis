import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { authService } from "@/services/authService";
import { dealService } from "@/services/dealService";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import type { SectorOption } from "@/services/dealService";
import { ARR_RANGE_OPTIONS } from "@/components/Editors";
import { investorDealService, InvestmentThesisFE } from "@/services/investorDealService";
import {
  User as UserIcon,
  Mail,
  Building2,
  Calendar,
  Edit,
  Save,
  X,
  Upload,
  Globe,
  Linkedin,
  Filter,
  ImagePlus,
  Loader2,
} from "lucide-react";
import { REGION_OPTIONS, REGION_MAP, COUNTRY_OPTIONS, countriesForRegions } from "@/lib/country_codes";
import { sectorNamesFromAny, buildSectorMapFromNames } from "@/lib/sectorMaps";

type SectorOpt = SectorOption & { value: string; label: string };

type PM = Record<string, any>;

const INVESTOR_TYPES = ["Angel", "Syndicate", "HNWI or FO", "VC Fund"] as const;


const ensureProtocol = (url: string) =>
  !url ? "" : /^https?:\/\//i.test(url) ? url : `https://${url}`;
const displayUrl = (url: string) => url.replace(/^https?:\/\//i, "");

// Tiny helper to keep icons/text aligned everywhere
const InfoRow = ({
  icon: Icon,
  children,
}: {
  icon: React.ElementType;
  children: React.ReactNode;
}) => (
  <div className="flex items-center gap-2 text-sm leading-6">
    <Icon className="h-4 w-4 text-muted-foreground shrink-0 mt-px" />
    <div className="truncate">{children}</div>
  </div>
);

type StageKey =
  | "idea_mvp"
  | "pre_seed"
  | "seed"
  | "series_a"
  | "series_b"
  | "series_c"
  | "series_d"
  | "series_e";

const STAGE_LABEL_BY_KEY: Record<StageKey, string> = {
  idea_mvp: "Idea/MVP",
  pre_seed: "Pre-seed",
  seed: "Seed",
  series_a: "Series A",
  series_b: "Series B",
  series_c: "Series C",
  series_d: "Series D",
  series_e: "Series E",
};

// For UI pickers
const STAGES = Object.values(STAGE_LABEL_BY_KEY);

// reverse map: label (lowercased) -> denorm key
const STAGE_KEY_BY_LABEL_LC: Record<string, StageKey> = Object.fromEntries(
  Object.entries(STAGE_LABEL_BY_KEY).map(([k, v]) => [v.toLowerCase(), k as StageKey])
) as Record<string, StageKey>;

// helpers
const toStageLabel = (v: string): string => {
  // accepts denorm key or label, returns label (fallback: original)
  const key = (v.toLowerCase() as StageKey);
  if (key in STAGE_LABEL_BY_KEY) return STAGE_LABEL_BY_KEY[key as StageKey];
  return STAGE_LABEL_BY_KEY[STAGE_KEY_BY_LABEL_LC[v.toLowerCase() as string] as StageKey] ?? v;
};

const toStageKey = (label: string): StageKey | null => {
  return STAGE_KEY_BY_LABEL_LC[label.toLowerCase()] ?? null;
};

const rolePillList = (roles?: string[], role_types?: Record<string, string[]>) => {
  const pills: string[] = [];
  if (!roles) return pills;
  const has = (r: string) => roles.includes(r);
  const types = (r: string) => new Set(role_types?.[r] ?? []);
  if (has("admin")) pills.push("Admin");
  if (has("startup")) {
    const t = types("startup");
    pills.push(t.has("founder") ? "Founder" : "Startup");
  }
  if (has("investor")) pills.push("Investor");
  if (has("connector")) pills.push("Connector");
  return pills;
};

// generic toggle util
const toggleIn = (arr: string[], v: string) =>
  arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];

const Profile = () => {
  const { refreshMe } = useAuth();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [me, setMe] = useState<any | null>(null);

  // avatar
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // personal/org form
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    userLinkedin: "",
    userBio: "",
    company: "",
    orgLinkedin: "",
    orgWebsite: "",
    jobTitle: "",
    location: "",
  });

  type Region =
    "N America"
    | "LATAM"
    | "Western & Central Europe"
    | "Eastern Europe"
    | "Nordics"
    | "Middle East"
    | "Africa"
    | "North Asia"
    | "South Asia"
    | "South East Asia"
    | "Oceania";


  type InvestorForm = {
    investorType: string;
    sectors: string[];
    geographies: string[];
    regions: Region[];
    stages: string[];
    founderType: string;
    preProduct: boolean;   // <- boolean, not null
    preRevenue: boolean;   // <- boolean, not null
    minimumRevenue: string;
    additionalCriteria: string;
  };

  const [investor, setInvestor] = useState<InvestorForm>({
    investorType: "",
    sectors: [],
    geographies: [],
    regions: [],
    stages: [],
    founderType: "",
    preProduct: false,
    preRevenue: false,
    minimumRevenue: "",
    additionalCriteria: "",
  });

  // change password
  const [passwordForm, setPasswordForm] = useState({
    oldPassword: "",
    newPassword: "",
    confirmNewPassword: "",
  });
  const [changingPassword, setChangingPassword] = useState(false);
  const [showPasswords, setShowPasswords] = useState(false);

  // sectors + helpers
  const [sectorOptions, setSectorOptions] = useState<SectorOpt[]>([]);
  const [sectorsLoading, setSectorsLoading] = useState(false);
  const [sectorsError, setSectorsError] = useState<string>("");
  const [geoQuery, setGeoQuery] = useState("");

  const inferRegionsFromCountries = (countries: string[]): Region[] => {
    const set = new Set(countries.map((c) => c.toUpperCase()));
    return REGION_OPTIONS.filter((r) => {
      const regionSet = REGION_MAP[r];
      if (!regionSet) return false;
      // consider the region "selected" if at least one member country is present
      for (const code of regionSet) {
        if (set.has(code)) return true;
      }
      return false;
    });
  };

  useEffect(() => {
    if ((investor.regions?.length ?? 0) > 0 && (investor.geographies?.length ?? 0) === 0) {
      updateInvestor("geographies", countriesForRegions(investor.regions));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [investor.regions]);

  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const fresh = await authService.me();
        setMe(fresh);

        const pm: PM = fresh?.profile_metadata ?? {};
        const inv: PM = pm?.investor ?? {};

        // 1) read server-inferred thesis (weights → thesis)
        let thesis: InvestmentThesisFE | null = null;
        if (fresh?.id) {
          try {
            thesis = await investorDealService.getInvestmentThesis(fresh.id);
          } catch {
            // non-fatal – fall back to profile_metadata
          }
        }

        setForm({
          firstName: fresh?.first_name ?? "",
          lastName: fresh?.last_name ?? "",
          email: fresh?.email ?? "",
          userLinkedin: fresh?.user_linkedin ?? "",
          userBio: fresh?.user_bio ?? "",
          company: fresh?.organization_name ?? "",
          orgLinkedin: fresh?.organization_linkedin ?? "",
          orgWebsite: fresh?.organization_website ?? "",
          jobTitle: pm.job_title ?? "",
          location: pm.location ?? "",
        });

        // prefer thesis where present; fall back to profile metadata
        setInvestor({
          investorType:
            (Array.isArray(fresh?.role_types?.investor) && fresh.role_types.investor[0]) ||
            inv.investor_type || "",

          sectors: sectorNamesFromAny(inv.sectors),
          geographies: Array.isArray(inv.geographies) ? inv.geographies : [],
          regions: Array.isArray(inv.regions) && inv.regions.length > 0
            ? inv.regions
            : inferRegionsFromCountries(inv.geographies ?? []),

          stages: (inv.stages ?? []).map(toStageLabel),

          founderType: inv.founder_type ?? "",
          preProduct: inv.pre_product ?? false,
          preRevenue: inv.pre_revenue ?? false,
          minimumRevenue: inv.minimum_revenue ?? "",
          additionalCriteria: inv.additional_criteria ?? "",
        });
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        setSectorsLoading(true);
        setSectorsError("");
        const apiSectors = await dealService.getSectorOptions({ useCache: false });
        const mapped: SectorOpt[] = (apiSectors ?? []).map((s: SectorOption) => ({
          ...s,
          value: s.name, // UI still toggles by name
          label: s.name,
        }));
        if (alive) setSectorOptions(mapped);
      } catch (e: any) {
        if (alive) setSectorsError(e?.message ?? "Failed to load sectors");
      } finally {
        if (alive) setSectorsLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const update = (k: keyof typeof form, v: string) => setForm((s) => ({ ...s, [k]: v }));
  const updateInvestor = (k: keyof typeof investor, v: any) =>
    setInvestor((s) => ({ ...s, [k]: v }));

  const pills = rolePillList(me?.roles, me?.role_types);
  const isInvestor = me?.roles?.includes?.("investor");
  const joinedAt = me?.created_at ? new Date(me.created_at).toLocaleDateString() : "—";
  const lastActive = me?.updated_at ? new Date(me.updated_at).toLocaleDateString() : "—";
  const fullName = [form.firstName, form.lastName].filter(Boolean).join(" ") || "—";
  const avatarUrl = avatarPreview || me?.user_avatar || "";

  const showThesis =
    isInvestor ||
    investor.sectors.length > 0 ||
    investor.stages.length > 0 ||
    investor.geographies.length > 0 ||
    investor.regions.length > 0;

  const showCompany =
    pills.includes("Founder") ||
    Boolean(form.company) ||
    Boolean(form.orgWebsite) ||
    Boolean(form.orgLinkedin);

  const sectorLabel = (v: string) => sectorOptions.find((s) => s.value === v)?.label || v;
  const geoName = (code: string) => COUNTRY_OPTIONS.find((c) => c.code === code)?.name || code;

  const onPickAvatar = (f: File | undefined) => {
    if (!f) return;
    setAvatarFile(f);
    setAvatarPreview(URL.createObjectURL(f));
  };

  const handleSave = async () => {
    if (!me?.id) return;
    try {
      setSaving(true);

      const stagesDenorm: StageKey[] = (investor.stages || [])
        .map(toStageKey)
        .filter((x): x is StageKey => Boolean(x));

      // Previous persisted map, if any (for safe merging of ids/names)
      const prevInvestorMeta = (me?.profile_metadata as any)?.investor ?? {};
      const prevSectorsRaw = prevInvestorMeta.sectors;

      // Canonical { ids, names } from current UI selection (names)
      const sectorMap = buildSectorMapFromNames(
        investor.sectors || [],
        sectorOptions as SectorOption[],
        prevSectorsRaw
      );

      // Build stable types (no undefined)
      const investorPayload = {
        investor_type: investor.investorType || "",
        sectors: sectorMap,
        geographies: investor.geographies || [],
        stages: stagesDenorm,
        regions: investor.regions || [],
        founder_type: investor.founderType || "",
        pre_product: !!investor.preProduct,
        pre_revenue: !!investor.preRevenue,
        minimum_revenue: investor.minimumRevenue || "",
        additional_criteria: investor.additionalCriteria || "",
      };


      const mergedRoleTypes = { ...(me?.role_types ?? {}) };
      if (isInvestor) mergedRoleTypes["investor"] = [investor.investorType || ""];

      const jsonPatch: Record<string, any> = {
        first_name: form.firstName || "",
        last_name: form.lastName || "",
        user_linkedin: ensureProtocol(form.userLinkedin),
        user_bio: form.userBio || "",
        organization_name: form.company || "",
        organization_linkedin: ensureProtocol(form.orgLinkedin),
        organization_website: ensureProtocol(form.orgWebsite),
        role_types: mergedRoleTypes,
        profile_metadata: {
          ...(me?.profile_metadata ?? {}),
          job_title: form.jobTitle || "",
          location: form.location || "",
          investor: investorPayload,
        },
      };

      const thesisPayload: InvestmentThesisFE = {
        stages: stagesDenorm,
        sectors: investor.sectors || [],
        countries: investor.geographies || [],
        regions: investor.regions || [],
        minimum_revenue: investor.minimumRevenue || null,
        pre_product: !!investor.preProduct,
        pre_revenue: !!investor.preRevenue,
        additional_criteria: investor.additionalCriteria || null,
      };



      // If avatar file exists → send multipart with everything; otherwise JSON
      let saved: any;
      if (avatarFile) {
        const fd = new FormData();
        for (const [k, v] of Object.entries(jsonPatch)) {
          if (v !== null && typeof v === "object") fd.append(k, JSON.stringify(v));
          else fd.append(k, `${v ?? ""}`);
        }
        fd.append("user_avatar", avatarFile, avatarFile.name);
        saved = await authService.updateUser(me.id, fd);
      } else {
        saved = await authService.updateUser(me.id, jsonPatch);
      }

      // send the thesis to the backend so weights are strongly updated
      try {
        await investorDealService.updateInvestmentThesis(me.id, thesisPayload);
      } catch (e) {
        // not fatal to the profile save; surface a mild toast if you prefer
        console.warn("Failed to update investment thesis:", e);
      }

      setMe(saved);
      setIsEditing(false);
      setAvatarFile(null);
      await refreshMe();
      toast({ title: "Profile updated", description: "Your changes have been saved." });
    } catch (e: any) {
      toast({
        title: "Update failed",
        description: String(e?.message ?? e),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmNewPassword) {
      toast({
        title: "Passwords do not match",
        description: "Please make sure both new passwords are the same.",
        variant: "destructive",
      });
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      toast({
        title: "Password too short",
        description: "New password must be at least 8 characters.",
        variant: "destructive",
      });
      return;
    }

    try {
      setChangingPassword(true);
      await authService.changePassword(
        passwordForm.oldPassword,
        passwordForm.newPassword
      );
      toast({
        title: "Password Updated",
        description: "Your password has been changed successfully.",
      });
      setPasswordForm({
        oldPassword: "",
        newPassword: "",
        confirmNewPassword: "",
      });
    } catch (e: any) {
      toast({
        title: "Change failed",
        description: e?.message || "Something went wrong",
        variant: "destructive",
      });
    } finally {
      setChangingPassword(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-5xl mx-auto p-8">
        <Card>
          <CardContent className="py-10 text-center">Loading…</CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto p-8 space-y-8 bg-background min-h-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold text-foreground tracking-tight">Profile</h1>
          <p className="text-lg text-muted-foreground mt-2 leading-relaxed">
            Manage your account information and preferences
          </p>
        </div>
        <div className="flex items-center space-x-2">
          {isEditing ? (
            <>
              <Button variant="outline" onClick={() => (setIsEditing(false), setAvatarFile(null), setAvatarPreview(null))}>
                <X className="mr-2 h-4 w-4" />
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={saving}>
                {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Changes
              </Button>
            </>
          ) : (
            <Button onClick={() => setIsEditing(true)}>
              <Edit className="mr-2 h-4 w-4" />
              Edit Profile
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Overview */}
        <Card className="lg:col-span-1">
          <CardHeader className="text-center">
            <div className="mx-auto mb-4">
              <div
                className="w-28 h-28 rounded-full bg-[#234F3E] overflow-hidden flex items-center justify-center relative group cursor-pointer"
                onClick={() => isEditing && fileInputRef.current?.click()}
                title={isEditing ? "Upload avatar" : undefined}
              >
                {avatarUrl ? (
                  <img src={avatarUrl} alt="Avatar" className="w-full h-full object-cover" />
                ) : (
                  <UserIcon className="h-12 w-12 text-tag-text" />
                )}
                {isEditing && (
                  <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                    <ImagePlus className="h-6 w-6 text-white" />
                  </div>
                )}
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => onPickAvatar(e.target.files?.[0])}
              />
            </div>
            <CardTitle className="text-xl">
              {form.firstName || form.lastName ? `${form.firstName} ${form.lastName}`.trim() : "—"}
            </CardTitle>
            <div className="mt-1 text-sm text-muted-foreground flex items-center justify-center gap-2 flex-wrap">
              {pills.length === 0 ? (
                <Badge variant="secondary">Member</Badge>
              ) : (
                pills.map((p) =>
                  p === "Investor" ? (
                    <div key="Investor" className="flex items-center gap-2">
                      <Badge variant="secondary">Investor</Badge>
                      {isEditing ? (
                        <Select
                          value={investor.investorType}
                          onValueChange={(v) => updateInvestor("investorType", v)}
                        >
                          <SelectTrigger className="h-7 px-2 text-xs w-[140px]">
                            <SelectValue placeholder="Investor type" />
                          </SelectTrigger>
                          <SelectContent>
                            {INVESTOR_TYPES.map((t) => (
                              <SelectItem key={t} value={t} className="text-sm">
                                {t}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      ) : (
                        investor.investorType && (
                          <Badge variant="outline">{investor.investorType}</Badge>
                        )
                      )}
                    </div>
                  ) : (
                    <Badge key={p} variant="secondary">
                      {p}
                    </Badge>
                  )
                )
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <InfoRow icon={Mail}>{form.email || me?.email || "—"}</InfoRow>
            {(form.company || me?.organization_name) && (
              <InfoRow icon={Building2}>{form.company || me?.organization_name}</InfoRow>
            )}
            <InfoRow icon={Calendar}>Joined {joinedAt}</InfoRow>
            <Separator />
            <div className="space-y-1">
              <div className="text-xs text-muted-foreground">Last active</div>
              <div className="text-sm">{lastActive}</div>
            </div>
          </CardContent>
        </Card>

        {/* Personal Info */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Personal Information</CardTitle>
            <CardDescription>Update your personal details and contact information</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="firstName">First Name</Label>
                {isEditing ? (
                  <Input id="firstName" value={form.firstName} onChange={(e) => update("firstName", e.target.value)} />
                ) : (
                  <p className="text-sm">{form.firstName || "—"}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="lastName">Last Name</Label>
                {isEditing ? (
                  <Input id="lastName" value={form.lastName} onChange={(e) => update("lastName", e.target.value)} />
                ) : (
                  <p className="text-sm">{form.lastName || "—"}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="linkedin">LinkedIn URL</Label>
                {isEditing ? (
                  <Input
                    id="linkedin"
                    value={form.userLinkedin}
                    onChange={(e) => update("userLinkedin", e.target.value)}
                    placeholder="https://linkedin.com/in/yourprofile"
                  />
                ) : (
                  <InfoRow icon={Linkedin}>
                    {form.userLinkedin ? (
                      <a
                        href={ensureProtocol(form.userLinkedin)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-tag-text hover:underline"
                      >
                        {displayUrl(form.userLinkedin)}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </InfoRow>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="website">Website</Label>
                {isEditing ? (
                  <Input id="website" value={form.orgWebsite} onChange={(e) => update("orgWebsite", e.target.value)} />
                ) : (
                  <InfoRow icon={Globe}>
                    {form.orgWebsite ? (
                      <a
                        href={ensureProtocol(form.orgWebsite)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-tag-text hover:underline"
                      >
                        {displayUrl(form.orgWebsite)}
                      </a>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </InfoRow>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="jobTitle">Job Title</Label>
                {isEditing ? (
                  <Input id="jobTitle" value={form.jobTitle} onChange={(e) => update("jobTitle", e.target.value)} />
                ) : (
                  <p className="text-sm">{form.jobTitle || "—"}</p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                {isEditing ? (
                  <Input id="location" value={form.location} onChange={(e) => update("location", e.target.value)} />
                ) : (
                  <p className="text-sm">{form.location || "—"}</p>
                )}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="bio">Bio</Label>
              {isEditing ? (
                <Textarea
                  id="bio"
                  value={form.userBio}
                  onChange={(e) => update("userBio", e.target.value)}
                  rows={4}
                  placeholder="Tell others a bit about you…"
                />
              ) : (
                <p className="text-sm text-muted-foreground whitespace-pre-wrap">
                  {form.userBio || "—"}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Company Information */}
        {showCompany && (
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Building2 className="mr-2 h-5 w-5" />
                Company Information
              </CardTitle>
              <CardDescription>Details about your organization</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <div className="space-y-2">
                  <Label htmlFor="company">Company Name</Label>
                  {isEditing ? (
                    <Input id="company" value={form.company} onChange={(e) => update("company", e.target.value)} />
                  ) : (
                    <p className="text-sm font-medium">{form.company || "—"}</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="orgLinkedin">Company LinkedIn</Label>
                  {isEditing ? (
                    <Input
                      id="orgLinkedin"
                      value={form.orgLinkedin}
                      onChange={(e) => update("orgLinkedin", e.target.value)}
                      placeholder="https://linkedin.com/company/handle"
                    />
                  ) : form.orgLinkedin ? (
                    <InfoRow icon={Linkedin}>
                      <a
                        href={ensureProtocol(form.orgLinkedin)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-tag-text hover:underline"
                      >
                        {displayUrl(form.orgLinkedin)}
                      </a>
                    </InfoRow>
                  ) : (
                    <p className="text-sm text-muted-foreground">—</p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="orgWebsite">Company Website</Label>
                  {isEditing ? (
                    <Input
                      id="orgWebsite"
                      value={form.orgWebsite}
                      onChange={(e) => update("orgWebsite", e.target.value)}
                      placeholder="https://example.com"
                    />
                  ) : form.orgWebsite ? (
                    <InfoRow icon={Globe}>
                      <a
                        href={ensureProtocol(form.orgWebsite)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-tag-text hover:underline"
                      >
                        {displayUrl(form.orgWebsite)}
                      </a>
                    </InfoRow>
                  ) : (
                    <p className="text-sm text-muted-foreground">—</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Investor Thesis (visible when investor) */}
        {showThesis && (
          <Card className="lg:col-span-3">
            <CardHeader>
              <CardTitle className="flex items-center">
                <Filter className="mr-2 h-5 w-5" />
                Investment Thesis
              </CardTitle>
              <CardDescription>Define what you invest in (only visible if you’re an investor)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-8">


              {/* Sectors */}
              <div className="space-y-3">
                <Label className="text-base font-medium">Sectors</Label>
                {isEditing ? (
                  <>
                    {sectorsLoading && (
                      <p className="text-sm text-muted-foreground flex items-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" /> Loading sectors…
                      </p>
                    )}
                    {sectorsError && <p className="text-sm text-destructive">{sectorsError}</p>}
                    {!sectorsLoading && !sectorsError && (
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                        {sectorOptions.map((opt) => {
                          const checked = investor.sectors.includes(opt.value);
                          const onToggle = () =>
                            updateInvestor("sectors", toggleIn(investor.sectors, opt.value));
                          return (
                            <div
                              key={opt.value}
                              role="button"
                              tabIndex={0}
                              onClick={onToggle}
                              onKeyDown={(e) => {
                                if (e.key === " " || e.key === "Enter") {
                                  e.preventDefault();
                                  onToggle();
                                }
                              }}
                              className={`flex items-center space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors ${checked ? "border-tag-text bg-tag-bg" : "border-border"
                                }`}
                            >
                              <Checkbox
                                id={`sector-${opt.value}`}
                                checked={checked}
                                onClick={(e) => e.stopPropagation()}
                                onCheckedChange={onToggle}
                              />
                              <Label htmlFor={`sector-${opt.value}`} className="text-sm cursor-pointer">
                                {opt.label}
                              </Label>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : investor.sectors.length ? (
                  <div className="flex flex-wrap gap-2">
                    {investor.sectors.map((v) => (
                      <Badge key={v} variant="outline">
                        {sectorLabel(v)}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
              </div>

              {/* Regions (edit like signup) */}
              <div className="space-y-3">
                <Label className="text-base font-medium">Regions</Label>
                {isEditing ? (
                  <div className="flex flex-wrap gap-2">
                    {REGION_OPTIONS.map(r => {
                      const selected = (investor.regions || []).includes(r);
                      const onToggle = () => {
                        const next = selected
                          ? (investor.regions || []).filter(x => x !== r)
                          : [...(investor.regions || []), r];
                        // update regions
                        updateInvestor("regions", next);
                        // derive countries and assign (keeps geographies in sync)
                        updateInvestor("geographies", countriesForRegions(next));
                      };
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={onToggle}
                          className={`px-3 py-1.5 text-sm rounded-full border transition
              ${selected ? "bg-primary text-primary-foreground border-primary" : "bg-muted hover:bg-muted/70 border-border"}`}
                        >
                          {r}
                        </button>
                      );
                    })}
                  </div>
                ) : (investor.regions?.length ?? 0) > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {investor.regions.map(r => (
                      <Badge key={r} variant="outline">{r}</Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
                <p className="text-xs text-muted-foreground">
                  Countries below are automatically included from your selected regions.
                </p>
              </div>


              {/* Geography */}
              <div className="space-y-3">
                <Label className="text-base font-medium">Countries included</Label>
                {isEditing ? (
                  // show derived countries as badges (read-only)
                  <div className="max-h-64 overflow-auto pr-1">
                    <div className="flex flex-wrap gap-2">
                      {(investor.geographies || []).map(code => (
                        <Badge key={code} variant="outline">
                          {geoName(code)}
                        </Badge>
                      ))}
                    </div>
                  </div>
                ) : (investor.geographies?.length ?? 0) > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {investor.geographies.map(code => (
                      <Badge key={code} variant="outline">{geoName(code)}</Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
              </div>

              {/* Stages */}
              <div className="space-y-3">
                <Label className="text-base font-medium">Stages</Label>
                {isEditing ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                    {STAGES.map((stage) => {
                      const checked = investor.stages.includes(stage);
                      const onToggle = () =>
                        updateInvestor("stages", toggleIn(investor.stages, stage));
                      return (
                        <div
                          key={stage}
                          role="button"
                          tabIndex={0}
                          onClick={onToggle}
                          onKeyDown={(e) => {
                            if (e.key === " " || e.key === "Enter") {
                              e.preventDefault();
                              onToggle();
                            }
                          }}
                          className={`flex items-center space-x-2 p-3 border rounded-lg cursor-pointer hover:bg-muted/50 transition-colors ${checked ? "border-tag-text bg-tag-bg" : "border-border"
                            }`}
                        >
                          <Checkbox
                            id={`stage-${stage}`}
                            checked={checked}
                            onClick={(e) => e.stopPropagation()}
                            onCheckedChange={onToggle}
                          />
                          <Label htmlFor={`stage-${stage}`} className="text-sm cursor-pointer">
                            {stage}
                          </Label>
                        </div>
                      );
                    })}
                  </div>
                ) : investor.stages.length ? (
                  <div className="flex flex-wrap gap-2">
                    {investor.stages.map((s) => (
                      <Badge key={s} variant="outline">
                        {s}
                      </Badge>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">—</p>
                )}
              </div>

              {/* Other preferences */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">


                <div className="space-y-2">
                  <Label className="text-base font-medium">Pre-product / Pre-revenue</Label>

                  {isEditing ? (
                    <div className="space-y-2">
                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="pre-product"
                          checked={investor.preProduct}
                          onCheckedChange={(v) => updateInvestor("preProduct", Boolean(v))}
                        />
                        <Label htmlFor="pre-product">Yes, I invest in pre-product companies</Label>
                      </div>

                      <div className="flex items-center space-x-2">
                        <Checkbox
                          id="pre-revenue"
                          checked={investor.preRevenue}
                          onCheckedChange={(v) => updateInvestor("preRevenue", Boolean(v))}
                        />
                        <Label htmlFor="pre-revenue">Yes, I invest in pre-revenue companies</Label>
                      </div>

                      <p className="text-xs text-muted-foreground">
                        Leave both unchecked if you require both product and revenue.
                      </p>
                    </div>
                  ) : (
                    <p className="text-sm">
                      {investor.preProduct || investor.preRevenue
                        ? [
                          investor.preProduct ? "Pre-product" : null,
                          investor.preRevenue ? "Pre-revenue" : null,
                        ]
                          .filter(Boolean)
                          .join(" • ")
                        : "Require product & revenue"}
                    </p>
                  )}
                </div>

                <div className="space-y-2">
                  <Label className="text-base font-medium">Minimum ARR / Annualized Revenue (USD)</Label>
                  {isEditing ? (
                    <Select
                      value={investor.minimumRevenue}
                      onValueChange={(v) => updateInvestor("minimumRevenue", v)}
                    >
                      <SelectTrigger className="h-10">
                        <SelectValue placeholder="Select minimum revenue" />
                      </SelectTrigger>
                      <SelectContent>
                        {ARR_RANGE_OPTIONS.map((o) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <p className="text-sm">{investor.minimumRevenue || "—"}</p>
                  )}
                </div>


              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Security Section (Change Password) */}
      <Card>
        <CardHeader>
          <CardTitle className="text-xl flex items-center gap-2">
            Security
          </CardTitle>
          <CardDescription>
            Update your password to keep your account secure
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleChangePassword} className="space-y-4 max-w-md">
            <div className="space-y-2">
              <Label htmlFor="oldPassword">Current Password</Label>
              <Input
                id="oldPassword"
                type={showPasswords ? "text" : "password"}
                value={passwordForm.oldPassword}
                onChange={(e) =>
                  setPasswordForm((s) => ({ ...s, oldPassword: e.target.value }))
                }
                required
              />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="newPassword">New Password</Label>
                <Input
                  id="newPassword"
                  type={showPasswords ? "text" : "password"}
                  value={passwordForm.newPassword}
                  onChange={(e) =>
                    setPasswordForm((s) => ({ ...s, newPassword: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmNewPassword">Confirm New Password</Label>
                <Input
                  id="confirmNewPassword"
                  type={showPasswords ? "text" : "password"}
                  value={passwordForm.confirmNewPassword}
                  onChange={(e) =>
                    setPasswordForm((s) => ({
                      ...s,
                      confirmNewPassword: e.target.value,
                    }))
                  }
                  required
                />
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <Checkbox
                id="show-passwords"
                checked={showPasswords}
                onCheckedChange={(v) => setShowPasswords(Boolean(v))}
              />
              <Label htmlFor="show-passwords" className="text-sm cursor-pointer">
                Show passwords
              </Label>
            </div>
            <Button type="submit" disabled={changingPassword}>
              {changingPassword ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Updating...
                </>
              ) : (
                "Update Password"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
};

export default Profile;
