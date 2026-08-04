/* =========================================================================
   Imports
   ========================================================================= */
import React, { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Trash2, Plus, Check } from "lucide-react";
import { COUNTRY_OPTIONS } from "@/lib/country_codes";
import SectorSuggestDialog from "@/components/SectorSuggestDialog";
import { useToast } from "@/hooks/use-toast";
import { CommaNumberField } from "./CommaNumberField";
import { formatThousands, stripSeparators } from "@/lib/numberFormat";
import CommaNumberCellInput from "./CommaNUmberCellInput";

/* =========================================================================
   Types (shared across editors)
   ========================================================================= */
export type Field = { value: string | number | boolean | ""; confidence: number; reason: string };

export type Metric = {
    columns: string[]; // e.g. ["Revenue","ARR","Growth %",...]
    rows: Array<{
        year: Field;                // {value: 2023 | "", ...}
        is_projection: Field;       // {value: true | false | "" , ...}
        cells: Record<string, Field>; // key = metric name from `columns`
    }>;
};

export type MetricRow = {
    year: Field;                // {value: 2023 | "", ...}
    is_projection: Field;       // {value: true | false | "" , ...}
    cells: Record<string, Field>; // key = metric name from `columns`
};

export type CompanyInfo = {
    startup_name: Field;
    website: Field;
    country: Field;
    region: Field;
    one_liner: Field;
    startup_stage: Field;
    number_employees: Field;
    annual_revenue_usd: Field;
    is_pre_product: Field;
};

export type TeamMemberField = {
    first_name: Field;
    last_name: Field;
    email: Field;
    role: Field;          // normalized string from your whitelist (or "")
    founder: Field;       // boolean | "" (empty when unknown)
    linkedin_url: Field;  // new
};

export type RoundFields = {
    fundraising_amount: Field;
    instrument: Field;
    instrument_type: Field;
    valuation_amount: Field;
    valuation_cap: Field;
    valuation_basis: Field;
    discount_percent: Field;
};

export type FundingHistory = {
    idea_mvp: RoundFields;
    pre_seed: RoundFields;
    seed: RoundFields;
    series_a: RoundFields;
    series_b: RoundFields;
    series_c: RoundFields;
    series_d: RoundFields;
    series_e: RoundFields;
};

export type Classification = {
    sector: Field;
    sub_sector: Field;
    tags: string[];
};

export type Money = { amount: Field; currency: Field };


export type MLResult = {
    classification: Classification;
    startup_info: StartupInfo;
};

export type StartupInfo = {
    company_info: CompanyInfo;
    team: TeamMemberField[];
    terms_of_current_round: RoundFields;
    funding_history: FundingHistory;
    metrics: Metric;
};

