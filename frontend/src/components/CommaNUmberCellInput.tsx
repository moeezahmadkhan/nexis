import { useEffect, useRef, useState } from "react";
import { stripSeparators, formatThousands } from "@/lib/numberFormat";

/**
 * Minimal, table-friendly input that:
 *  - shows thousands separators when blurred
 *  - shows raw value while focused
 *  - only allows numeric/decimal input
 *  - emits number | null (not strings)
 *
 * NOTE: do NOT use this for % fields — keep those plain.
 */
export default function CommaNumberCellInput({
  value,
  onChange,
  onBlur,
  className,
  placeholder = "—",
  disabled = false,
}: {
  value: number | null | undefined;
  onChange: (next: number | null) => void;
  onBlur?: () => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
}) {
  const [display, setDisplay] = useState<string>(
    value == null ? "" : formatThousands(String(value))
  );
  const focusedRef = useRef(false);

  // keep display in sync with prop (when not focused)
  useEffect(() => {
    if (!focusedRef.current) {
      setDisplay(value == null ? "" : formatThousands(String(value)));
    }
  }, [value]);

  const handleFocus = () => {
    focusedRef.current = true;
    setDisplay(stripSeparators(display)); // raw while editing
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const numeric = raw.replace(/,/g, "");
    // allow "-" prefix and one "."
    const ok = /^-?\d*(\.\d*)?$/.test(numeric);
    if (!ok) return;

    setDisplay(raw);

    if (numeric === "" || numeric === "-" || numeric === "." || numeric === "-.") {
      onChange(null);
      return;
    }

    const n = Number(numeric);
    if (!Number.isNaN(n)) onChange(n);
  };

  const handleBlur = () => {
    focusedRef.current = false;
    setDisplay(display ? formatThousands(display) : "");
    onBlur?.();
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      value={display}
      onFocus={handleFocus}
      onChange={handleChange}
      onBlur={handleBlur}
      placeholder={placeholder}
      disabled={disabled}
      className={className ?? "h-8 w-full text-center border rounded-md px-2"}
    />
  );
}
