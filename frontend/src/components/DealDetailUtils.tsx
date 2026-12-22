import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem } from "@/components/ui/command";
import { Mail, Pencil, Linkedin, Save as SaveIcon, X as XIcon, Plus, Trash2, FolderOpen, RotateCcw, ChevronsUpDown, ArrowLeft, Calendar, ExternalLink, Link as LinkIcon, MapPin, Users, ChevronRight, Presentation } from "lucide-react";
import { Button } from "@/components/ui/button";

type CountryOpt = { code: string; label: string };

export const formatDate = (iso?: string | null) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

export const titleCaseSnake = (s?: string | null) =>
  !s ? "—" : s.toLowerCase().replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

export const normalizeStage = (raw?: string | null) => {
  if (!raw) return "—";
  const key = raw.toLowerCase();
  const map: Record<string, string> = {
    idea_mvp: "Idea/MVP",
    pre_seed: "Pre Seed",
    seed: "Seed",
    series_a: "Series A",
    series_b: "Series B",
    series_c: "Series C",
    series_d: "Series D",
    series_e: "Series E",
  };
  return map[key] || titleCaseSnake(raw);
};

// money & percent detection for known labels
export const MONEY_COLS = new Set(["Revenue", "ARR", "LTV", "CAC"]);
export const PCT_COLS = new Set(["Growth %", "Gross Margin %", "NRR %", "Churn %", "Retention %"]);

export const displayLabel = (label: string) => {
  if (MONEY_COLS.has(label)) return `${label} ($)`;
  if (PCT_COLS.has(label)) return `${label}`;
  return label;
};

export const fmtNumber = (n: number) => n.toLocaleString();


// compact $ formatter (K/M/B), keeps your style but a hair tighter
export const fmtCurrencyShort = (value?: number | string | null) => {
  if (value == null) return null;
  const n = typeof value === "string" ? Number(value) : value;
  if (!isFinite(n as number)) return null;
  const abs = Math.abs(n as number);
  if (abs >= 1_000_000_000) return `$${(n as number / 1_000_000_000).toFixed(2).replace(/\.0+$/, "")}B`;
  if (abs >= 1_000_000) return `$${(n as number / 1_000_000).toFixed(n >= 10_000_000 ? 1 : 2).replace(/\.0+$/, "")}M`;
  if (abs >= 1_000) return `$${(n as number / 1_000).toFixed(n >= 10_000 ? 1 : 2).replace(/\.0+$/, "")}K`;
  return `$${(n as number).toLocaleString()}`;
};

// Format percent whether you get 0–1 or 0–100 (handles both)
export const fmtPercent = (raw: number) => {
  const n = Math.abs(raw) < 1 && raw !== 0 ? raw * 100 : raw;
  const str = Math.abs(n) >= 10 ? n.toFixed(0) : n.toFixed(1);
  return `${str.replace(/\.0$/, "")}`;
};


export function CountryCombobox({
  value,
  onChange,
  options,
  placeholder = "Select country",
}: {
  value?: string | null;          // ISO 3166-1 alpha-2
  onChange: (code: string | null) => void;
  options: CountryOpt[];
  placeholder?: string;
}) {
  const selected = options.find((o) => o.code === (value ?? ""))?.label ?? "";

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className="w-full justify-between">
          {selected || placeholder}
          <ChevronsUpDown className="ml-2 h-4 w-4 opacity-50" />
        </Button>
      </PopoverTrigger>
     <PopoverContent
  align="start"
  side="bottom"
  sideOffset={6}
  // keep it within viewport
  collisionPadding={8}
  className="p-0 w-[var(--radix-popover-trigger-width)]"
  // keep focus on list; avoid hidden autofocus traps
  onOpenAutoFocus={(e) => e.preventDefault()}
  onCloseAutoFocus={(e) => e.preventDefault()}
  // STOP scroll/touch bubbling to Dialog
  onWheelCapture={(e) => e.stopPropagation()}
  onTouchMoveCapture={(e) => e.stopPropagation()}
>
  <Command shouldFilter={false}>
    <CommandGroup
      role="listbox"
      aria-label="Countries"
      className="max-h-[min(60vh,384px)] overflow-auto overscroll-contain"
    >
            {options.map((opt) => (
              <CommandItem
                key={opt.code}
                value={`${opt.label} ${opt.code}`}
                onSelect={() => onChange(opt.code)}
              >
                {opt.label}
              </CommandItem>
            ))}
            <CommandItem value="__clear__" onSelect={() => onChange(null)}>
              Clear
            </CommandItem>
          </CommandGroup>
        </Command>
      </PopoverContent>
    </Popover>
  );
}