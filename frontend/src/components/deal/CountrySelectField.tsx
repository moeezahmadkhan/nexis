// components/CountrySelectField.tsx
import * as React from "react";
import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { Command, CommandGroup, CommandItem, CommandEmpty } from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ChevronsUpDown, Check, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { COUNTRY_OPTIONS,codeToName } from "@/lib/country_codes";
import { getStatus,statusBox,statusHint,statusHintClass } from "../Editors";

export type Field = { value: string | number | boolean | ""; confidence: number; reason: string };

export function CountrySelectField({
  label,
  field,
  onChange,
  onBlur,
  required,
  disabled,
}: {
  label: string;
  field: Field;                 // expects field.value to hold ISO-2 code (e.g., "SG")
  onChange: (code: string) => void;
  onBlur?: (finalCode: string) => void;
  required?: boolean;
  disabled?: boolean;
}) {
  const s = getStatus(field);
  const code = String(field.value || "").toUpperCase();
  const [open, setOpen] = React.useState(false);
  const selectedName = codeToName.get(code) ?? "";
  const buttonText = selectedName || "Select a country";

  // --- commit helpers
  const commit = (nextCode: string) => {
    onChange(nextCode);
    onBlur?.(nextCode);
  };

  // --- clear selection
  const clear = (e: React.MouseEvent) => {
    e.stopPropagation();
    commit("");
  };

  // --- refs to CommandItems for programmatic focus
  const itemRefs = React.useRef<Record<string, HTMLDivElement | null>>({});
  const listRef = React.useRef<HTMLDivElement | null>(null);

  // --- typeahead buffer (resets after 700ms)
  const bufferRef = React.useRef("");
  const timerRef = React.useRef<number | null>(null);
  const resetBuffer = () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      bufferRef.current = "";
    }, 700);
  };

  const focusFirstMatching = (q: string) => {
    const query = q.toLowerCase();
    const found = COUNTRY_OPTIONS.find((c) => c.name.toLowerCase().startsWith(query));
    if (found) {
      const el = itemRefs.current[found.code];
      el?.focus();
      // if not currently selected, we still only *focus*; Enter confirms
    }
  };

  const onOpenKeyDown: React.KeyboardEventHandler = (e) => {
    // Let Command handle arrows/Enter/Escape naturally.
    // We add simple typeahead for letters/numbers/space.
    const k = e.key;
    if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      bufferRef.current += k;
      focusFirstMatching(bufferRef.current);
      resetBuffer();
    }
  };

  return (
    <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
      <Label className="text-sm font-medium">
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </Label>

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-haspopup="listbox"
            className="w-full justify-between"
            disabled={disabled}
          >
            <span className={cn("truncate", !selectedName && "text-muted-foreground")}>
              {buttonText}
            </span>
            <span className="flex items-center gap-1">
              {!!selectedName && (
                <X
                  onClick={clear}
                  className="h-4 w-4 text-muted-foreground hover:text-foreground"
                  aria-label="Clear"
                />
              )}
              <ChevronsUpDown className="ml-1 h-4 w-4 opacity-50" aria-hidden />
            </span>
          </Button>
        </PopoverTrigger>

        <PopoverContent
          className="p-0 w-[var(--radix-popover-trigger-width)] bg-card border-border"
          align="start"
          // prevent auto-focusing any hidden inputs; keep focus on list
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <Command
            // no visible CommandInput => looks like a dropdown
            shouldFilter={false}
          >
            {/* Keep Empty node for completeness (not visible normally) */}
            <CommandEmpty className="py-3 text-center text-sm text-muted-foreground">
              No country found.
            </CommandEmpty>

            <CommandGroup
              ref={listRef}
              role="listbox"
              aria-label="Countries"
              className="max-h-64 overflow-auto outline-none"
              onKeyDown={onOpenKeyDown}
            >
              {COUNTRY_OPTIONS.map((c) => (
                <CommandItem
                  // CommandItem is a div[role="option"] with roving focus
                  ref={(el) => (itemRefs.current[c.code] = el)}
                  key={c.code}
                  value={c.code}
                  onSelect={() => {
                    setOpen(false);
                    if (c.code !== code) commit(c.code);
                  }}
                  aria-selected={c.code === code}
                >
                  <Check
                    className={cn("mr-2 h-4 w-4", c.code === code ? "opacity-100" : "opacity-0")}
                    aria-hidden
                  />
                  {c.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </Command>
        </PopoverContent>
      </Popover>

      {!!statusHint(s, field) && (
        <p className={`text-[11px] ${statusHintClass(s)}`}>{statusHint(s, field)}</p>
      )}
      <p className="text-[11px] text-muted-foreground">
        Stored as ISO-2 country code (backend). UI displays names only.
      </p>
    </div>
  );
}
