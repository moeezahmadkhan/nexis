import { useEffect, useMemo, useState, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { dealService, DealDetailDto, isMoneyCell, MetricCellValue } from "@/services/dealService";
import { Pencil } from "lucide-react";

/* ============================= Helpers & Config ============================= */

// Columns that are money vs percent
export const MONEY_COLS = new Set(["Revenue", "ARR", "LTV", "CAC"]);
export const PCT_COLS = new Set(["Growth %", "Gross Margin %", "NRR %", "Churn %", "Retention %"]);
const PCT_ALLOW_GT_100 = new Set(["Growth %", "NRR %"]);

const CURRENCY_SYMBOL: Record<string, string> = {
  USD: '$', EUR: '€', GBP: '£', JPY: '¥',
  CAD: 'C$', AUD: 'A$', CHF: 'CHF',
  INR: '₹', SGD: 'S$',
};

const displayLabelMoney = (label: string, currency: string) =>
  MONEY_COLS.has(label)
    ? `${label} (${currency} ${CURRENCY_SYMBOL[currency] ?? currency})`
    : label;

// "MN" currency style for big numbers
const fmtCurrencyMN = (n: number, currency = 'USD', forceTwoDp = false) => {
  const nf = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: forceTwoDp ? 2 : 1,
    minimumFractionDigits: forceTwoDp ? 2 : 0,
  });
  return nf.format(n).replace(/(\d)M\b/i, "$1 MN");
};

// generic number with commas
const fmtNumber = (n: number) =>
  new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);

// Abbreviated currency formatter: K / MN / BN
const fmtCurrencyAbbrev = (
  n: number,
  currency = 'USD',
  opts?: { forceTwoDp?: boolean }
) => {
  const forceTwoDp = opts?.forceTwoDp ?? false;
  const abs = Math.abs(n);

  let unit = "";
  let div = 1;

  if (abs >= 1_000_000_000) { unit = " BN"; div = 1_000_000_000; }
  else if (abs >= 1_000_000) { unit = " MN"; div = 1_000_000; }
  else if (abs >= 1_000) { unit = "K"; div = 1_000; }

  const value = n / div;

  const nf = new Intl.NumberFormat(undefined, {
    style: "currency",
    currency,
    maximumFractionDigits: forceTwoDp ? 2 : 1,
    minimumFractionDigits: forceTwoDp ? 2 : 0,
  });

  return nf.format(value) + unit;
};


// percent with visible % sign
const fmtPercent = (n: number, forceTwoDp = false) =>
  `${new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: forceTwoDp ? 2 : 0,
  }).format(n)}%`;

// current year: from July onward counts as Actual
const CURRENT_YEAR_ACTUAL_MONTH = 7; // 1..12
const currentYearIsActual = (now: Date) => now.getMonth() + 1 >= CURRENT_YEAR_ACTUAL_MONTH;

/* =============================== Types ===================================== */

type MetricsMatrix =
  | {
    columns: string[];
    rows: { year: number | null; is_projection: boolean | null; cells: Record<string, MetricCellValue> }[];
  }
  | null;

/* =========================== Cell Editors (NEW) ============================ */
/** These keep a local text value while focused, so React re-renders do not
 *  blow away the caret or cause the cursor to leave the field. We only commit
 *  numeric values on blur or Enter. Escape cancels.  */

function useCommitEditing(
  initial: string,
  onCommit: (next: string) => void,
  onCancel?: () => void
) {
  const [text, setText] = useState(initial);
  const first = useRef(true);

  useEffect(() => {
    // When the prop changes from the outside (e.g. switching cells), reset once
    if (first.current) {
      setText(initial);
      first.current = false;
    }
  }, [initial]);

  const commit = () => onCommit(text.trim());
  const cancel = () => {
    if (onCancel) onCancel();
  };

  return { text, setText, commit, cancel };
}

