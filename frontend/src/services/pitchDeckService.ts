// src/services/pitchDeckService.ts
import { api } from './api';
import type { PitchDeckRow } from './dealService';

export type UnverifiedDeckDto = {
  deck: {
    id: string;
    status: string;
    filename: string;
    uploader_user_id: string;
  };
  deal: { id: string } | null;
  referrer: {
    id: string;
    founder_email: string;
    founder_user_id: string | null;
    founder_first_name?: string | null;
    founder_last_name?: string | null;
    invited_at?: string | null;
    last_email_delivery_state?: string | null;
  } | null;
};


const pd = (id: string) => `/pitch-deck/${encodeURIComponent(id)}`;

export const getUnverifiedForFounder = (): Promise<UnverifiedDeckDto[]> =>
  api<UnverifiedDeckDto[]>('/pitch-deck/unverified/founder');

export const getUnverifiedForInvestor = (): Promise<UnverifiedDeckDto[]> =>
  api<UnverifiedDeckDto[]>('/pitch-deck/unverified/investor');

export const getPitchDeckById = (deckId: string): Promise<PitchDeckRow> =>
  api<PitchDeckRow>(`${pd(deckId)}?_t=${Date.now()}`);

export type InviteFounderPayload = {
  deckId: string;
  founderEmail: string;
  founderFirstName?: string;
  founderLastName?: string;
  startupName?: string;
  deckFilename?: string;
  investorName?: string;
};

export type InviteFounderResponse =
  | {
    status: 'ok';
    dealReferrer: {
      id: string;
      founder_email: string;
      invited_at?: string;
      pitch_deck_id: string;
    };
  }
  | {
    status: 'pending_parsing';
    dealReferrer: {
      id: string;
      founder_email: string;
      pitch_deck_id: string;
    };
  }
  | {
    status: 'automatically_accepted';
    dealReferrer: {
      id: string;
      founder_user_id: string;
      founder_email: string;
      invited_at?: string | null;
      pitch_deck_id: string;
    };
  };

export const sendInviteToFounder = (payload: InviteFounderPayload) => {
  const { deckId, ...body } = payload;
  return api<InviteFounderResponse>(
    `${pd(deckId)}/invite-founder`,
    {
      method: 'POST',
      body,
    },
  );
};

export type ReinviteFounderPayload = {
  deckId: string;
  dealReferrerId: string;
  email?: string;
  first_name?: string;
  last_name?: string;
};

export const reinviteFounder = (payload: ReinviteFounderPayload) =>
  api<{ status: 'ok'; dealReferrer: { id: string; invited_at: string } }>(
    `${pd(payload.deckId)}/reinvite-founder/${encodeURIComponent(payload.dealReferrerId)}`,
    { method: 'POST', body: { email: payload.email, first_name: payload.first_name, last_name: payload.last_name } },
  );

export const claimFounderInvite = (token: string, deckId?: string) =>
  api<{ status: 'ok'; pitch_deck_id: string; dealReferrer: { id: string } }>(
    '/pitch-deck/accept-invite',
    { method: 'POST', body: { token, deckId } },
  );

export const deletePitchDeck = (id: string) =>
  api<{ deleted: boolean }>(pd(id), { method: 'DELETE' });

export const startUpdateDeckUpload = (
  deckId: string,
  payload: { filename: string; mime: string; sizeBytes: number }
) =>
  api<{ deck_id: string; start_url: string; public_url: string }>(
    `/pitch-deck/upload-update/${encodeURIComponent(deckId)}`,
    {
      method: 'POST',
      body: payload,
    },
  );
