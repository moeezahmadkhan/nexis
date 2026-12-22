import { useState } from "react";
import { FundingRoundDto, dealService, RoundTypeFE, FundingInstrumentFE, ConvertibleInstrumentTypeFE, ValuationBasisFE } from "@/services/dealService";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Pencil, Plus, Trash2, RotateCcw, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

/* ─── formatting helpers ─── */
const CURRENCY_SYMBOL: Record<string, string> = {
  USD: "$", EUR: "€", GBP: "£", JPY: "¥",
  CAD: "C$", AUD: "A$", CHF: "CHF",
  INR: "₹", SGD: "S$",
};

const fmtAmount = (v: string | number | null, currency = "USD") => {
  if (v == null || v === "") return "—";
  const n = typeof v === "string" ? parseFloat(v) : v;
  if (isNaN(n)) return "—";
  const sym = CURRENCY_SYMBOL[currency] ?? `${currency} `;
  if (n >= 1_000_000) return `${sym}${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${sym}${(n / 1_000).toFixed(0)}K`;
  return `${sym}${n}`;
};

const ROUND_LABELS: Record<RoundTypeFE, string> = {
  idea_mvp: "Idea / MVP",
  pre_seed: "Pre-Seed",
  seed: "Seed",
  series_a: "Series A",
  series_b: "Series B",
  series_c: "Series C",
  series_d: "Series D",
  series_e: "Series E",
};

const CONVERTIBLE_TYPE_LABELS: Record<ConvertibleInstrumentTypeFE, string> = {
  post_money_safe: "Post-Money SAFE",
  pre_money_safe: "Pre-Money SAFE",
  convertible_note: "Convertible Note",
  kiss: "KISS",
  asa: "ASA",
};

const fmtStage = (r: FundingRoundDto) =>
  r.round_type ? (ROUND_LABELS[r.round_type] ?? r.round_type.replace(/_/g, " ")) : "—";

// Backend stores enum *values* (`"Equity"`, `"Convertible Financing"`, `"Pre-Money"`,
// `"Post-Money"`) while the FE type aliases use snake_case keys. Normalize before
// comparing so display works regardless of which form arrives over the wire.
const instrumentKey = (raw: string | null | undefined) => {
  const s = (raw ?? "").toLowerCase();
  if (!s) return "";
  if (s.includes("convertible")) return "convertible_financing";
  if (s === "equity") return "equity";
  return s;
};

const valuationBasisKey = (raw: string | null | undefined) => {
  const s = (raw ?? "").toLowerCase();
  if (s.startsWith("pre")) return "pre_money";
  if (s.startsWith("post")) return "post_money";
  return "";
};

const fmtStructure = (r: FundingRoundDto) => {
  const inst = instrumentKey(r.instrument);
  if (inst === "convertible_financing")
    return r.instrument_type
      ? (CONVERTIBLE_TYPE_LABELS[r.instrument_type] ?? r.instrument_type.replace(/_/g, " "))
      : "CONVERTIBLE";
  if (inst === "equity") return "EQUITY";
  return "—";
};

const fmtValuation = (r: FundingRoundDto, mode: "actual" | "usd", dealCurrency: string) => {
  const inst = instrumentKey(r.instrument);
  const ccy = mode === "usd" ? "USD" : dealCurrency;
  if (inst === "convertible_financing") {
    const cap = mode === "usd" ? r.valuation_cap_usd : r.valuation_cap;
    return cap ? `${fmtAmount(cap, ccy)} cap` : "—";
  }
  if (inst === "equity") {
    const basisKey = valuationBasisKey(r.valuation_basis);
    const basis = basisKey === "pre_money" ? "Pre" : basisKey === "post_money" ? "Post" : null;
    const amount = mode === "usd" ? r.valuation_amount_usd : r.valuation_amount;
    return amount
      ? `${fmtAmount(amount, ccy)}${basis ? ` (${basis})` : ""}`
      : "—";
  }
  return "—";
};

/* ─── draft type ─── */
type DraftRound = {
  id?: string;
  round_type: RoundTypeFE | "";
  instrument: FundingInstrumentFE | "";
  instrument_type: ConvertibleInstrumentTypeFE | "";
  fundraising_amount_usd: string;
  valuation_amount_usd: string;
  valuation_basis: ValuationBasisFE | "";
  valuation_cap_usd: string;
  discount_percent: string;
  set_current: boolean;
  _delete?: boolean;
};

const emptyRound = (): DraftRound => ({
  round_type: "",
  instrument: "",
  instrument_type: "",
  fundraising_amount_usd: "",
  valuation_amount_usd: "",
  valuation_basis: "",
  valuation_cap_usd: "",
  discount_percent: "",
  set_current: false,
});

