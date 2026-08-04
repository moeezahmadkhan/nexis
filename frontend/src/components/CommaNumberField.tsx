// components/CommaNumberField.tsx
import { useEffect, useRef, useState } from "react";
import { stripSeparators, formatThousands } from "@/lib/numberFormat";
import { Label } from "@/components/ui/label";
import { getStatus,statusBox,statusHint } from "./Editors";

// Match your global Field type more accurately
type Field = {
  value: string | number | boolean;
  confidence: number;
  reason: string;
};

export function CommaNumberField({
  label,
  field,
  onChange,
  onBlur,
  min,
  max,
  step,
  required,
}: {
  label: string;
  field: Field | undefined;
  onChange: (v: string | number | "") => void;
  onBlur?: () => void;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
}) {
  const safeField = field ?? { value: "", confidence: 0, reason: "" };
  const s = getStatus(safeField);
  const [display, setDisplay] = useState<string>(
    formatThousands(String(safeField.value ?? ""))
  );
  const focusedRef = useRef(false);

  // keep display in sync with upstream value (only when not editing)
  useEffect(() => {
    if (!focusedRef.current) {
      setDisplay(formatThousands(String(safeField.value ?? "")));
    }
  }, [safeField.value]);

  const clamp = (n: number) => {
    if (min !== undefined && n < min) return min;
    if (max !== undefined && n > max) return max;
    return n;
  };

  const handleFocus = () => {
    focusedRef.current = true;
    setDisplay(stripSeparators(display)); // raw while editing
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const numeric = raw.replace(/,/g, "");
    const ok = /^-?\d*(\.\d*)?$/.test(numeric);
    if (!ok) return;
    setDisplay(raw);

    if (numeric === "") {
      onChange("");
      return;
    }

    const n = Number(numeric);
    if (!Number.isNaN(n)) {
      onChange(clamp(n));
    }
  };

  const handleBlur = () => {
    focusedRef.current = false;
    setDisplay(formatThousands(display));
    onBlur?.();
  };

  return (
    <div className={`space-y-2 p-3 border rounded-lg ${statusBox(s)}`}>
      <Label className="text-sm font-medium">
        {label}
        {required && <span className="text-destructive ml-0.5">*</span>}
      </Label>

      <input
        type="text"
        inputMode="decimal"
        value={display}
        onFocus={handleFocus}
        onChange={handleChange}
        onBlur={handleBlur}
        min={min}
        max={max}
        step={step}
        aria-required={required}
        className="w-full h-10 px-3 rounded-md border bg-background text-sm"
      />

      {!!statusHint(s, safeField) && (
        <p className="text-[11px] text-muted-foreground">
          {statusHint(s, safeField)}
        </p>
      )}
    </div>
  );
}
