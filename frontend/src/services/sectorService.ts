// src/services/sectorService.ts
import { api } from './api';

/* ---------- Types (FE) ---------- */

export interface SubSectorOption {
  id: string;
  name: string;
  denormalized_name: string;
}

export interface SectorOption {
  id: string;
  name: string;
  denormalized_name: string;
  subSectors: SubSectorOption[];
}

export type SectorSuggestionStatusFE = 'pending' | 'approved' | 'rejected';
export type MLSectorDecisionFE = 'map_existing' | 'create_suggestion' | 'reject';

export interface SectorRef {
  id: string;
  name: string;
  denormalized_name: string;
}

/** Returned by POST /sector/suggest when we map to an existing sector */
export interface SuggestSectorMapped {
  decision: 'mapped_to_existing';
  sector: SectorRef;
  confidence?: number;
  reason?: string;
}

/** Returned by POST /sector/suggest when ML rejects the suggestion */
export interface SuggestSectorRejected {
  decision: 'rejected_by_ml';
  reason: string;
  confidence?: number;
}

/** Returned by POST /sector/suggest when we queue for review */
export interface SuggestSectorQueued {
  decision: 'queued_for_review';
  suggestion: {
    id: string;
    name: string;
    denormalized_name: string;
    status: SectorSuggestionStatusFE;
    ml: {
      decision?: MLSectorDecisionFE | string;
      matched_sector_denorm?: string;
      confidence?: number;
      reason?: string;
    };
    /** Now deck_ids — still mapped from legacy startup_ids if the API returns those */
    deck_ids: string[];
  };
}

export type SuggestSectorResponse =
  | SuggestSectorMapped
  | SuggestSectorRejected
  | SuggestSectorQueued;

export type SectorSuggestionListItem = {
  id: string;
  name: string;
  denormalized_name: string;
  status: "pending" | "approved" | "rejected";
  mapped_sector?: { id: string; name: string; denormalized_name: string } | null;
  ml?: {
    decision?: string | null;
    matched_sector_denorm?: string | null;
    confidence?: number | null;
    reason?: string | null;
  };
  deck_ids: string[];
  pitch_decks?: Array<{
    id: string;
    deal_id: string | null;
    startup_id: string | null;
    startup_name: string | null;
    one_liner: string | null;
    ml_sector_value: string | null;
    created_at: string;
  }>;
  created_at: string;
};

export interface ApproveSectorSuggestionPayload {
  /** Map to an existing sector (preferred). Provide exactly one of map_to_sector_id or create_new. */
  map_to_sector_id?: string;
  /** Force-create a new sector using the suggestion's name. */
  create_new?: boolean;
  reviewer_note?: string;
}

export interface RejectSectorSuggestionPayload {
  reviewer_note?: string;
}

/* ---------- Helpers ---------- */

const normalizeStatus = (s: unknown): SectorSuggestionStatusFE => {
  const v = (s ?? '').toString().toLowerCase();
  if (v === 'pending' || v === 'approved' || v === 'rejected') return v;
  const compact = v.replace(/[^a-z]/g, '');
  if (compact === 'pending' || compact === 'approved' || compact === 'rejected') {
    return compact as SectorSuggestionStatusFE;
  }
  return 'pending';
};

const coerceDeckIds = (raw: any): string[] => {
  if (Array.isArray(raw?.deck_ids)) return raw.deck_ids;
  // Back-compat: some older responses might still have startup_ids
  if (Array.isArray(raw?.startup_ids)) return raw.startup_ids;
  return [];
};

/* ---------- Service ---------- */

export const sectorService = {
  /** Get sectors + sub-sectors for dropdowns */
  async getSectorOptions(): Promise<SectorOption[]> {
    return api<SectorOption[]>('/sector/options');
  },

  /** User flow: suggest a sector (linking to a pitch deck if available) */
  async suggest(args: { name: string; pitch_deck_id?: string }): Promise<SuggestSectorResponse> {
    // Send only the new param name to API
    const payload: any = { name: args.name };
    if (args.pitch_deck_id) payload.pitch_deck_id = args.pitch_deck_id;

    const res = await api<any>('/sector/suggest', {
      method: 'POST',
      body: payload,
    });

    // Back-compat coercion for queued response shape
    if (res?.decision === 'queued_for_review' && res?.suggestion) {
      res.suggestion.deck_ids = coerceDeckIds(res.suggestion);
      // Optionally strip old field to keep FE shape clean
      delete res.suggestion.startup_ids;
    }

    return res as SuggestSectorResponse;
  },

  /** Admin: list suggestions (optionally by status) */
    async listSuggestions(q?: { status?: SectorSuggestionStatusFE }): Promise<SectorSuggestionListItem[]> {
    const qs = q?.status ? `?status=${encodeURIComponent(q.status)}` : '';
    const rows = await api<any[]>(`/sector/suggestions${qs}`);

    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      denormalized_name: r.denormalized_name,
      status: normalizeStatus(r.status),
      mapped_sector: r.mapped_sector ?? null,
      submitted_by_user_id: r.submitted_by_user_id ?? null,
      reviewed_by_user_id: r.reviewed_by_user_id ?? null,
      reviewer_note: r.reviewer_note ?? null,
      ml: r.ml ?? {},
      deck_ids: coerceDeckIds(r),

      // 🔹 pass through pitch_decks from the API
      pitch_decks: Array.isArray(r.pitch_decks)
        ? r.pitch_decks.map((pd: any) => ({
            id: pd.id,
            deal_id: pd.deal_id ?? null,
            startup_id: pd.startup_id ?? null,
            startup_name: pd.startup_name ?? null,
            one_liner: pd.one_liner ?? null,
            ml_sector_value: pd.ml_sector_value ?? null,
            created_at: pd.created_at,
          }))
        : [],

      created_at: r.created_at,
    })) as SectorSuggestionListItem[];
  },

  /** Admin: approve a suggestion (map to existing OR create new) */
  async approveSuggestion(
    id: string,
    payload: ApproveSectorSuggestionPayload
  ): Promise<{ ok: true; mapped_sector_id: string }> {
    return api<{ ok: true; mapped_sector_id: string }>(`/sector/suggestions/${id}/approve`, {
      method: 'POST',
      body: payload,
    });
  },

  /** Admin: reject a suggestion */
  async rejectSuggestion(
    id: string,
    payload: RejectSectorSuggestionPayload
  ): Promise<{ ok: true }> {
    return api<{ ok: true }>(`/sector/suggestions/${id}/reject`, {
      method: 'POST',
      body: payload,
    });
  },

  /** Plain text taxonomy block (for ML prompts, debugging, etc.) */
  async getLlmContext(): Promise<string> {
    return api<string>('/sector/llm-context');
  },
};
