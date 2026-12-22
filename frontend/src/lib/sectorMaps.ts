// src/lib/sectorMaps.ts
import type { SectorOption } from "@/services/dealService";

export type SectorMap = {
  ids: string[];
  names: string[];
};

const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === "string");

/**
 * Read sector *names* from anything we might have stored in
 * profile_metadata.investor.sectors (canonical or legacy).
 */
export const sectorNamesFromAny = (raw: unknown): string[] => {
  if (!raw) return [];

  // Canonical: { ids: string[]; names: string[] }
  if (typeof raw === "object" && !Array.isArray(raw)) {
    const r = raw as any;
    if (isStringArray(r.names)) return r.names;
    if (isStringArray(r.ids)) return r.ids; // best-effort fallback if names missing

    // Legacy: { fintech: true, climate: false }
    const entries = Object.entries(r);
    if (entries.length && entries.every(([, v]) => typeof v === "boolean")) {
      return entries.filter(([, v]) => v).map(([k]) => k);
    }
  }

  // Legacy: plain string[]
  if (Array.isArray(raw)) {
    return (raw as any[]).filter((x): x is string => typeof x === "string");
  }

  if (typeof raw === "string") return [raw];

  return [];
};

/**
 * Build canonical { ids, names } from a list of *names* and the master sector list.
 * Uses previous map to avoid silently dropping unknown ids.
 */
export const buildSectorMapFromNames = (
  names: string[],
  allSectors: SectorOption[],
  previous?: unknown
): SectorMap => {
  const cleanNames = Array.from(
    new Set(
      (names || [])
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((n) => n.trim())
    )
  );

  const byNameLc = new Map(
    (allSectors || []).map((s) => [s.name.toLowerCase(), s.id] as const)
  );

  const idsFromNames: string[] = [];
  for (const n of cleanNames) {
    const id = byNameLc.get(n.toLowerCase());
    if (id) idsFromNames.push(id);
  }

  const prevIds =
    (previous &&
      typeof previous === "object" &&
      Array.isArray((previous as any).ids) &&
      (previous as any).ids.filter((x: unknown): x is string => typeof x === "string")) ||
    [];

  const mergedIds = Array.from(new Set([...prevIds, ...idsFromNames]));

  return {
    ids: mergedIds,
    names: cleanNames,
  };
};

/**
 * Build canonical { ids, names } from a list of *ids* and the master sector list.
 * This is what the signup flow should use.
 */
export const buildSectorMapFromIds = (
  ids: string[],
  allSectors: SectorOption[],
  previous?: unknown
): SectorMap => {
  const cleanIds = Array.from(
    new Set(
      (ids || []).filter((x): x is string => typeof x === "string" && x.trim().length > 0)
    )
  );

  const byId = new Map((allSectors || []).map((s) => [s.id, s.name] as const));

  const namesFromIds: string[] = [];
  for (const id of cleanIds) {
    const name = byId.get(id);
    if (name) namesFromIds.push(name);
  }

  const prevNames =
    (previous &&
      typeof previous === "object" &&
      Array.isArray((previous as any).names) &&
      (previous as any).names.filter((x: unknown): x is string => typeof x === "string")) ||
    [];

  const mergedNames = Array.from(new Set([...prevNames, ...namesFromIds]));

  return {
    ids: cleanIds,
    names: mergedNames,
  };
};