function PercentCellEditor({
  value,
  allowGt100,
  onCommitValue,
}: {
  value: number | null;
  allowGt100?: boolean;
  onCommitValue: (v: number | null) => void;
}) {
  const { text, setText, commit, cancel } = useCommitEditing(
    value == null ? "" : String(value),
    (t) => {
      if (t === "") return onCommitValue(null);
      let n = Number(t);
      if (Number.isNaN(n)) n = 0;
      if (!allowGt100) {
        if (n < 0) n = 0;
        if (n > 100) n = 100;
      }
      onCommitValue(n);
    }
  );

  return (
    <div className="relative">
      <Input
        className="h-8 text-center pr-6 bg-muted/20"
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          // allow "", digits, one dot
          const raw = e.target.value;
          if (/^\d*(?:\.\d*)?$/.test(raw)) setText(raw);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          } else if (e.key === "Escape") {
            e.preventDefault();
            cancel();
            // reset view
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        placeholder=""
      />
      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground">%</span>
    </div>
  );
}

function NumberCellEditor({
  value,
  decimals,
  onCommitValue,
}: {
  value: number | null;
  decimals?: number; // use 2 for ARR/LTV/CAC
  onCommitValue: (v: number | null) => void;
}) {
  const { text, setText, commit, cancel } = useCommitEditing(
    value == null ? "" : String(value),
    (t) => {
      if (t === "") return onCommitValue(null);
      let n = Number(t);
      if (Number.isNaN(n)) n = 0;
      if (typeof decimals === "number") {
        n = Number(n.toFixed(decimals));
      }
      onCommitValue(n);
    }
  );

  return (
    <Input
      className="h-8 w-full text-center border rounded-md px-2 bg-muted/20"
      inputMode="decimal"
      value={text}
      onChange={(e) => {
        const raw = e.target.value;
        // allow "", digits, one dot, optional leading minus
        if (/^-?\d*(?:\.\d*)?$/.test(raw)) setText(raw);
      }}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        } else if (e.key === "Escape") {
          e.preventDefault();
          cancel();
          (e.currentTarget as HTMLInputElement).blur();
        }
      }}
      placeholder=""
    />
  );
}

/* =============================== Component ================================= */