export type SectorOption = {
    value: string; // denormalized_name
    label: string; // name
    // subSectors: Array<{ value: string; label: string }>; // denormalized_name + name
};
const toNameCase = (s: string) => {
    if (!s) return s;
    return s
        .trim()
        .split(/\s+/)
        .map((word) =>
            word
                .split(/([-'.])/g) // keep delimiters
                .map((chunk) => {
                    if (/^[-'.]$/.test(chunk)) return chunk; // delimiter
                    if (!chunk) return chunk;
                    const lower = chunk.toLowerCase();
                    // keep ALL-CAPS initials like "J.R.R." intact if already in caps & short
                    if (/^[A-Z]{1,3}$/.test(chunk)) return chunk;
                    return lower.charAt(0).toUpperCase() + lower.slice(1);
                })
                .join("")
        )
        .join(" ");
};

type LinkedInKind = "profile" | "company";

// very light slug: trims, removes leading @, squashes spaces/underscores to dashes
const toSlug = (s: string) =>
    s
        .trim()
        .replace(/^@+/, "")
        .replace(/[_\s]+/g, "-")
        .replace(/[^a-zA-Z0-9\-\.]/g, "")
        .replace(/-+/g, "-");

const normalizeHttps = (u: URL) => {
    u.protocol = "https:";
    u.hash = "";
    u.search = "";
    return u;
};

const isLinkedInHost = (host: string) =>
    /(^|\.)linkedin\.com$/i.test(host.replace(/^www\./i, ""));

/** Build a canonical LinkedIn URL from a handle or URL (handle-first). */
const buildLinkedInUrl = (input: string, kind: LinkedInKind): string | null => {
    const raw = (input || "").trim();
    if (!raw) return null;

    // 1) Looks like a handle?
    const looksHandleLike = /^@/.test(raw) || (!/[/:]/.test(raw) && !/\s*linkedin/i.test(raw));
    if (looksHandleLike) {
        const handle = toSlug(raw);
        if (!handle) return null;
        const base = kind === "profile" ? "in" : "company";
        return `https://www.linkedin.com/${base}/${handle}/`;
    }

    // 2) URL-ish input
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

        // linkedin.com/<something> → coerce by kind
        if (segments.length === 1 && segments[0]) {
            const base = kind === "profile" ? "in" : "company";
            const u = new URL(`https://www.linkedin.com/${base}/${toSlug(segments[0])}/`);
            return normalizeHttps(u).toString();
        }

        return null;
    } catch {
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

// Small helper to keep helper-text space to avoid layout shift
const HelperLine: React.FC<{ children?: React.ReactNode }> = ({ children }) => (
    <div className="min-h-[14px] leading-4">
        {children ? <p className="text-[11px] mt-1">{children}</p> : null}
    </div>
);

export type Action =
    | { type: "SET_ALL"; payload: MLResult | null }
    | { type: "SET_CLASSIFICATION"; payload: Classification }
    | { type: "SET_COMPANY_INFO"; payload: CompanyInfo }
    | { type: "SET_TEAM"; payload: TeamMemberField[] }
    | { type: "SET_TOR"; payload: RoundFields }
    | { type: "SET_FH"; payload: FundingHistory }
    | { type: "SET_METRICS"; payload: Metric };

export function reducer(state: MLResult | null, action: Action): MLResult | null {
    if (!state && action.type !== "SET_ALL") return state;
    switch (action.type) {
        case "SET_ALL": return action.payload;
        case "SET_CLASSIFICATION": return state ? { ...state, classification: action.payload } : state;
        case "SET_COMPANY_INFO": return state ? { ...state, startup_info: { ...state.startup_info, company_info: action.payload } } : state;
        case "SET_TEAM": return state ? { ...state, startup_info: { ...state.startup_info, team: action.payload } } : state;
        case "SET_TOR": return state ? { ...state, startup_info: { ...state.startup_info, terms_of_current_round: action.payload } } : state;
        case "SET_FH": return state ? { ...state, startup_info: { ...state.startup_info, funding_history: action.payload } } : state;
        case "SET_METRICS": return state ? { ...state, startup_info: { ...state.startup_info, metrics: action.payload } } : state;
        default: return state;
    }
}

/* =========================================================================
   Constants & helpers (visual status, options, utils)
   ========================================================================= */
const HIGH_CONF = 0.85 as const;
const MID_CONF = 0.3 as const;

const ROUND_KEYS = ["idea_mvp","pre_seed", "seed", "series_a", "series_b", "series_c", "series_d", "series_e"] as const;

export const TEAM_ROLE_OPTIONS = [
    "CEO", "COO", "CMO", "CRO", "CSO", "CTO", "CFO", "CHRO", "CIO", "CPO", "President", "VP", "Managing Director"
] as const;

export const ROUND_LABEL: Record<(typeof ROUND_KEYS)[number], string> = {
    idea_mvp: "Idea/MVP",
    pre_seed: "Pre Seed",
    seed: "Seed",
    series_a: "Series A",
    series_b: "Series B",
    series_c: "Series C",
    series_d: "Series D",
    series_e: "Series E",
};

export const ARR_RANGE_OPTIONS = [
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

// Upper bound exclusive: $100k → "$100k - $300k", not "0 - $100k".
export function arrBandFromNumber(n: number): (typeof ARR_RANGE_OPTIONS)[number] {
    if (!Number.isFinite(n) || n < 100_000) return "0 - $100k";
    if (n < 300_000) return "$100k - $300k";
    if (n < 1_000_000) return "$300k - $1M";
    if (n < 3_000_000) return "$1M - $3M";
    if (n < 10_000_000) return "$3M - $10M";
    if (n < 25_000_000) return "$10M - $25M";
    if (n < 50_000_000) return "$25M - $50M";
    if (n < 100_000_000) return "$50M - $100M";
    return "$100M+";
}

export const EMPLOYEE_RANGE_OPTIONS = [
    "0 - 2",
    "2 - 10",
    "10 - 30",
    "31 - 50",
    "51 - 200",
    "201 - 500",
    "501 - 1,000",
    "1,001 - 5,000",
    "5,001 - 10,000",
    "10,001+",
] as const;

/** new metric enum for datalist */
export const METRIC_TYPES = [
    "Revenue",
    "ARR",
    "Growth %",
    "Gross Margin %",
    "NRR %",
    "Churn %",
    "Retention %",
    "LTV",
    "CAC",
] as const;

const INSTRUMENT_OPTIONS = ["Equity", "Convertible Financing"] as const;
const INSTRUMENT_TYPE_OPTIONS = ["Post-Money SAFE", "Pre-Money SAFE", "Convertible Note", "KISS", "ASA"] as const;
const REVENUE_METRIC_TYPES = ["ARR", "MRR", "GAAP Revenue", "Bookings", "EBITDA"] as const;

type Status = "red" | "yellow" | "green" | "blue";

export const emptyField = (): Field => ({ value: "", confidence: 0, reason: "" });

export const emptyRound = (): RoundFields => ({
    fundraising_amount: emptyField(),
    instrument: emptyField(),
    instrument_type: emptyField(),
    valuation_amount: emptyField(),
    valuation_cap: emptyField(),
    valuation_basis: emptyField(),
    discount_percent: emptyField(),
});

export const newId = () =>
    (typeof crypto !== "undefined" && "randomUUID" in crypto)
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;


export const normalize = {
    country: (v: string) => v.toUpperCase()
};

// create an empty row for a given column set
export const emptyMetricRow = (columns: string[]): Metric["rows"][number] => ({
    year: { value: "", confidence: 0, reason: "" },
    is_projection: { value: "", confidence: 0, reason: "" },
    cells: Object.fromEntries(columns.map(c => [c, { value: "", confidence: 0, reason: "" }])) as Record<string, Field>,
});

export const emptyFundingHistory = (): FundingHistory => ({
    idea_mvp: emptyRound(),
    pre_seed: emptyRound(),
    seed: emptyRound(),
    series_a: emptyRound(),
    series_b: emptyRound(),
    series_c: emptyRound(),
    series_d: emptyRound(),
    series_e: emptyRound(),
});

export const getStatus = (f: Field): Status => {
    if (!f) return "red";
    if (f.reason === "verified") return "blue";
    if (f.value === "" || f.value === undefined || f.value === null) return "red";
    if (f.confidence >= HIGH_CONF) return "green";
    if (f.confidence >= MID_CONF) return "yellow";
    return "red";
};

export const statusBox = (s: Status) =>
    s === "blue" ? "border-blue/40/50 bg-blue/[.07]"
        : s === "green" ? "border-success/40/50 bg-success/[.07]"
            : s === "yellow" ? "border-amber/40/50 bg-amber/[.07]"
                : "border-destructive/40/50 bg-destructive/[.07]";

export const statusHint = (s: Status, f: Field) =>
    s === "red"
        ? (f.value === "" ? "Not found in deck. Please fill." : "This field needs verification")
        : s === "yellow"
            ? "This field may need verification."
            : s === "blue"
                ? (f.value === "" ? "Not found in deck. Please fill." : "Edited")
                : "";

export const statusHintClass = (s: Status) =>
    s === "blue"   ? "text-blue/85"
    : s === "green"  ? "text-success/85"
    : s === "yellow" ? "text-amber/85"
    :                  "text-destructive/85";

export const deepClone = <T,>(o: T): T =>
    typeof structuredClone === "function" ? structuredClone(o) : JSON.parse(JSON.stringify(o));

/** Mark a field user-verified on blur. */
export const verify = (f: Field) => { f.reason = "verified"; };

export const isEquity = (r?: RoundFields) => String(r?.instrument?.value ?? "") === "Equity";
export const isConvertible = (r?: RoundFields) => String(r?.instrument?.value ?? "") === "Convertible Financing";

export const isYYYY = (v: string) => /^\d{4}$/.test(v);
export const isEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

/* =========================================================================
   Composite Editors (Tags, Classification, Founders, Round, Funding History)
   ========================================================================= */

export function TextField({
    label, field, onChange, onBlur, placeholder, disabled, required
}: {
    label: string; field: Field; onChange: (v: string) => void; onBlur?: () => void; placeholder?: string; disabled?: boolean; required?: boolean;
}) {
    const s = getStatus(field);
    return (
        <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
            <Label className="text-sm font-medium">
                {label}{required && <span className="text-destructive ml-0.5">*</span>}
            </Label>
            <Input
                placeholder={placeholder}
                value={String(field.value ?? "")}
                onChange={(e) => { onChange(e.target.value); }}
                onBlur={onBlur}
                disabled={disabled}
                className="text-sm"
                aria-required={required}
            />
            {!!statusHint(s, field) && <p className={`text-[11px] ${statusHintClass(s)}`}>{statusHint(s, field)}</p>}
        </div>
    );
}

export function TextareaField({
    label,
    field,
    onChange,
    onBlur,
    rows = 2,
    required = false,
}: {
    label: string;
    field: Field;
    onChange: (v: string) => void;
    onBlur?: () => void;
    rows?: number;
    required?: boolean;
}) {
    const s = getStatus(field);
    return (
        <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
            <Label className="text-sm font-medium">
                {label}
                {required && <span className="text-destructive ml-0.5">*</span>}
            </Label>
            <Textarea
                value={String(field.value ?? "")}
                onChange={(e) => onChange(e.target.value)}
                onBlur={onBlur}
                rows={rows}
                className="text-sm"
                aria-required={required}
            />
            {!!statusHint(s, field) && (
                <p className={`text-[11px] ${statusHintClass(s)}`}>
                    {statusHint(s, field)}
                </p>
            )}
        </div>
    );
}

export function NumberField({ label, field, onChange, onBlur, min, max, step, required }: {
    label: string;
    field: Field | undefined;
    onChange: (v: number | "") => void;
    onBlur?: () => void;
    min?: number; max?: number; step?: number; required?: boolean;
}) {
    const safeField = field ?? emptyField();
    const s = getStatus(safeField);
    const toStr = (v: any) => (v === "" || v === undefined ? "" : String(v));

    const clamp = (n: number) => {
        if (min !== undefined && n < min) return min;
        if (max !== undefined && n > max) return max;
        return n;
    };

    return (
        <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
            <Label className="text-sm font-medium">
                {label}{required && <span className="text-destructive ml-0.5">*</span>}
            </Label>
            <Input
                type="number"
                inputMode="decimal"
                value={toStr(safeField.value)}
                min={min}
                max={max}
                step={step}
                onChange={(e) => {
                    const raw = e.target.value;
                    if (raw === "") { onChange(""); return; }
                    const n = Number(raw);
                    if (!Number.isNaN(n)) onChange(clamp(n));
                }}
                onBlur={onBlur}
                className="text-sm"
                aria-required={required}
            />
            {!!statusHint(s, safeField) && (
                <p className={`text-[11px] ${statusHintClass(s)}`}>{statusHint(s, safeField)}</p>
            )}
        </div>
    );
}
export function SelectField({
    label, field, options, onChange, onBlur, placeholder = "Unknown", disabled, required
}: {
    label: string;
    field: Field;
    options: string[];
    onChange: (v: string) => void;
    onBlur?: () => void;
    placeholder?: string;
    disabled?: boolean;
    required?: boolean;
}) {
    const s = getStatus(field);
    return (
        <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
            <Label className="text-sm font-medium">
                {label}{required && <span className="text-destructive ml-0.5">*</span>}
            </Label>
            <select
                className="w-full border rounded-md h-9 px-2 text-sm bg-background"
                value={String(field.value || "")}
                onChange={(e) => onChange(e.target.value)}
                onBlur={onBlur}
                disabled={disabled}
                aria-required={required}
            >
                <option value="">{placeholder}</option>
                {options.map(opt => <option key={opt} value={opt}>{opt}</option>)}
            </select>
            {!!statusHint(s, field) && <p className={`text-[11px] ${statusHintClass(s)}`}>{statusHint(s, field)}</p>}
        </div>
    );
}

export function BooleanField({
    label, field, onChange, onBlur, required
}: {
    label: string; field: Field; onChange: (v: boolean | "") => void; onBlur?: () => void; required?: boolean;
}) {
    const s = getStatus(field);
    return (
        <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
            <Label className="text-sm font-medium">
                {label}{required && <span className="text-destructive ml-0.5">*</span>}
            </Label>
            <select
                className="w-full border rounded-md h-9 px-2 text-sm bg-background"
                value={field.value === "" ? "" : field.value ? "true" : "false"}
                onChange={(e) => {
                    const v = e.target.value;
                    onChange(v === "" ? "" : v === "true");
                }}
                onBlur={onBlur}
                aria-required={required}
            >
                <option value="">Unknown</option>
                <option value="true">True</option>
                <option value="false">False</option>
            </select>
            {!!statusHint(s, field) && <p className={`text-[11px] ${statusHintClass(s)}`}>{statusHint(s, field)}</p>}
        </div>
    );
}
export function TagsInput({
    value,
    onChange,
    placeholder = "Type a tag and press Enter",
}: {
    value: string[];
    onChange: (tags: string[]) => void;
    placeholder?: string;
}) {
    const [draft, setDraft] = useState("");

    const add = (raw: string) => {
        const t = raw.trim();
        if (!t) return;
        if (value.some((v) => v.toLowerCase() === t.toLowerCase())) {
            setDraft("");
            return;
        }
        onChange([...value, t]);
        setDraft("");
    };

    const removeAt = (i: number) => onChange(value.filter((_, idx) => idx !== i));

    return (
        <div className="p-3 border rounded-lg">
            <div className="flex flex-wrap gap-2 mb-2">
                {value.map((t, i) => (
                    <Badge key={`${t}-${i}`} variant="secondary" className="gap-1">
                        {t}
                        <button
                            type="button"
                            aria-label={`Remove ${t}`}
                            className="ml-1 -mr-1 opacity-60 hover:opacity-100"
                            onClick={() => removeAt(i)}
                        >
                            ×
                        </button>
                    </Badge>
                ))}
            </div>

            <Input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onBlur={() => add(draft)}
                onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                        e.preventDefault();
                        add(draft);
                    } else if (e.key === "Backspace" && draft === "" && value.length) {
                        removeAt(value.length - 1);
                    }
                }}
                placeholder={placeholder}
            />
            <p className="text-[11px] text-muted-foreground mt-1">Aim for 4–6 tags.</p>
        </div>
    );
}
export function ClassificationEditor({
    data,
    onChange,
    sectors,
    pitchDeckId,              //  we’ll pass deckId from the page
}: {
    data: Classification;
    onChange: (next: Classification) => void;
    sectors?: SectorOption[];
    pitchDeckId?: string | null;
}) {
    const { toast } = useToast();
    const sectorOptions = sectors ?? [];
    const selectedSector = sectorOptions.find(s => s.value === data.sector.value);

    const [suggestOpen, setSuggestOpen] = React.useState(false);

    const setSector = (v: string) => {
        const next = deepClone(data);
        next.sector.value = v; // store denormalized
        if (next.sector.reason !== "verified") next.sector.reason = "user_editing";
        next.sub_sector.value = ""; // reset sub-sector on sector change
        onChange(next);
    };

    const onMappedFromDialog = (sector: { denormalized_name: string; name: string }) => {
        const next = deepClone(data);
        next.sector.value = sector.denormalized_name;
        next.sector.reason = "mapped_from_ml_suggestion";
        next.sector.confidence = Math.max(Number(next.sector.confidence || 0), 0.9);
        next.sub_sector.value = "";
        onChange(next);
    };

    const sectorStatus = getStatus(data.sector);
    const subStatus = getStatus(data.sub_sector);

    return (
        <section className="space-y-4">
            <h3 className="text-lg font-semibold">Classification</h3>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className={`p-3 border rounded-lg ${statusBox(sectorStatus)}`}>
                    <Label className="text-sm font-medium">Sector</Label>

                    <div className="flex gap-2 mt-2">
                        <select
                            className="w-full border rounded-md h-9 px-2 text-sm bg-background"
                            value={String(data.sector.value || "")}
                            onChange={(e) => setSector(e.target.value)}
                            onBlur={() => {
                                const next = deepClone(data);
                                verify(next.sector);
                                onChange(next);
                            }}
                        >
                            <option value="">Unknown</option>
                            {sectorOptions.map(s => <option key={s.value} value={s.value}>{s.label}</option>)}
                        </select>

                        {/* Suggestion entry-point */}
                        <Button type="button" variant="outline" className="shrink-0"
                            onClick={() => setSuggestOpen(true)}>
                            Suggest
                        </Button>
                    </div>

                    {!!statusHint(sectorStatus, data.sector) && (
                        <p className={`text-[11px] ${statusHintClass(sectorStatus)} mt-2`}>
                            {statusHint(sectorStatus, data.sector)}
                        </p>
                    )}

                    {/* UX copy for what will happen */}
                    <p className="text-[11px] text-muted-foreground mt-2">
                        Don’t see your sector? Click <span className="font-medium">Suggest</span>. If it already exists, we’ll map you to it.
                        If it’s inappropriate, the system will ask you to choose a valid sector. Otherwise, your suggestion goes to our team for review.
                    </p>
                </div>

                {/* (Sub-sector UI currently disabled in your code) */}
                {/* ... */}

                <div className="lg:col-span-2">
                    <Label className="text-sm font-medium">Tags</Label>
                    <TagsInput
                        value={data.tags}
                        onChange={(tags) => {
                            const next = deepClone(data);
                            next.tags = tags;
                            onChange(next);
                        }}
                    />
                </div>
            </div>

            {/* Dialog */}
            <SectorSuggestDialog
                open={suggestOpen}
                onOpenChange={setSuggestOpen}
                pitchDeckId={pitchDeckId}
                onMapped={onMappedFromDialog}
            />
        </section>
    );
}


export function TeamEditor({
    team,
    onChange,
}: {
    team: TeamMemberField[];
    onChange: (next: TeamMemberField[]) => void;
}) {
    // local UI state for LinkedIn preview/errors per row index
    const [linkedInPreview, setLinkedInPreview] = useState<Record<number, string | undefined>>({});
    const [linkedInError, setLinkedInError] = useState<Record<number, string | undefined>>({});

    const addMember = () => {
        const next = deepClone(team);
        next.push({
            first_name: { value: "", confidence: 0, reason: "" },
            last_name: { value: "", confidence: 0, reason: "" },
            email: { value: "", confidence: 0, reason: "" },
            role: { value: "", confidence: 0, reason: "" },
            founder: { value: "", confidence: 0, reason: "" }, // boolean | ""
            linkedin_url: { value: "", confidence: 0, reason: "" },
        });
        onChange(next);
    };

    const removeMember = (idx: number) => {
        const next = deepClone(team);
        next.splice(idx, 1);
        onChange(next);
        // clean local states for stable indices
        setLinkedInPreview((p) => {
            const n = { ...p };
            delete n[idx];
            return n;
        });
        setLinkedInError((p) => {
            const n = { ...p };
            delete n[idx];
            return n;
        });
    };

    const set = (idx: number, key: keyof TeamMemberField, updater: (f: Field) => void) => {
        const next = deepClone(team);
        updater(next[idx][key]);
        onChange(next);
    };

    // compose: format name + run your existing verify()
    const formatNameAndVerify = (x: Field) => {
        const v = String(x.value ?? "");
        x.value = toNameCase(v);
        // @ts-ignore - verify exists in your codebase and takes Field
        verify(x);
    };

    return (
        <section className="space-y-4">
            <h3 className="text-lg font-semibold">Team</h3>

            {(team ?? []).length === 0 && (
                <div className="text-sm text-muted-foreground">No team members detected.</div>
            )}

            {(team ?? []).map((m, idx) => (
                <div key={idx} className="border rounded-lg p-4 space-y-3">
                    <div className="flex justify-between items-center">
                        <div className="font-medium text-sm">Member #{idx + 1}</div>
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => removeMember(idx)}
                            className="text-destructive hover:text-destructive"
                        >
                            <Trash2 className="h-4 w-4 mr-1" /> Remove
                        </Button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* First name — keep logic, add auto-format onBlur */}
                        <TextField
                            label="First name"
                            field={m.first_name}
                            onChange={(v) =>
                                set(idx, "first_name", (x) => {
                                    x.value = v;
                                    if (x.reason !== "verified") x.reason = "user_editing";
                                })
                            }
                            onBlur={() => set(idx, "first_name", formatNameAndVerify)}
                            required
                        />

                        {/* Last name — keep logic, add auto-format onBlur */}
                        <TextField
                            label="Last name"
                            field={m.last_name}
                            onChange={(v) =>
                                set(idx, "last_name", (x) => {
                                    x.value = v;
                                    if (x.reason !== "verified") x.reason = "user_editing";
                                })
                            }
                            onBlur={() => set(idx, "last_name", formatNameAndVerify)}
                            required
                        />

                        {/* Email — unchanged logic, but reserve helper space to stop layout shift */}
                        <div className="col-span-1">
                            <TextField
                                label="Email"
                                field={m.email}
                                onChange={(v) =>
                                    set(idx, "email", (x) => {
                                        x.value = v;
                                        if (x.reason !== "verified") x.reason = "user_editing";
                                    })
                                }
                                onBlur={() => set(idx, "email", verify)}
                            />
                            <HelperLine>
                                {String(m.email.value || "") !== "" && !isEmail(String(m.email.value)) ? (
                                    <span className="text-destructive">Please enter a valid email address.</span>
                                ) : null}
                            </HelperLine>
                        </div>

                        <SelectField
                            label="Role"
                            field={m.role}
                            options={["", ...TEAM_ROLE_OPTIONS] as unknown as string[]}
                            onChange={(v) =>
                                set(idx, "role", (x) => {
                                    x.value = v;
                                    if (x.reason !== "verified") x.reason = "user_editing";
                                })
                            }
                            onBlur={() => set(idx, "role", verify)}
                            placeholder="Unknown"
                        />

                        <SelectField
                            label="Founder?"
                            field={{
                                ...m.founder,
                                value: m.founder.value ? "Yes" : "No",
                            }}
                            options={["Yes", "No"]}
                            onChange={(v) =>
                                set(idx, "founder", (x) => {
                                    x.value = v === "Yes";
                                    if (x.reason !== "verified") x.reason = "user_editing";
                                })
                            }
                            onBlur={() => set(idx, "founder", verify)}
                        />

                        {/* LinkedIn URL — handle or URL, with live preview + validation; canonicalize onBlur */}
                        <div className="col-span-1">
                            <TextField
                                label="LinkedIn URL"
                                field={m.linkedin_url}
                                onChange={(v) => {
                                    // keep your original field updates
                                    set(idx, "linkedin_url", (x) => {
                                        x.value = v;
                                        if (x.reason !== "verified") x.reason = "user_editing";
                                    });
                                    // live-preview (no forcing yet)
                                    const maybe = buildLinkedInUrl(v, "profile");
                                    setLinkedInPreview((p) => ({ ...p, [idx]: maybe || undefined }));
                                    // clear error while editing
                                    setLinkedInError((p) => ({ ...p, [idx]: undefined }));
                                }}
                                onBlur={() => {
                                    const raw = String(m.linkedin_url.value || "");
                                    let maybe = buildLinkedInUrl(raw, "profile");
                                    // fallback to live preview if present
                                    if (!maybe && linkedInPreview[idx]) maybe = linkedInPreview[idx];

                                    if (maybe && isValidLinkedInUrl(maybe, "profile")) {
                                        set(idx, "linkedin_url", (x) => {
                                            x.value = maybe!;
                                            if (x.reason !== "verified") x.reason = "user_editing";
                                            verify(x);
                                        });
                                        setLinkedInError((p) => ({ ...p, [idx]: undefined }));
                                        setLinkedInPreview((p) => ({ ...p, [idx]: undefined }));
                                    } else {
                                        setLinkedInError((p) => ({
                                            ...p,
                                            [idx]:
                                                "Enter a LinkedIn profile (e.g. https://www.linkedin.com/in/handle/).",
                                        }));
                                    }
                                }}
                                placeholder="@jane-doe or linkedin.com/in/jane-doe"
                            />
                            <HelperLine>
                                {!linkedInError[idx] && linkedInPreview[idx] ? (
                                    <span className="text-muted-foreground">
                                        We’ll use: <span className="font-medium">{linkedInPreview[idx]}</span>
                                    </span>
                                ) : linkedInError[idx] ? (
                                    <span className="text-destructive">{linkedInError[idx]}</span>
                                ) : null}
                            </HelperLine>
                        </div>
                    </div>
                </div>
            ))}

            <Button type="button" variant="outline" onClick={addMember} className="mt-2">
                <Plus className="mr-2 h-4 w-4" /> Add Team Member
            </Button>
        </section>
    );
}


export function RoundEditor({
    title,
    data,
    onChange,
    showStageSelector,
    stageValue,
    onStageChange,
    isCurrent = false,
    currency = 'USD',
}: {
    title: string;
    data: RoundFields;
    onChange: (next: RoundFields) => void;
    /** When rendering the "current round" row we may let user choose a stage if unknown */
    showStageSelector?: boolean;
    stageValue?: string; // one of ROUND_LABEL values or ""
    onStageChange?: (label: string) => void;
    isCurrent?: boolean;
    currency?: string;
}) {
    const set = (key: keyof RoundFields, updater: (f: Field) => void) => {
        const next = deepClone(data);
        updater(next[key]);
        onChange(next);
    };

    const instrumentStatus = getStatus(data.instrument);

    return (
        <section className="space-y-4">
            <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">{title}</h3>
                {showStageSelector && (
                    <div className="flex items-center gap-2">
                        <Label className="text-sm">Stage</Label>
                        <select
                            className="border rounded-md h-9 px-2 text-sm bg-background"
                            value={stageValue || ""}
                            onChange={(e) => onStageChange?.(e.target.value)}
                        >
                            <option value="">Select stage…</option>
                            {Object.values(ROUND_LABEL).map(lbl => (
                                <option key={lbl} value={lbl}>{lbl}</option>
                            ))}
                        </select>
                    </div>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <CommaNumberField
                    label={`Amount (${currency})`}
                    field={data.fundraising_amount}
                    onChange={(v) => set("fundraising_amount", (x) => { x.value = v; if (x.reason !== "verified") x.reason = "user_editing"; })}
                    onBlur={() => set("fundraising_amount", verify)}
                    min={0}
                    required={isCurrent}
                />

                <SelectField
                    label="Instrument"
                    field={data.instrument}
                    options={[...INSTRUMENT_OPTIONS]}
                    onChange={(v) => {
                        // Build ONE draft, set instrument, clear opposite-only fields, then onChange once.
                        const next = deepClone(data);
                        next.instrument.value = v;
                        if (next.instrument.reason !== "verified") next.instrument.reason = "user_editing";

                        if (v === "Equity") {
                            // hide/clear convertible-only fields
                            next.instrument_type.value = "";
                            next.valuation_cap.value = "";
                            next.discount_percent.value = "";
                        } else if (v === "Convertible Financing") {
                            // hide/clear equity-only fields
                            next.valuation_amount.value = "";
                            next.valuation_basis.value = "";
                        }
                        onChange(next);
                    }}
                    onBlur={() => {
                        const next = deepClone(data);
                        verify(next.instrument);
                        onChange(next);
                    }}
                    required={isCurrent}
                />


                {/* Equity-only: valuation_basis */}
                {isEquity(data) && (
                    <SelectField
                        label="Valuation Basis"
                        field={data.valuation_basis}
                        options={["Pre-money", "Post-money"]}
                        onChange={(v) => set("valuation_basis", (x) => { x.value = v; if (x.reason !== "verified") x.reason = "user_editing"; })}
                        onBlur={() => set("valuation_basis", verify)}
                    />
                )}

                {/* Equity-only: valuation_amount */}
                {isEquity(data) && (
                    <CommaNumberField
                        label={`Valuation (${currency})`}
                        field={data.valuation_amount}
                        onChange={(v) => set("valuation_amount", (x) => { x.value = v; if (x.reason !== "verified") x.reason = "user_editing"; })}
                        onBlur={() => set("valuation_amount", verify)}
                        min={0}
                    />
                )}



                {/* Convertible-only: instrument_type */}
                {isConvertible(data) && (
                    <SelectField
                        label="Instrument Type"
                        field={data.instrument_type}
                        options={[...INSTRUMENT_TYPE_OPTIONS]}
                        onChange={(v) => set("instrument_type", (x) => { x.value = v; if (x.reason !== "verified") x.reason = "user_editing"; })}
                        onBlur={() => set("instrument_type", verify)}
                        required={isCurrent}
                    />
                )}

                {/* Convertible-only: valuation_cap */}
                {isConvertible(data) && (
                    <CommaNumberField
                        label={`Valuation Cap (${currency})`}
                        field={data.valuation_cap}
                        onChange={(v) => set("valuation_cap", (x) => { x.value = v; if (x.reason !== "verified") x.reason = "user_editing"; })}
                        onBlur={() => set("valuation_cap", verify)}
                        min={0}
                    />
                )}

                {/* Convertible-only: discount_percent */}
                {isConvertible(data) && (
                    <NumberField
                        label="Discount (%)"
                        field={data.discount_percent}
                        onChange={(v) => set("discount_percent", (x) => { x.value = v; if (x.reason !== "verified") x.reason = "user_editing"; })}
                        onBlur={() => set("discount_percent", verify)}
                        min={0}
                        max={100}
                        step={1}
                    />
                )}
            </div>

            {!!statusHint(instrumentStatus, data.instrument) && (
                <p className={`text-[11px] ${statusHintClass(instrumentStatus)}`}>{statusHint(instrumentStatus, data.instrument)}</p>
            )}
        </section>
    );
}

export function FundingHistoryEditor({
    data,
    terms,
    stageLabelFromCompany,
    onChangeFundingHistory,
    onChangeTerms,
    onChangeStageLabel,
    currency = 'USD',
}: {
    data: FundingHistory;
    terms: RoundFields;
    /** This is the display label (e.g., "Seed"). May be "" when unknown. */
    stageLabelFromCompany: string;
    onChangeFundingHistory: (next: FundingHistory) => void;
    onChangeTerms: (next: RoundFields) => void;
    onChangeStageLabel: (label: string) => void;
    currency?: string;
}) {


    // user-chosen visibility for empty rounds (aside from current)
    const [visible, setVisible] = useState<Partial<Record<(typeof ROUND_KEYS)[number], boolean>>>({});

    useEffect(() => {
        if (!stageLabelFromCompany) return;

        // Map "Seed" -> "seed", "Series A" -> "series_a", etc.
        const LABEL_TO_KEY: Record<string, (typeof ROUND_KEYS)[number]> =
            Object.fromEntries(Object.entries(ROUND_LABEL).map(([k, v]) => [v, k])) as any;

        const currentKey = LABEL_TO_KEY[stageLabelFromCompany];
        if (!currentKey) return;

        const curIdx = ROUND_KEYS.indexOf(currentKey);
        if (curIdx < 0) return;

        // 1) Ensure all *prior* rounds are visible (placeholders shown)
        setVisible(prev => {
            const next = { ...prev } as Partial<Record<(typeof ROUND_KEYS)[number], boolean>>;
            for (let i = 0; i < curIdx; i++) next[ROUND_KEYS[i]] = true;   // earlier → visible
            next[currentKey] = false;                                       // current → HIDE ✅
            for (let i = curIdx + 1; i < ROUND_KEYS.length; i++) next[ROUND_KEYS[i]] = false; // later → hide
            return next;
        });

        // 2) Clear (remove) all *later* rounds when stage moves down
        //    e.g., if we move back to "seed", wipe "series_a+", so they aren’t sent back.
        const nextFH = deepClone(data);
        let changed = false;

        // hide/clear > current
        for (let i = curIdx + 1; i < ROUND_KEYS.length; i++) {
            const rk = ROUND_KEYS[i];
            if (roundHasAnyNew(nextFH[rk])) {
                nextFH[rk] = emptyRoundNew();       // wipe values so payload won’t include these
                changed = true;
            }
        }

        if (changed) {
            onChangeFundingHistory(nextFH);
        }
    }, [stageLabelFromCompany]); // eslint-disable-line react-hooks/exhaustive-deps

    function setRound<K extends keyof FundingHistory>(rk: K, nextRound: RoundFields) {
        const next = deepClone(data);
        next[rk] = nextRound;
        onChangeFundingHistory(next);
    }


    const addRound = (stageKey: (typeof ROUND_KEYS)[number]) => {
        const hasAny = roundHasAnyNew(data[stageKey]);
        if (!hasAny) {
            const next = deepClone(data);
            next[stageKey] = emptyRoundNew();
            onChangeFundingHistory(next);
        }
        setVisible(v => ({ ...v, [stageKey]: true }));
    };

    const removeRound = (stageKey: (typeof ROUND_KEYS)[number]) => {
        const next = deepClone(data);
        next[stageKey] = emptyRoundNew();
        onChangeFundingHistory(next);
        setVisible(v => ({ ...v, [stageKey]: false }));
    };

    // Helpers adapted to new RoundFields
    function emptyRoundNew(): RoundFields {
        return {
            fundraising_amount: { value: "", confidence: 0, reason: "" },
            instrument: { value: "", confidence: 0, reason: "" },
            instrument_type: { value: "", confidence: 0, reason: "" },
            valuation_amount: { value: "", confidence: 0, reason: "" },
            valuation_cap: { value: "", confidence: 0, reason: "" },
            valuation_basis: { value: "", confidence: 0, reason: "" },
            discount_percent: { value: "", confidence: 0, reason: "" },
        };
    }
    function roundHasAnyNew(r: RoundFields) {
        return !!(
            r?.fundraising_amount?.value !== "" ||
            r?.instrument?.value !== "" ||
            r?.instrument_type?.value !== "" ||
            r?.valuation_amount?.value !== "" ||
            r?.valuation_cap?.value !== "" ||
            r?.valuation_basis?.value !== "" ||
            r?.discount_percent?.value !== ""
        );
    }

    // Current round title
    const currentTitle = `Current Round${stageLabelFromCompany ? ` – ${stageLabelFromCompany}` : ""}`;

    const LABEL_TO_KEY = useMemo(() => {
        return Object.fromEntries(
            Object.entries(ROUND_LABEL).map(([k, v]) => [v, k])
        ) as Record<string, (typeof ROUND_KEYS)[number]>;
    }, []);

    // Display order: newest (rightmost in ROUND_KEYS) 
    const ROUND_KEYS_DESC = useMemo(
    () => [...ROUND_KEYS].reverse(),
    []
    );


    const currentRoundKey = LABEL_TO_KEY[stageLabelFromCompany || ""];

    return (
        <section className="space-y-6">
            <div className="flex items-center justify-between">
                <h3 className="text-lg font-semibold">Funding</h3>
                <div className="flex gap-2">
                    <select
                        id="add-round-stage"
                        className="border rounded-md h-9 px-2 text-sm bg-background"
                        defaultValue=""
                        onChange={(e) => {
                            const k = e.target.value as (typeof ROUND_KEYS)[number] | "";
                            if (k) { addRound(k); e.currentTarget.value = ""; }
                        }}
                    >
                        <option value="">Add Historical Round…</option>
                        {ROUND_KEYS_DESC.map((rk) => (
                            <option
                                key={rk}
                                value={rk}
                                disabled={
                                    roundHasAnyNew(data[rk]) ||
                                    !!visible[rk] ||
                                    (!!currentRoundKey && rk === currentRoundKey) // ← block current stage
                                }
                            >
                                {ROUND_LABEL[rk]}
                            </option>
                        ))}
                    </select>
                </div>
            </div>

            {/* --- Current Round (from terms + stage) --- */}
            <div className="border rounded-lg p-4">
                <RoundEditor
                    title={currentTitle}
                    data={terms}
                    onChange={onChangeTerms}
                    showStageSelector={!stageLabelFromCompany}
                    stageValue={stageLabelFromCompany || ""}
                    onStageChange={onChangeStageLabel}
                    isCurrent={true}
                    currency={currency}
                />
            </div>

            {/* --- Historical rounds --- */}
            <div className="space-y-4">
                {ROUND_KEYS_DESC.map((rk) => {
                    const round = data[rk];
                    const shouldShow = roundHasAnyNew(round) || !!visible[rk];
                    if (!shouldShow) return null;

                    return (
                        <div key={rk} className="border rounded-lg p-4">
                            <div className="flex items-center justify-between mb-2">
                                <div className="font-medium">{ROUND_LABEL[rk]}</div>
                                <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    className="text-destructive hover:text-destructive"
                                    onClick={() => removeRound(rk)}
                                >
                                    <Trash2 className="h-4 w-4 mr-1" /> Remove round
                                </Button>
                            </div>
                            <RoundEditor title="" data={round} isCurrent={false} onChange={(next) => setRound(rk, next)} currency={currency} />
                        </div>
                    );
                })}
            </div>
        </section>
    );
}
function YearSelect({
    label, field, onChange, onBlur, yearsBack = 25, yearsForward = 8
}: {
    label: string; field: Field; onChange: (v: string) => void; onBlur?: () => void; yearsBack?: number; yearsForward?: number;
}) {
    const s = getStatus(field);
    const now = new Date().getFullYear();
    const years = Array.from({ length: yearsBack + yearsForward + 1 }, (_, i) => String(now + yearsForward - i));

    return (
        <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
            <Label className="text-sm font-medium">{label}</Label>
            <select
                className="w-full border rounded-md h-9 px-2 text-sm bg-background"
                value={String(field.value || "")}
                onChange={(e) => onChange(e.target.value)}
                onBlur={onBlur}
            >
                <option value="">Select year…</option>
                {years.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
            {!!statusHint(s, field) && <p className={`text-[11px] ${statusHintClass(s)}`}>{statusHint(s, field)}</p>}
        </div>
    );
}

function MonthSelect({
    label, field, onChange, onBlur
}: {
    label: string; field: Field; onChange: (v: string) => void; onBlur?: () => void;
}) {
    const s = getStatus(field);
    const months = ["", ...Array.from({ length: 12 }, (_, i) => String(i + 1))]; // "" allowed

    return (
        <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
            <Label className="text-sm font-medium">{label}</Label>
            <select
                className="w-full border rounded-md h-9 px-2 text-sm bg-background"
                value={String(field.value || "")}
                onChange={(e) => onChange(e.target.value)}
                onBlur={onBlur}
            >
                <option value="">—</option>
                {months.slice(1).map(m => <option key={m} value={m}>{m}</option>)}
            </select>
            {!!statusHint(s, field) && <p className={`text-[11px] ${statusHintClass(s)}`}>{statusHint(s, field)}</p>}
        </div>
    );
}


type Density = "compact" | "cozy" | "comfortable";


const labelPad = "px-3 py-2";



// MetricsTableEditor.tsx

export function PercentCellEditor({
  value, allowGt100, forceTwoDp, onCommit,
}: {
  value: number | null;
  allowGt100?: boolean;
  forceTwoDp?: boolean;
  onCommit: (v: number | null) => void;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const first = useRef(true);
  useEffect(() => { if (first.current) { setText(value == null ? "" : String(value)); first.current = false; } }, [value]);

  const commit = () => {
    if (text.trim() === "") return onCommit(null);
    let n = Number(text);
    if (Number.isNaN(n)) n = 0;
    if (!allowGt100) n = Math.max(0, Math.min(100, n));
    if (forceTwoDp) n = Number(n.toFixed(2));
    onCommit(n);
  };

  return (
    <div className="relative">
      <Input
        inputMode="decimal"
        className="h-8 text-center pr-6 bg-background text-foreground"
        value={text}
        onChange={(e) => { const r = e.target.value; if (/^\d*(?:\.\d*)?$/.test(r)) setText(r); }}
        onBlur={commit}
        onKeyDown={(e)=>{ if(e.key==="Enter") e.currentTarget.blur(); if(e.key==="Escape"){ setText(value==null?"":String(value)); e.currentTarget.blur(); }}}
        placeholder=""
      />
      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground">%</span>
    </div>
  );
}

export function NumberCellEditor({
  value, decimals, onCommit,
}: {
  value: number | null;
  decimals?: number;     // e.g. 2 forces "xx.yy" on blur
  onCommit: (v: number | null) => void;
}) {
  const [text, setText] = useState(value == null ? "" : String(value));
  const first = useRef(true);
  useEffect(() => { if (first.current) { setText(value == null ? "" : String(value)); first.current = false; } }, [value]);

  const commit = () => {
    if (text.trim() === "") return onCommit(null);
    let n = Number(text);
    if (Number.isNaN(n)) n = 0;
    if (typeof decimals === "number") n = Number(n.toFixed(decimals));
    onCommit(n);
  };

  return (
    <Input
      inputMode="decimal"
      className="h-8 w-full text-center bg-background text-foreground"
      value={text}
      onChange={(e)=>{ const r=e.target.value; if(/^-?\d*(?:\.\d*)?$/.test(r)) setText(r); }}
      onBlur={commit}
      onKeyDown={(e)=>{ if(e.key==="Enter") e.currentTarget.blur(); if(e.key==="Escape"){ setText(value==null?"":String(value)); e.currentTarget.blur(); }}}
      placeholder=""
    />
  );
}

// ---- Metric types assumed from your codebase


// external helpers assumed to exist in your filebase
// Abbreviated USD with K / MN / BN + optional 2dp
export const fmtCurrencyAbbrev = (n: number, twoDp = false) => {
  const abs = Math.abs(n);
  let unit = "", div = 1;
  if (abs >= 1_000_000_000) { unit = " BN"; div = 1_000_000_000; }
  else if (abs >= 1_000_000) { unit = " MN"; div = 1_000_000; }
  else if (abs >= 1_000) { unit = "K"; div = 1_000; }
  const nf = new Intl.NumberFormat(undefined, {
    style: "currency", currency: "USD",
    minimumFractionDigits: twoDp ? 2 : 0,
    maximumFractionDigits: twoDp ? 2 : 1,
  });
  return nf.format(n / div) + unit;
};

export const fmtPercent = (n: number, twoDp = false) =>
  `${new Intl.NumberFormat(undefined, {
    minimumFractionDigits: twoDp ? 2 : 0,
    maximumFractionDigits: twoDp ? 2 : 2,
  }).format(n)}%`;


// Money + % columns
const MONEY_COLS = new Set(["Revenue", "ARR", "LTV", "CAC"]);
const PCT_COLS = new Set(["Growth %", "Gross Margin %", "NRR %", "Churn %", "Retention %"]);

// % that may exceed 100
const PCT_ALLOW_GT_100 = new Set(["Growth %", "NRR %"]);

// % that must show two decimals (client asked that Gross Margin % should not be a round number)
const FORCE_2DP_PERCENT = new Set(["Gross Margin %"]);

// Money that must show two decimals
const FORCE_2DP_MONEY = new Set(["ARR", "LTV", "CAC"]);

// Current year becomes "Actual" starting July (1 = Jan)
const CURRENT_YEAR_ACTUAL_MONTH = 7;
const currentYearIsActual = (now: Date) => now.getMonth() + 1 >= CURRENT_YEAR_ACTUAL_MONTH;

const FIRST_COL_WIDTH = 180;
const YEAR_COL_MIN_W = 140;
const cellPad = "px-3 py-1.5";
const headerPad = "px-3 py-2";
const textSize = "text-sm";

// Light numeric parser for money cells (keeps nulls)
const toNumberOrNull = (v: unknown): number | null => {
  if (v === "" || v == null) return null;
  if (typeof v === "number" && Number.isFinite(v)) return v;
  const s = String(v);
  const cleaned = stripSeparators(s).replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === "." || cleaned === "-.") return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
};

// Labels
const CURRENCY_SYMBOL: Record<string, string> = {
  USD: '$', EUR: '€', GBP: '£', JPY: '¥',
  CAD: 'C$', AUD: 'A$', CHF: 'CHF',
  INR: '₹', SGD: 'S$',
};
const DISPLAY_MONEY_LABEL = (label: string, currency = 'USD') =>
  MONEY_COLS.has(label)
    ? `${label} (${currency} ${CURRENCY_SYMBOL[currency] ?? currency})`
    : label;

/* -------------------------------- Component -------------------------------- */

export function MetricsTableEditor({
  table,
  onChange,
  currency = 'USD',
}: {
  table: Metric | undefined;
  onChange: (next: Metric) => void;
  currency?: string;
}) {
  const rows = useMemo(() => table?.rows ?? [], [table?.rows]);
  const columns = useMemo(() => table?.columns ?? [], [table?.columns]);

  const now = new Date();
  const NOW_YEAR = now.getFullYear();

  // Core five years are "protected" from deletion
  const CORE_YEARS = useMemo(
    () => new Set([NOW_YEAR - 2, NOW_YEAR - 1, NOW_YEAR, NOW_YEAR + 1, NOW_YEAR + 2].map(String)),
    [NOW_YEAR]
  );
  const isProtectedCol = (r: MetricRow) => CORE_YEARS.has(String(r?.year?.value ?? ""));

  // Years list for Add Column (descending)
  const allYears = useMemo(
    () => Array.from({ length: 25 + 8 + 1 }, (_, i) => String(NOW_YEAR + 8 - i)),
    [NOW_YEAR]
  );
  const usedYears = useMemo(
    () => new Set(rows.map((r) => String(r.year.value)).filter(Boolean)),
    [rows]
  );
  const availableYears = useMemo(
    () => allYears.filter((y) => !usedYears.has(y)),
    [allYears, usedYears]
  );

  // Default selection = next after max existing (or first available)
  const nextAfterMax = useMemo(() => {
    const nums = rows.map((r) => Number(r.year.value)).filter(Number.isFinite) as number[];
    const max = nums.length ? Math.max(...nums) : NOW_YEAR;
    const candidate = String(max + 1);
    return availableYears.includes(candidate) ? candidate : availableYears[0] ?? "";
  }, [rows, availableYears, NOW_YEAR]);

  const [newYear, setNewYear] = useState<string>(nextAfterMax);
  useEffect(() => setNewYear(nextAfterMax), [nextAfterMax]);

  /* ----------------------- Keep 5 anchor years present ---------------------- */
  useEffect(() => {
    if (!table || !columns.length) return;
    const want = [NOW_YEAR - 2, NOW_YEAR - 1, NOW_YEAR, NOW_YEAR + 1, NOW_YEAR + 2];
    const have = new Set(rows.map((r) => Number(r.year.value)));
    const missing = want.filter((y) => !have.has(y));
    if (!missing.length) return;

    const next = deepClone(table);
    const currIsActual = currentYearIsActual(now);
    missing.forEach((y) => {
      const row = emptyMetricRow(columns);
      row.year.value = String(y);
      row.year.reason = "autofill_range";
      row.is_projection.value = y < NOW_YEAR ? false : y > NOW_YEAR ? true : !currIsActual;
      row.is_projection.reason = "autofill_range";
      next.rows.push(row);
    });
    next.rows.sort((a, b) => Number(a.year.value) - Number(b.year.value));
    onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [table, columns.length, rows.length, NOW_YEAR]);

  /* ------------------------ Auto align Actual/Projected --------------------- */
  useEffect(() => {
    if (!table) return;
    const next = deepClone(table);
    const currIsActual = currentYearIsActual(now);
    let changed = false;

    next.rows.forEach((r) => {
      const y = Number(r.year.value);
      if (!Number.isFinite(y)) return;
      if (y < NOW_YEAR && r.is_projection.value !== false) {
        r.is_projection.value = false;
        r.is_projection.reason = "auto_past_actual";
        changed = true;
      } else if (y > NOW_YEAR && r.is_projection.value !== true) {
        r.is_projection.value = true;
        r.is_projection.reason = "auto_future_projected";
        changed = true;
      } else if (y === NOW_YEAR) {
        const shouldProj = !currIsActual;
        if (r.is_projection.value !== shouldProj) {
          r.is_projection.value = shouldProj;
          r.is_projection.reason = "auto_current_rule";
          changed = true;
        }
      }
    });

    if (changed) onChange(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, NOW_YEAR]);

  /* -------------------- Year header drafts (caret-safe) --------------------- */
  // Keep local year text so typing doesn't trigger resort/sync until blur.
  const [yearDraft, setYearDraft] = useState<Record<number, string>>({});
  useEffect(() => {
    const init: Record<number, string> = {};
    rows.forEach((r, i) => (init[i] = String(r.year.value ?? "")));
    setYearDraft(init);
  }, [rows]);

  const commitYear = (colIdx: number) => {
    if (!table) return;
    const draftVal = (yearDraft[colIdx] ?? "").trim();
    const next = deepClone(table);
    const prev = String(next.rows[colIdx].year.value ?? "");

    // Empty → keep empty (no duplicate check)
    if (draftVal === "") {
      next.rows[colIdx].year.value = "";
      next.rows[colIdx].year.reason = "user_editing";
      onChange(next);
      return;
    }

    // Duplicate check
    const dup = next.rows.some((r, i) => i !== colIdx && String(r.year.value ?? "") === draftVal);
    if (dup) {
      // revert local + no change in table
      setYearDraft((d) => ({ ...d, [colIdx]: prev }));
      return;
    }

    // Commit year + align projection
    next.rows[colIdx].year.value = draftVal;
    next.rows[colIdx].year.reason = "user_editing";
    const y = Number(draftVal);
    if (Number.isFinite(y)) {
      if (y < NOW_YEAR) {
        next.rows[colIdx].is_projection.value = false;
        next.rows[colIdx].is_projection.reason = "auto_past_actual";
      } else if (y > NOW_YEAR) {
        next.rows[colIdx].is_projection.value = true;
        next.rows[colIdx].is_projection.reason = "auto_future_projected";
      } else {
        next.rows[colIdx].is_projection.value = !currentYearIsActual(now);
        next.rows[colIdx].is_projection.reason = "auto_current_rule";
      }
    }
    verify(next.rows[colIdx].year);
    next.rows.sort((a, b) => Number(a.year.value) - Number(b.year.value));
    onChange(next);
  };

  /* --------------------------------- Actions -------------------------------- */

  const addColumn = () => {
    if (!table || !newYear || usedYears.has(newYear)) return;
    const y = Number(newYear);
    const next = deepClone(table);
    const nr = emptyMetricRow(columns);
    nr.year.value = newYear;
    nr.year.reason = "user_editing";
    nr.is_projection.value = y < NOW_YEAR ? false : y > NOW_YEAR ? true : !currentYearIsActual(now);
    nr.is_projection.reason = "user_editing";
    next.rows.push(nr);
    next.rows.sort((a, b) => Number(a.year.value) - Number(b.year.value));
    onChange(next);
  };

  const removeColumn = (colIdx: number) => {
    if (!table) return;
    const row = rows[colIdx];
    if (row && isProtectedCol(row)) return;
    const next = deepClone(table);
    next.rows.splice(colIdx, 1);
    onChange(next);
  };

  const setMetricCell = (colIdx: number, metric: string, mut: (f: Field) => void) => {
    if (!table) return;
    const next = deepClone(table);
    const cell = next.rows[colIdx].cells[metric] ?? { value: "", confidence: 0, reason: "" };
    next.rows[colIdx].cells[metric] = { ...cell };
    mut(next.rows[colIdx].cells[metric]);
    onChange(next);
  };

  /* --------------------------------- Render --------------------------------- */

  if (!table || !columns.length) {
    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-semibold">Metrics</h3>
        </div>
        <div className="text-sm text-muted-foreground">No metrics table in payload yet.</div>
      </section>
    );
  }

  const Badge = ({ label, tone }: { label: string; tone: "blue" | "green" }) => (
    <span
      className={`text-[11px] leading-none px-2 py-1 rounded-full border border-border/50 ${
        tone === "blue"
          ? "bg-blue-bg text-blue dark:bg-blue-bg/30 dark:text-blue"
          : "bg-success-bg text-success dark:bg-success-bg/30 dark:text-success"
      }`}
    >
      {label}
    </span>
  );

  const needsScroll = rows.length > 5;
  const minTableWidthPx = FIRST_COL_WIDTH + rows.length * YEAR_COL_MIN_W;

  return (
    <section className="space-y-4">
      {/* Header actions */}
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold">Metrics</h3>
        <div className="flex items-center gap-2">
          <select
            className="border rounded-md h-8 px-2 text-xs bg-background text-foreground"
            value={newYear}
            onChange={(e) => setNewYear(e.target.value)}
          >
            {availableYears.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
            {!availableYears.length && <option value="">No years available</option>}
          </select>
          <Button
            type="button"
            variant="outline"
            onClick={addColumn}
            disabled={!newYear || usedYears.has(newYear)}
            title={
              !newYear
                ? "No more unique years available"
                : usedYears.has(newYear)
                ? "Year already added"
                : "Add column"
            }
          >
            <Plus className="mr-2 h-4 w-4" />
            Add column
          </Button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto rounded-lg border">
        <table
          className={`${needsScroll ? "" : "w-full"} ${textSize} text-center`}
          style={needsScroll ? { minWidth: `${minTableWidthPx}px` } : undefined}
        >
          <thead className="bg-muted/50">
            <tr>
              <th
                className={`${headerPad} font-medium sticky left-0 bg-muted/50 border-r`}
                style={{ zIndex: 1, width: FIRST_COL_WIDTH, maxWidth: FIRST_COL_WIDTH }}
              />
              {rows.map((r, colIdx) => {
                const yStr = String(r.year.value ?? "");
                const yNum = Number(yStr);
                const isPast = Number.isFinite(yNum) && yNum < NOW_YEAR;
                const isCurrent = Number.isFinite(yNum) && yNum === NOW_YEAR;

                return (
                  <th key={`y-${colIdx}`} className={`${headerPad} font-medium min-w-[140px]`}>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 mx-auto">
                        {/* YEAR input with local draft to prevent resort while typing */}
                        <Input
                          inputMode="numeric"
                          className="h-7 w-20 text-center bg-background text-foreground"
                          placeholder="YYYY"
                          value={yearDraft[colIdx] ?? yStr}
                          onChange={(e) =>
                            setYearDraft((d) => ({ ...d, [colIdx]: e.target.value }))
                          }
                          onBlur={() => commitYear(colIdx)}
                        />
                        {/* Status badge (no toggle) */}
                        {isCurrent ? (
                          r.is_projection.value ? (
                            <Badge label="Projected" tone="green" />
                          ) : (
                            <Badge label="Actual" tone="blue" />
                          )
                        ) : isPast ? (
                          <Badge label="Actual" tone="blue" />
                        ) : (
                          <Badge label="Projected" tone="green" />
                        )}
                      </div>

                      {/* Remove column (except protected) */}
                      {!isProtectedCol(r) ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive hover:text-destructive"
                          aria-label={`Remove column ${colIdx + 1}`}
                          onClick={() => removeColumn(colIdx)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : (
                        <span className="inline-block w-4 h-4" />
                      )}
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>

          <tbody className="bg-background">
            {columns.map((metric) => (
              <tr key={metric} className="border-t">
                {/* Row label */}
                <td
                  className={`${headerPad} sticky left-0 bg-background border-r font-medium truncate whitespace-nowrap`}
                  style={{ zIndex: 1, width: FIRST_COL_WIDTH, maxWidth: FIRST_COL_WIDTH }}
                  title={DISPLAY_MONEY_LABEL(metric, currency)}
                >
                  {DISPLAY_MONEY_LABEL(metric, currency)}
                </td>

                {/* Cells */}
                {rows.map((_, colIdx) => {
                  const cell =
                    (table.rows[colIdx].cells[metric] as Field) ??
                    ({ value: "", confidence: 0, reason: "" } as Field);

                  // Percent columns: caret-safe input, commit on blur with caps/2dp rules
                  if (PCT_COLS.has(metric)) {
                    return (
                      <td key={`${metric}-${colIdx}`} className={cellPad}>
                        <PercentCellEditor
                          value={
                            cell.value === "" || cell.value == null
                              ? null
                              : Number(cell.value)
                          }
                          allowGt100={PCT_ALLOW_GT_100.has(metric)}
                          forceTwoDp={FORCE_2DP_PERCENT.has(metric)}
                          onCommit={(n) =>
                            setMetricCell(colIdx, metric, (f) => {
                              if (n == null) f.value = "";
                              else f.value = FORCE_2DP_PERCENT.has(metric) ? Number(n.toFixed(2)) : n;
                              if (f.reason !== "verified") f.reason = "user_editing";
                              verify(f);
                            })
                          }
                        />
                      </td>
                    );
                  }

                  // Money / numeric columns: use NumberCellEditor
                  const numericValue = toNumberOrNull(cell.value);
                  const force2 = FORCE_2DP_MONEY.has(metric);

                  return (
                    <td key={`${metric}-${colIdx}`} className={cellPad}>
                      <NumberCellEditor
                        value={numericValue}
                        decimals={force2 ? 2 : undefined}
                        onCommit={(n) =>
                          setMetricCell(colIdx, metric, (f) => {
                            if (n == null) f.value = "";
                            else f.value = force2 ? Number(n.toFixed(2)) : n;
                            if (f.reason !== "verified") f.reason = "user_editing";
                            verify(f);
                          })
                        }
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="text-[11px] text-muted-foreground text-center">
        Left column lists fields. Each additional column represents a year.
      </p>
    </section>
  );
}