const roundToDraft = (r: FundingRoundDto, isCurrent: boolean): DraftRound => ({
  id: r.id,
  round_type: (r.round_type ?? "") as RoundTypeFE | "",
  instrument: (r.instrument ?? "") as FundingInstrumentFE | "",
  instrument_type: (r.instrument_type ?? "") as ConvertibleInstrumentTypeFE | "",
  fundraising_amount_usd: r.fundraising_amount_usd ?? "",
  valuation_amount_usd: r.valuation_amount_usd ?? "",
  valuation_basis: (r.valuation_basis ?? "") as ValuationBasisFE | "",
  valuation_cap_usd: r.valuation_cap_usd ?? "",
  discount_percent: r.discount_percent != null ? String(r.discount_percent) : "",
  set_current: isCurrent,
});

/* ─── sub-components ─── */
function RoundForm({
  draft,
  onChange,
  onDelete,
  index,
  isOnly,
}: {
  draft: DraftRound;
  onChange: (updated: DraftRound) => void;
  onDelete: () => void;
  index: number;
  isOnly: boolean;
}) {
  const set = (k: keyof DraftRound, v: any) => onChange({ ...draft, [k]: v });
  const isConvertible = draft.instrument === "convertible_financing";
  const isEquity = draft.instrument === "equity";

  return (
    <div
      className={cn(
        "rounded-xl border p-4 space-y-3 relative transition-all",
        draft._delete ? "opacity-50 bg-destructive/5 border-destructive/20" : "bg-card/40",
        draft.set_current && !draft._delete ? "ring-1 ring-primary/40" : ""
      )}
    >
      {draft._delete && (
        <div className="absolute inset-0 flex items-center justify-center z-10 rounded-xl">
          <Badge variant="destructive" className="shadow-sm">Marked for removal</Badge>
        </div>
      )}

      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
          Round {index + 1}
        </span>
        <div className="flex items-center gap-1.5">
          {!draft._delete && (
            <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
              <input
                type="radio"
                className="accent-primary"
                checked={draft.set_current}
                onChange={() => set("set_current", true)}
              />
              Current
            </label>
          )}
          <Button
            variant="ghost"
            size="icon"
            className={cn(
              "h-7 w-7",
              draft._delete
                ? "text-tag-text hover:bg-tag-bg"
                : "text-muted-foreground hover:text-destructive hover:bg-destructive/10"
            )}
            onClick={onDelete}
            title={draft._delete ? "Undo removal" : "Remove round"}
          >
            {draft._delete ? <RotateCcw className="h-4 w-4" /> : <Trash2 className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      <div className={cn("grid grid-cols-1 sm:grid-cols-2 gap-3", draft._delete && "pointer-events-none")}>
        {/* Stage */}
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">Stage</Label>
          <Select value={draft.round_type} onValueChange={(v) => set("round_type", v)}>
            <SelectTrigger className="soft-input">
              <SelectValue placeholder="Select stage" />
            </SelectTrigger>
            <SelectContent>
              {(Object.entries(ROUND_LABELS) as [RoundTypeFE, string][]).map(([k, label]) => (
                <SelectItem key={k} value={k}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Instrument */}
        <div>
          <Label className="text-xs text-muted-foreground mb-1 block">Instrument</Label>
          <Select
            value={draft.instrument}
            onValueChange={(v) => onChange({ ...draft, instrument: v as FundingInstrumentFE, instrument_type: "", valuation_amount_usd: "", valuation_cap_usd: "", valuation_basis: "" })}
          >
            <SelectTrigger className="soft-input">
              <SelectValue placeholder="Select instrument" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="equity">Equity</SelectItem>
              <SelectItem value="convertible_financing">Convertible</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Convertible sub-type */}
        {isConvertible && (
          <div>
            <Label className="text-xs text-muted-foreground mb-1 block">Convertible Type</Label>
            <Select value={draft.instrument_type} onValueChange={(v) => set("instrument_type", v)}>
              <SelectTrigger className="soft-input">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {(Object.entries(CONVERTIBLE_TYPE_LABELS) as [ConvertibleInstrumentTypeFE, string][]).map(([k, label]) => (
                  <SelectItem key={k} value={k}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        {/* Equity valuation + basis */}
        {isEquity && (
          <>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Valuation (USD)</Label>
              <Input
                className="soft-input"
                type="number"
                min={0}
                placeholder="e.g. 5000000"
                value={draft.valuation_amount_usd}
                onChange={(e) => set("valuation_amount_usd", e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Valuation Basis</Label>
              <Select value={draft.valuation_basis} onValueChange={(v) => set("valuation_basis", v)}>
                <SelectTrigger className="soft-input">
                  <SelectValue placeholder="Select basis" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="pre_money">Pre-Money</SelectItem>
                  <SelectItem value="post_money">Post-Money</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </>
        )}

        {/* Convertible: cap + discount */}
        {isConvertible && (
          <>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Valuation Cap (USD)</Label>
              <Input
                className="soft-input"
                type="number"
                min={0}
                placeholder="e.g. 8000000"
                value={draft.valuation_cap_usd}
                onChange={(e) => set("valuation_cap_usd", e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs text-muted-foreground mb-1 block">Discount %</Label>
              <Input
                className="soft-input"
                type="number"
                min={0}
                max={100}
                placeholder="e.g. 20"
                value={draft.discount_percent}
                onChange={(e) => set("discount_percent", e.target.value)}
              />
            </div>
          </>
        )}

        {/* Amount raised */}
        <div className={cn(!isConvertible && !isEquity ? "sm:col-span-2" : "")}>
          <Label className="text-xs text-muted-foreground mb-1 block">Amount Raised (USD)</Label>
          <Input
            className="soft-input"
            type="number"
            min={0}
            placeholder="e.g. 500000"
            value={draft.fundraising_amount_usd}
            onChange={(e) => set("fundraising_amount_usd", e.target.value)}
          />
        </div>
      </div>
    </div>
  );
}

/* ─── main export ─── */
type Props = {
  rounds: FundingRoundDto[];
  currentRoundId?: string | null;
  canEdit?: boolean;
  dealId?: string;
  dealCurrency?: string;
  onRefresh?: () => void;
  currencyMode?: "actual" | "usd";
  onCurrencyModeChange?: (mode: "actual" | "usd") => void;
};

export function FundingMilestones({ rounds, currentRoundId, canEdit = false, dealId, dealCurrency = "USD", onRefresh, currencyMode, onCurrencyModeChange }: Props) {
  const isUSD = dealCurrency === "USD";
  const [internalMode, setInternalMode] = useState<"actual" | "usd">("usd");
  const mode = currencyMode ?? internalMode;
  const setMode = onCurrencyModeChange ?? setInternalMode;
  const sorted = [...rounds].sort((a, b) => {
    if (a.id === currentRoundId) return -1;
    if (b.id === currentRoundId) return 1;
    return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
  });

  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<DraftRound[]>([]);
  const [saving, setSaving] = useState(false);

  const openDialog = () => {
    const seed =
      rounds.length > 0
        ? rounds.map((r) => roundToDraft(r, r.id === currentRoundId))
        : [{ ...emptyRound(), set_current: true }];
    // ensure exactly one set_current
    const hasCurrentSet = seed.some((r) => r.set_current);
    if (!hasCurrentSet && seed.length > 0) seed[0].set_current = true;
    setDrafts(seed);
    setOpen(true);
  };

  const updateDraft = (idx: number, updated: DraftRound) => {
    setDrafts((prev) => {
      const next = [...prev];
      // if set_current flipped on, clear others
      if (updated.set_current && !next[idx].set_current) {
        return next.map((r, i) => (i === idx ? updated : { ...r, set_current: false }));
      }
      next[idx] = updated;
      return next;
    });
  };

  const toggleDelete = (idx: number) => {
    setDrafts((prev) => {
      const next = [...prev];
      if (next[idx].id) {
        const wasDelete = !!next[idx]._delete;
        next[idx] = { ...next[idx], _delete: !wasDelete };
        // if we un-deleted a round and nothing is current, make it current
        if (wasDelete && !next.some((r) => r.set_current && !r._delete)) {
          next[idx] = { ...next[idx], set_current: true };
        }
      } else {
        next.splice(idx, 1);
      }
      return next;
    });
  };

  const addRound = () => setDrafts((prev) => [...prev, emptyRound()]);

  const save = async () => {
    if (!dealId) return;
    const active = drafts.filter((r) => !r._delete);
    const currentCount = active.filter((r) => r.set_current).length;
    if (active.length > 0 && currentCount !== 1) {
      toast.error("Mark exactly one round as 'Current'.");
      return;
    }

    setSaving(true);
    try {
      const patch = drafts.map((r): any => {
        if (r._delete && r.id) return { id: r.id, _delete: true };
        return {
          ...(r.id ? { id: r.id } : {}),
          round_type: r.round_type || null,
          instrument: r.instrument || null,
          instrument_type: r.instrument_type || null,
          fundraising_amount_usd: r.fundraising_amount_usd !== "" ? Number(r.fundraising_amount_usd) : null,
          valuation_amount_usd: r.valuation_amount_usd !== "" ? Number(r.valuation_amount_usd) : null,
          valuation_basis: r.valuation_basis || null,
          valuation_cap_usd: r.valuation_cap_usd !== "" ? Number(r.valuation_cap_usd) : null,
          discount_percent: r.discount_percent !== "" ? Number(r.discount_percent) : null,
          set_current: !!r.set_current,
        };
      });

      await dealService.updateDeal(dealId, { funding_rounds: patch });
      toast.success("Funding rounds updated.");
      setOpen(false);
      onRefresh?.();
    } catch (e: any) {
      toast.error(e?.message || "Failed to save funding rounds");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card className="rounded-2xl border border-muted/25 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
        <CardContent className="p-0">
          <div className="px-5 pt-5 pb-3 flex flex-wrap items-center justify-between gap-2">
            <span className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">
              Funding Milestones
            </span>
            <div className="flex items-center gap-2">
              <div
                className="inline-flex rounded-md border border-border overflow-hidden text-xs"
                title={isUSD ? "Deal recorded in USD" : ""}
              >
                <button
                  type="button"
                  disabled={isUSD}
                  onClick={() => setMode("actual")}
                  className={`px-3 py-1 ${mode === "actual" ? "bg-primary text-primary-foreground" : "bg-background"} ${isUSD ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  Actual
                </button>
                <button
                  type="button"
                  disabled={isUSD}
                  onClick={() => setMode("usd")}
                  className={`px-3 py-1 ${mode === "usd" ? "bg-primary text-primary-foreground" : "bg-background"} ${isUSD ? "opacity-50 cursor-not-allowed" : ""}`}
                >
                  USD Standard
                </button>
              </div>
              {canEdit && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 rounded-lg border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-semibold gap-1.5"
                  onClick={openDialog}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
              )}
            </div>
          </div>

          {rounds.length === 0 ? (
            <p className="px-5 pb-5 text-sm text-muted-foreground">No funding rounds recorded.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-t border-border">
                    <th className="px-5 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Stage</th>
                    <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Structure</th>
                    <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Raised</th>
                    <th className="px-4 py-2.5 text-left text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Valuation</th>
                    <th className="px-5 py-2.5 text-right text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((r) => {
                    const isCurrent = r.id === currentRoundId;
                    return (
                      <tr key={r.id} className="border-t border-border hover:bg-muted/20 transition-colors">
                        <td className="px-5 py-3.5 font-semibold">{fmtStage(r)}</td>
                        <td className="px-4 py-3.5 text-muted-foreground font-medium">{fmtStructure(r)}</td>
                        <td className="px-4 py-3.5">{fmtAmount(mode === "usd" ? r.fundraising_amount_usd : r.fundraising_amount, mode === "usd" ? "USD" : dealCurrency)}</td>
                        <td className="px-4 py-3.5">{fmtValuation(r, mode, dealCurrency)}</td>
                        <td className="px-5 py-3.5 text-right">
                          <span className={cn(
                            "text-xs font-bold uppercase tracking-wide",
                            isCurrent ? "text-tag-text" : "text-tag-text/70"
                          )}>
                            {isCurrent ? "ACTIVE" : "FINALIZED"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit dialog */}
      <Dialog open={open} onOpenChange={(o) => { if (!o) setOpen(false); }}>
        <DialogContent className="max-w-2xl rounded-3xl p-0">
          <div className="max-h-[90vh] overflow-y-auto overscroll-contain">
            <DialogHeader className="px-6 py-4 border-b">
              <DialogTitle className="text-base font-semibold">Edit Funding Rounds</DialogTitle>
            </DialogHeader>

            <div className="p-4 sm:p-6 space-y-4">
              {drafts.length === 0 && (
                <p className="text-sm text-muted-foreground">No rounds yet. Add one below.</p>
              )}

              {drafts.map((draft, idx) => (
                <RoundForm
                  key={draft.id ?? `new-${idx}`}
                  draft={draft}
                  index={idx}
                  isOnly={drafts.length === 1}
                  onChange={(updated) => updateDraft(idx, updated)}
                  onDelete={() => toggleDelete(idx)}
                />
              ))}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={addRound}
                className="w-full"
              >
                <Plus className="h-4 w-4 mr-2" />
                Add Round
              </Button>
            </div>

            <div className="flex items-center justify-end gap-2 px-6 py-4 border-t">
              <Button variant="ghost" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button onClick={save} disabled={saving || !dealId}>
                {saving ? (
                  <><Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving…</>
                ) : (
                  "Save"
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
