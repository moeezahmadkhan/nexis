// utils/numberFormat.ts
export function stripSeparators(s: string): string {
  return (s || "").replace(/,/g, "").trim();
}

export function formatThousands(s: string): string {
  if (!s) return "";
  const neg = s.startsWith("-") ? "-" : "";
  const [intPart, decPart] = stripSeparators(s.replace("-", "")).split(".");
  const withCommas = (intPart || "")
    .replace(/\D/g, "")
    .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return neg + (decPart !== undefined ? `${withCommas}.${decPart}` : withCommas);
}
