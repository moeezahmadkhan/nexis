export enum ConnectionIntent {
  INVEST = 'invest',
  PARTNER = 'partner',
  LEARN_MORE = 'learn_more',
  ADVISOR = 'advisor',
  INVITE_TO_DEAL = 'invite_to_deal',
  OTHER = 'other',
}

export enum ConnectionRequestStatus {
  PENDING = 'pending',
  ACCEPTED = 'accepted',
  DECLINED = 'declined',
}

export const INTENT_LABELS: Record<ConnectionIntent, string> = {
  [ConnectionIntent.INVEST]: 'Interested in investing',
  [ConnectionIntent.ADVISOR]: 'Seeking to be an advisor',
  [ConnectionIntent.OTHER]: 'Others',
  [ConnectionIntent.PARTNER]: 'Interested in partnering',
  [ConnectionIntent.LEARN_MORE]: 'Wants to learn more',
  [ConnectionIntent.INVITE_TO_DEAL]: 'Invited to a deal',
};

export function formatIntent(value: ConnectionIntent | string | null | undefined): string {
  if (!value) return INTENT_LABELS[ConnectionIntent.OTHER];
  return INTENT_LABELS[value as ConnectionIntent] ?? INTENT_LABELS[ConnectionIntent.OTHER];
}
