export const INTENT_LABELS: Record<string, string> = {
  invest: "Interested in investing",
  advisor: "Seeking to be an advisor",
  other: "Others",
  partner: "Interested in partnering",
  learn_more: "Wants to learn more",
  invite_to_deal: "Invited to a deal",
};

export function formatIntent(value: string | null | undefined): string {
  if (!value) return INTENT_LABELS.other;
  return INTENT_LABELS[value] ?? INTENT_LABELS.other;
}

export const INTENT_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "invest", label: INTENT_LABELS.invest },
  { value: "advisor", label: INTENT_LABELS.advisor },
  { value: "other", label: INTENT_LABELS.other },
];