export default function MetricsSection({
  dealId,
  canEdit,
  metrics,
  onRefreshed,
  toast,
  isEditing: externalEditing,
  onEditingChange,
  dealCurrency = 'USD',
  currencyMode: externalCurrencyMode,
  onCurrencyModeChange,
}: {
  dealId: string;
  canEdit: boolean;
  metrics: MetricsMatrix;
  onRefreshed: (fresh: DealDetailDto) => void;
  toast: (opts: { title: string; description?: string; variant?: "destructive" | "default" }) => void;
  isEditing?: boolean;
  onEditingChange?: (editing: boolean) => void;
  dealCurrency?: string;
  currencyMode?: 'actual' | 'usd';
  onCurrencyModeChange?: (mode: 'actual' | 'usd') => void;
}) {
  const isUSD = dealCurrency === 'USD';
  const [internalMode, setInternalMode] = useState<'actual' | 'usd'>('usd');
  const mode = externalCurrencyMode ?? internalMode;
  const setMode = onCurrencyModeChange ?? setInternalMode;
  const activeCurrency = mode === 'usd' ? 'USD' : dealCurrency;

  const [internalEditing, setInternalEditing] = useState(false);
  const editing = externalEditing ?? internalEditing;
  const setEditing = onEditingChange ?? setInternalEditing;
  const [draft, setDraft] = useState<MetricsMatrix>(null);

  // layout
  const FIRST_COL_W = 180;
  const YEAR_COL_MIN_W = 140;
  const now = new Date();
  const NOW_YEAR = now.getFullYear();

  // seed draft on enter edit
  useEffect(() => {
    if (!editing) return;
    setDraft(
      metrics
        ? {
          columns: metrics.columns.slice(),
          rows: metrics.rows.map((r) => ({
            year: r.year ?? null,
            is_projection: r.is_projection ?? null,
            cells: { ...r.cells },
          })),
        }
        : { columns: [], rows: [] }
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // ensure current±2 exist (kept behavior; still allows non-contiguous years overall)
  useEffect(() => {
    if (!editing || !draft) return;
    const want = [NOW_YEAR - 2, NOW_YEAR - 1, NOW_YEAR, NOW_YEAR + 1, NOW_YEAR + 2];
    const have = new Set(draft.rows.map((r) => r.year ?? NaN));
    const missing = want.filter((y) => !have.has(y));
    if (!missing.length) return;

    setDraft((d) => {
      if (!d) return d;
      const copy = structuredClone(d);
      const emptyCells = () => Object.fromEntries(copy.columns.map((c) => [c, null])) as Record<string, number | null>;
      const currIsActual = currentYearIsActual(now);
      missing.forEach((y) => {
        copy.rows.push({
          year: y,
          is_projection: y < NOW_YEAR ? false : y > NOW_YEAR ? true : !currIsActual,
          cells: emptyCells(),
        });
      });
      copy.rows.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
      return copy;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, draft?.rows?.length, NOW_YEAR]);

  // We purposely removed the aggressive `useEffect` that forced ALL past years to "Actual" and ALL future years to "Projected".
  // This preserves the database `is_projection` state (which reflects what was true at the time of the pitch deck's creation).


  // protected core years (cannot remove)
  const CORE_YEARS = useMemo(
    () => new Set([NOW_YEAR - 2, NOW_YEAR - 1, NOW_YEAR, NOW_YEAR + 1, NOW_YEAR + 2].map(String)),
    [NOW_YEAR]
  );
  const isProtectedYear = (y: number | null) => y != null && CORE_YEARS.has(String(y));

  const fillMissingYears = (d: MetricsMatrix): MetricsMatrix => {
    if (!d || !d.rows.length) return d;
    const copy = structuredClone(d);
    const numericYears = copy.rows
      .map(r => r.year)
      .filter((y): y is number => Number.isFinite(y as any));
    if (!numericYears.length) return d;

    const minY = Math.min(...numericYears);
    const maxY = Math.max(...numericYears);
    const have = new Set(copy.rows.map(r => r.year));
    const emptyCells = () =>
      Object.fromEntries(copy.columns.map(c => [c, null])) as Record<string, number | null>;
    const currIsActual = currentYearIsActual(now);

    for (let y = minY; y <= maxY; y++) {
      if (!have.has(y)) {
        copy.rows.push({
          year: y,
          is_projection: y < NOW_YEAR ? false : y > NOW_YEAR ? true : !currIsActual,
          cells: emptyCells(),
        });
      }
    }
    // Keep columns ordered
    copy.rows.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
    return copy;
  };

  // years for "Add Column"
  const usedYears = useMemo(() => new Set((draft?.rows ?? []).map((r) => String(r.year ?? ""))), [draft?.rows]);
  const allYears = useMemo(
    () => Array.from({ length: 25 + 8 + 1 }, (_, i) => String(NOW_YEAR + 8 - i)),
    [NOW_YEAR]
  );
  const availableYears = useMemo(() => allYears.filter((y) => !usedYears.has(y)), [allYears, usedYears]);

  const nextAfterMax = useMemo(() => {
    const nums = (draft?.rows ?? [])
      .map((r) => Number(r.year))
      .filter((n) => Number.isFinite(n)) as number[];
    const max = nums.length ? Math.max(...nums) : NOW_YEAR;
    const candidate = String(max + 1);
    return availableYears.includes(candidate) ? candidate : availableYears[0] ?? "";
  }, [draft?.rows, availableYears, NOW_YEAR]);

  const [newYear, setNewYear] = useState<string>(nextAfterMax);
  useEffect(() => setNewYear(nextAfterMax), [nextAfterMax]);

  const save = async () => {
    if (!draft) {
      setEditing(false);
      return;
    }
    try {
      // enforce decimals on save:
      // Revenue & ARR → 1dp; LTV & CAC → 2dp
      // Preserve MoneyCell shapes; only round plain numeric values.
      const cleaned = structuredClone(draft);
      cleaned.rows.forEach((r) => {
        Object.entries(r.cells).forEach(([k, v]) => {
          if (v == null) return;
          // MoneyCell — already shaped; pass through unchanged
          if (typeof v === 'object' && 'value' in v) return;
          // Plain number — apply rounding for money columns
          const n = Number(v);
          if (!Number.isFinite(n)) return;
          if (k === "LTV" || k === "CAC") r.cells[k] = Number(n.toFixed(2));
          else if (k === "Revenue" || k === "ARR") r.cells[k] = Number(n.toFixed(1));
        });
      });

      await dealService.updateDeal(dealId, { startup: { metrics: cleaned } });
      const fresh = await dealService.getDealDetail(dealId);
      onRefreshed(fresh);
      setEditing(false);
      toast({ title: "Saved", description: "Metrics updated." });
    } catch (e: any) {
      toast({ title: "Save failed", description: String(e?.message ?? e), variant: "destructive" });
    }
  };

  /* ------------------------------- Read Only -------------------------------- */

  const ReadOnly = () =>
    !metrics || metrics.rows.length === 0 ? (
      <div className="py-8 text-center text-muted-foreground">No metrics recorded.</div>
    ) : (
      <div className="overflow-x-auto">
        <table
          className="text-sm text-center"
          style={{
            minWidth: `${FIRST_COL_W + 5 * YEAR_COL_MIN_W}px`,
            width: `max(100%, ${FIRST_COL_W + metrics.rows.length * YEAR_COL_MIN_W}px)`,
          }}
        >
          <thead className="soft-sticky-thead">
            <tr>
              <th
                className="py-2.5 px-3 font-medium sticky left-0 bg-muted/40 border-r z-[3]"
                style={{ width: FIRST_COL_W, maxWidth: FIRST_COL_W }}
              />
              {metrics.rows.map((r, i) => {
                const y = r.year ?? null;
                const label =
                  y == null
                    ? "—"
                    : y === NOW_YEAR
                      ? "Current"
                      : r.is_projection === true
                        ? "Projected"
                        : r.is_projection === false
                          ? "Actual"
                          : y > NOW_YEAR
                            ? "Projected"
                            : "Actual";
                const badgeCls =
                  label === "Current"
                    ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
                    : label === "Projected"
                      ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                      : "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300";
                return (
                  <th key={`y-${i}`} className="py-2.5 px-3 font-medium min-w-[140px]">
                    <div className="inline-flex items-center justify-center gap-2">
                      <span>{y ?? "—"}</span>
                      <span className={`text-[11px] leading-none px-2 py-1 rounded-full border border-border/50 ${badgeCls}`}>
                        {label}
                      </span>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="bg-background divide-y">
            {metrics.columns.map((metric) => {
              const money2dp = metric === "LTV" || metric === "CAC";
              return (
                <tr key={metric}>
                  <td
                    className="py-2.5 px-3 sticky left-0 bg-background border-r font-medium truncate whitespace-nowrap z-[2]"
                    style={{ width: FIRST_COL_W, maxWidth: FIRST_COL_W }}
                    title={displayLabelMoney(metric, activeCurrency)}
                  >
                    {displayLabelMoney(metric, activeCurrency)}
                  </td>
                  {metrics.rows.map((r, colIdx) => {
                    const cell = r.cells[metric];
                    const empty = <span className="text-muted-foreground">·</span>;
                    const numericValue = isMoneyCell(cell)
                      ? (mode === 'usd' ? cell.value_usd : cell.value)
                      : (typeof cell === 'number' ? cell : null);
                    return (
                      <td key={`${metric}-${colIdx}`} className="py-2.5 px-3 whitespace-nowrap tabular-nums">
                        {numericValue == null
                          ? empty
                          : PCT_COLS.has(metric)
                            ? `${Math.round(numericValue)}%`
                            : MONEY_COLS.has(metric)
                              ? fmtCurrencyAbbrev(numericValue, activeCurrency, { forceTwoDp: money2dp })
                              : fmtNumber(numericValue)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );

  /* -------------------------------- Editor ---------------------------------- */

  const EditTable = () =>
    !draft ? (
      <div className="py-8 text-center text-muted-foreground">No metrics recorded.</div>
    ) : (
      <>
        {/* Header controls */}
        <div className="flex items-center justify-end p-2 gap-2 sticky top-0 z-[4] bg-background border-b">
          <select
            className="border rounded-md h-8 px-2 text-xs bg-background"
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
            size="sm"
            variant="outline"
            disabled={!newYear || usedYears.has(newYear)}
            onClick={() =>
              setDraft((d) => {
                if (!d || !newYear) return d;
                const copy = structuredClone(d);
                const y = Number(newYear);
                const emptyCells = () =>
                  Object.fromEntries(copy.columns.map((c) => [c, null])) as Record<string, number | null>;
                copy.rows.push({
                  year: Number.isFinite(y) ? y : null,
                  is_projection: Number.isFinite(y)
                    ? y < NOW_YEAR
                      ? false
                      : y > NOW_YEAR
                        ? true
                        : !currentYearIsActual(now)
                    : null,
                  cells: emptyCells(),
                });
                return fillMissingYears(copy);
              })
            }
          >
            Add column
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table
            className="text-sm text-center"
            style={{
              minWidth: `${FIRST_COL_W + 5 * YEAR_COL_MIN_W}px`,
              width: `max(100%, ${FIRST_COL_W + draft.rows.length * YEAR_COL_MIN_W}px)`,
            }}
          >
            <thead className="soft-sticky-thead">
              <tr>
                <th
                  className="py-2.5 px-3 font-medium sticky left-0 bg-muted/40 border-r z-[3]"
                  style={{ width: FIRST_COL_W, maxWidth: FIRST_COL_W }}
                />
                {draft.rows.map((r, colIdx) => {
                  const y = r.year ?? null;
                  const isPast = y != null && y < NOW_YEAR;
                  const isFuture = y != null && y > NOW_YEAR;

                  return (
                    <th key={`ed-y-${colIdx}`} className="py-2.5 px-3 font-medium min-w-[140px]">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2 mx-auto">
                          <Input
                            type="number"
                            inputMode="numeric"
                            className="h-8 w-[96px] text-center bg-muted/20"
                            placeholder="YYYY"
                            value={draft.rows[colIdx].year ?? ""}
                            onChange={(e) => {
                              const v = e.target.value ? Number(e.target.value) : null;
                              setDraft((d) => {
                                if (!d) return d;
                                const copy = structuredClone(d);
                                copy.rows[colIdx].year = Number.isFinite(v as any) ? v : null;
                                return copy;
                              });
                            }}
                            onBlur={(e) => {
                              const newVal = e.currentTarget.value;
                              setDraft((d) => {
                                if (!d) return d;
                                const copy = structuredClone(d);
                                const prev = copy.rows[colIdx].year;
                                const y2 = /^\d{4}$/.test(newVal) ? Number(newVal) : null;
                                const dup = y2 != null && copy.rows.some((r, i) => i !== colIdx && r.year === y2);
                                if (dup) {
                                  copy.rows[colIdx].year = prev;
                                  return copy;
                                }
                                copy.rows[colIdx].year = y2;
                                if (y2 != null) {
                                  if (y2 < NOW_YEAR) copy.rows[colIdx].is_projection = false;
                                  else if (y2 > NOW_YEAR) copy.rows[colIdx].is_projection = true;
                                  else copy.rows[colIdx].is_projection = !currentYearIsActual(now);
                                }
                                copy.rows.sort((a, b) => (a.year ?? 0) - (b.year ?? 0));
                                return copy;
                              });
                            }}
                          />
                          <span
                            className={`text-[11px] leading-none px-2 py-1 rounded-full border border-border/50 ${y === NOW_YEAR
                              ? "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300"
                              : draft.rows[colIdx].is_projection === true || (draft.rows[colIdx].is_projection == null && y != null && y > NOW_YEAR)
                                ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300"
                                : "bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
                              }`}
                          >
                            {y === NOW_YEAR
                              ? "Current"
                              : draft.rows[colIdx].is_projection === true
                                ? "Projected"
                                : draft.rows[colIdx].is_projection === false
                                  ? "Actual"
                                  : y != null && y > NOW_YEAR
                                    ? "Projected"
                                    : "Actual"}
                          </span>
                        </div>

                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="bg-background divide-y">
              {draft.columns.map((metric) => {
                const isPercent = PCT_COLS.has(metric);
                const decimalsForMetric =
                  metric === "LTV" || metric === "CAC" ? 2 :
                    metric === "Revenue" || metric === "ARR" ? 1 : undefined;
                return (
                  <tr key={`ed-${metric}`}>
                    <td
                      className="py-2.5 px-3 sticky left-0 bg-background border-r font-medium truncate whitespace-nowrap z-[2]"
                      style={{ width: FIRST_COL_W, maxWidth: FIRST_COL_W }}
                      title={displayLabelMoney(metric, dealCurrency)}
                    >
                      {displayLabelMoney(metric, dealCurrency)}
                    </td>

                    {draft.rows.map((_, colIdx) => {
                      if (isPercent) {
                        const rawPct = draft.rows[colIdx].cells[metric];
                        const pctValue = isMoneyCell(rawPct) ? rawPct.value : rawPct;
                        return (
                          <td key={`ed-${metric}-${colIdx}`} className="py-2.5 px-3">
                            <PercentCellEditor
                              value={pctValue}
                              allowGt100={PCT_ALLOW_GT_100.has(metric)}
                              onCommitValue={(n) =>
                                setDraft((d) => {
                                  if (!d) return d;
                                  const copy = structuredClone(d);
                                  copy.rows[colIdx].cells[metric] = n;
                                  return copy;
                                })
                              }
                            />
                          </td>
                        );
                      }

                      const rawNum = draft.rows[colIdx].cells[metric];
                      const numValue = isMoneyCell(rawNum) ? rawNum.value : rawNum;
                      return (
                        <td key={`ed-${metric}-${colIdx}`} className="py-2.5 px-3">
                          <NumberCellEditor
                            value={numValue}
                            decimals={decimalsForMetric}
                            onCommitValue={(n) =>
                              setDraft((d) => {
                                if (!d) return d;
                                const copy = structuredClone(d);
                                copy.rows[colIdx].cells[metric] = n;
                                return copy;
                              })
                            }
                          />
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
    );

  /* --------------------------------- Shell ---------------------------------- */

  return (
    <Card className="h-full rounded-2xl border border-muted/25 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
        <div>
          <CardTitle className="text-[15px] font-bold uppercase tracking-widest text-muted-foreground">Financial Metrics</CardTitle>
        </div>
        <div className="flex items-center gap-2">
          {/* Currency toggle — only shown in read mode */}
          {!editing && (
            <div
              className="inline-flex rounded-md border border-border overflow-hidden text-xs"
              title={isUSD ? 'Deal recorded in USD' : ''}
            >
              <button
                type="button"
                disabled={isUSD}
                onClick={() => setMode('actual')}
                className={`px-3 py-1 ${mode === 'actual' ? 'bg-primary text-primary-foreground' : 'bg-background'} ${isUSD ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                Actual
              </button>
              <button
                type="button"
                disabled={isUSD}
                onClick={() => setMode('usd')}
                className={`px-3 py-1 ${mode === 'usd' ? 'bg-primary text-primary-foreground' : 'bg-background'} ${isUSD ? 'opacity-50 cursor-not-allowed' : ''}`}
              >
                USD Standard
              </button>
            </div>
          )}
          {canEdit && (
            <div className="flex gap-2">
              {!editing ? (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 rounded-lg border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-semibold gap-1.5"
                  onClick={() => setEditing(true)}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
              ) : (
                <>
                  <Button size="sm" onClick={save}>Save</Button>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 px-3 rounded-lg border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-semibold gap-1.5"
                    onClick={() => setEditing(false)}
                  >
                    Cancel
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-0">
        <div className="mx-4 mb-4 overflow-hidden rounded-xl border bg-background">
          {!editing ? <ReadOnly /> : <EditTable />}
        </div>
      </CardContent>
    </Card>
  );
}
