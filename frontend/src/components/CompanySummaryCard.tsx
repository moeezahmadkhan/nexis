// CompanySummaryCard.tsx
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Briefcase,
  Globe,
  LineChart,
  TrendingUp,
  Shield,
  Users,
  Sparkles,
  ChevronDown,
  ChevronUp,
  Pencil,
  Plus,
  Loader2,
  Send,
  Trash2,
  RotateCcw,
  ChevronsRight,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { dealService } from "@/services/dealService";
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { DealScoreBreakdown } from "@/components/DealScoreBreakdown";
import type { MyInvestorScore, MyInvestorScoreItems } from "@/types/scoring";

type SectionKey =
  | "business"
  | "market"
  | "unit_economics"
  | "traction"
  | "defensibility"
  | "team"
  | "signals";

// exact order per client
const LABELS: Record<SectionKey, { label: string; Icon: any }> = {
  business: { label: "Business", Icon: Briefcase },
  unit_economics: { label: "Unit Economics", Icon: LineChart },
  market: { label: "Market", Icon: Globe },
  traction: { label: "Traction", Icon: TrendingUp },
  defensibility: { label: "Defensibility", Icon: Shield },
  team: { label: "Team", Icon: Users },
  signals: { label: "Signals", Icon: Sparkles },
};

export interface CompanySummaryCardProps {
  summary?: Partial<Record<SectionKey, string | null>> | null;
  deckId?: string;
  currentEditorEmail?: string | null;

  /** Full team list from API (we’ll filter founders here) */
  teamMembers?: Array<{
    id: string;
    first_name?: string | null;
    last_name?: string | null;
    role?: string | null;
    email?: string | null;
    linkedin_url?: string | null;
    founder?: boolean | null;
    is_registered?: boolean;
    access_role?: "editor" | "viewer";
  }>;

  /** Enables inline edit UI for founders */
  canEditFounders?: boolean;
  /** Required if canEditFounders=true (used by save) */
  dealId?: string;
  onFoundersSaved?: () => Promise<void> | void;
  isVerified?: boolean;
  isEditing?: boolean;
  onEditingChange?: (editing: boolean) => void;
  canTransferEditor?: boolean;
  /** Whether to show sensitive fields like emails */
  showEmails?: boolean;
  /** When true, hides the founding team members section entirely */
  hideTeam?: boolean;
  /** When true, shows only the core business description section in a compact format */
  compact?: boolean;
  /** When true, renders an "Edit your score" button at the bottom of the full-summary sheet */
  isInvestor?: boolean;
}

const TRIGGERED_SUMMARY_FOR = new Set<string>();

const splitTwo = (md: string) => {
  const parts = md.trim().split(/\n\s*\n/);
  const lead = parts[0] || "";
  const rest = parts.slice(1).join("\n\n");
  return { lead, rest };
};

// default placeholders shown ONLY for empty slots
const DEFAULT_SLOT_TITLES = ["CEO", "COO", "CMO", "CRO"] as const;

// normalize single token: "bRIan " -> "Brian"
const capToken = (s?: string | null) => {
  const t = (s ?? "").trim();
  if (!t) return "";
  return t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
};

// join first + last with capitalization
const displayFullName = (first?: string | null, last?: string | null) => {
  const f = capToken(first);
  const l = capToken(last);
  return [f, l].filter(Boolean).join(" ");
};

export default function CompanySummaryCard({
  summary,
  deckId,
  currentEditorEmail,
  teamMembers,
  canEditFounders = false,
  dealId,
  onFoundersSaved,
  isVerified = false,
  isEditing: externalEditing,
  onEditingChange,
  canTransferEditor = false,
  showEmails = false,
  hideTeam = false,
  compact = false,
  isInvestor = false,
}: CompanySummaryCardProps) {
  const [internalEditing, setInternalEditing] = useState(false);
  const editing = externalEditing ?? internalEditing;
  const setEditing = onEditingChange ?? setInternalEditing;
  // ===== sections in requested order =====
  const sections = useMemo(() => {
    const order: SectionKey[] = [
      "business",
      "unit_economics",
      "market",
      "traction",
      "defensibility",
      "team",
      "signals",
    ];
    return order.map((k) => ({
      key: k,
      ...LABELS[k],
      raw: summary?.[k] ?? null,
    }));
  }, [summary]);

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  // Investor score CTA state (shown inside the full-summary sheet)
  const [showScoreBreakdown, setShowScoreBreakdown] = useState(false);
  const [investorScoreStatus, setInvestorScoreStatus] = useState<
    MyInvestorScoreItems | MyInvestorScore | null
  >(null);

  useEffect(() => {
    if (!isInvestor || !dealId) return;
    let cancelled = false;
    (async () => {
      try {
        const mine = await dealService.getMyInvestorScore(dealId);
        if (!cancelled) setInvestorScoreStatus(mine);
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isInvestor, dealId]);

  const hasAnyInvestorScore = useMemo(() => {
    const s = investorScoreStatus as any;
    if (!s) return false;
    if ("items" in s) {
      if (s.overall_score != null) return true;
      if (Array.isArray(s.items) && s.items.some((i: any) => i?.score != null))
        return true;
      return false;
    }
    if (s.overall != null) return true;
    const values = Object.values(s.byCategory ?? {});
    return values.some((v: any) => v && v.score != null);
  }, [investorScoreStatus]);

  const isEmpty = (v: unknown) => {
    const s = (v ?? "").toString().trim();
    return !s || /^not\s+mentioned\.?$/i.test(s);
  };

  const [editingSummary, setEditingSummary] = useState(false);
  const [summaryDraft, setSummaryDraft] = useState<
    Partial<Record<SectionKey, string | null>>
  >({});
  const [viewMoreOpen, setViewMoreOpen] = useState(false);

  const beginEditSummary = () => {
    setSummaryDraft(summary ?? {});
    setEditingSummary(true);
  };

  const saveSummary = async () => {
    if (!dealId) return;
    setSaving(true);
    try {
      await dealService.updateDeal(dealId, {
        startup: {
          company_summary: summaryDraft,
        },
      } as any);
      if (typeof onFoundersSaved === "function") {
        await onFoundersSaved();
      }
      toast.success("Summary updated.");
      setEditingSummary(false);
    } catch (e: any) {
      toast.error(e?.message || "Failed to save summary");
    } finally {
      setSaving(false);
    }
  };

  // trigger async summary generation only when truly empty
  useEffect(() => {
    const hasAny =
      !!summary &&
      Object.values(summary).some(
        (v) => (v ?? "").toString().trim().length > 0,
      );
    if (!hasAny && deckId && !TRIGGERED_SUMMARY_FOR.has(deckId)) {
      TRIGGERED_SUMMARY_FOR.add(deckId);
      dealService.summarizePitchDeck(deckId).catch(() => {
        TRIGGERED_SUMMARY_FOR.delete(deckId);
      });
    }
  }, [summary, deckId]);

  // ===== Founders (view) =====
  const founders = useMemo(
    () => (teamMembers ?? []).filter((m) => !!m.founder),
    [teamMembers],
  );
  const currentEditorId = useMemo(
    () => founders.find((m) => m.access_role === "editor")?.id ?? null,
    [founders],
  );
  const normalizedCurrentEditorEmail =
    currentEditorEmail?.trim().toLowerCase() ?? null;
  const canonicalEditorFounderId = useMemo(() => {
    if (normalizedCurrentEditorEmail) {
      const byEmail = founders.find(
        (m) =>
          !!m.email &&
          m.email.trim().toLowerCase() === normalizedCurrentEditorEmail,
      );
      if (byEmail?.id) return byEmail.id;
    }

    const explicit = founders.find((m) => m.access_role === "editor");
    if (explicit?.id) return explicit.id;

    return currentEditorId;
  }, [founders, normalizedCurrentEditorEmail, currentEditorId]);
  const isCurrentDealEditor = (
    person?: { id?: string; email?: string | null } | null,
  ) => {
    if (!person) return false;
    return !!canonicalEditorFounderId && person.id === canonicalEditorFounderId;
  };

  // Build up to 4 display slots:
  // - Place real founders as-is (NEVER change their role)
  // - If <4, fill remaining with placeholders that show default titles (CEO/COO/CMO/CRO)
  const founderSlots = useMemo(() => {
    const slots: Array<{
      person: (typeof founders)[number] | null;
      placeholderTitle: string;
    }> = [];

    // first, push the real founders (max 4)
    founders
      .slice(0, 4)
      .forEach((f) => slots.push({ person: f, placeholderTitle: "" }));

    // then pad with placeholders to reach 4
    for (let i = slots.length; i < 4; i++) {
      slots.push({ person: null, placeholderTitle: DEFAULT_SLOT_TITLES[i] });
    }
    return slots;
  }, [founders]);

  // avatar initials
  const Initials = ({
    first,
    last,
    linkedin_url,
  }: {
    first?: string | null;
    last?: string | null;
    linkedin_url?: string | null;
  }) => {
    const i =
      (first?.[0]?.toUpperCase() ?? "") + (last?.[0]?.toUpperCase() ?? "");
    const content = (
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/20 transition-colors">
        {i || "•"}
      </div>
    );

    if (linkedin_url) {
      return (
        <a
          href={linkedin_url}
          target="_blank"
          rel="noopener noreferrer"
          title="View LinkedIn Profile"
          className="cursor-pointer"
        >
          {content}
        </a>
      );
    }
    return content;
  };

  // ===== Founders (edit) =====
  type DraftFounder = {
    id?: string;
    first_name?: string | null;
    last_name?: string | null;
    role?: string | null;
    email?: string | null;
    founder: boolean; // always true in this editor
    access_role?: "editor" | "viewer";
    _delete?: boolean;
  };

  const [saving, setSaving] = useState(false);
  const [draft, setDraft] = useState<DraftFounder[]>([]);
  const [transferringEditorId, setTransferringEditorId] = useState<
    string | null
  >(null);

  const beginEdit = () => {
    const seed: DraftFounder[] = founders.slice(0, 4).map((f) => ({
      id: f.id,
      first_name: f.first_name ?? "",
      last_name: f.last_name ?? "",
      role: f.role ?? "",
      email: f.email ?? "",
      founder: true,
      access_role: isCurrentDealEditor(f) ? "editor" : "viewer",
    }));
    // pad to 4 slots
    for (let i = seed.length; i < 4; i++) {
      seed.push({
        founder: true,
        first_name: "",
        last_name: "",
        role: "",
        email: "",
      });
    }
    setDraft(seed);
    setEditing(true);
  };

  // Sync draft if editing is triggered externally
  useEffect(() => {
    if (editing && draft.length === 0) {
      beginEdit();
    }
  }, [editing]);

  const save = async () => {
    if (!dealId) return;
    setSaving(true);
    try {
      // Build a minimal patch: include only non-empty rows or deletions
      const patchTeam: any[] = [];

      draft.forEach((row) => {
        // deleting existing person
        if (row._delete && row.id) {
          patchTeam.push({ id: row.id, _delete: true });
          return;
        }

        // new or existing row with some data
        const hasName =
          (row.first_name ?? "").toString().trim() ||
          (row.last_name ?? "").toString().trim();
        const hasRole = (row.role ?? "").toString().trim();
        const hasEmail = (row.email ?? "").trim();

        if (!row.id && !hasName && !hasRole && !hasEmail) {
          return; // ignore empty placeholder rows
        }

        patchTeam.push({
          id: row.id,
          first_name: (row.first_name ?? "").toString().trim() || null,
          last_name: (row.last_name ?? "").toString().trim() || null,
          role: (row.role ?? "").toString().trim() || null,
          email: (row.email ?? "").trim() || null,
          founder: true,
          access_role: row.access_role ?? "viewer",
        });
      });

      const hasEditor = patchTeam.some((r) => r.access_role === "editor");
      if (!hasEditor) {
        toast.error("At least one founder must have Editor access.");
        setSaving(false);
        return;
      }

      await dealService.updateDeal(dealId, { team: patchTeam });

      if (typeof onFoundersSaved === "function") {
        await onFoundersSaved();
      }

      toast.success("Founders updated.");
      // Best-effort: no parent refetch available here, so let page-level effect refresh or reload
      setEditing(false);
    } catch (e: any) {
      toast.error(e?.message || "Failed to save founders");
    } finally {
      setSaving(false);
    }
  };

  const assignEditor = async (personId: string) => {
    if (!dealId) return;
    setTransferringEditorId(personId);
    try {
      await dealService.updateDeal(dealId, {
        team: [{ id: personId, founder: true, access_role: "editor" }],
      });
      if (typeof onFoundersSaved === "function") {
        await onFoundersSaved();
      }
      toast.success("Editor access transferred.");
    } catch (e: any) {
      toast.error(e?.message || "Failed to transfer editor access");
    } finally {
      setTransferringEditorId(null);
    }
  };

  if (compact) {
    const businessRaw = summary?.business ?? null;
    const empty =
      !businessRaw || /^not\s+mentioned\.?$/i.test(businessRaw.trim());
    const hasAnySections =
      !!summary &&
      Object.values(summary).some(
        (v) =>
          v &&
          !(v as string).trim().match(/^not\s+mentioned\.?$/i) &&
          (v as string).trim().length > 0,
      );

    return (
      <>
        <Card className="rounded-2xl border border-muted/25 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
          <CardHeader className="pb-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">
                Business Summary
              </CardTitle>
              {canEditFounders && !editingSummary && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 px-3 rounded-lg border-border text-muted-foreground hover:text-foreground hover:bg-muted/50 text-xs font-semibold gap-1.5"
                  onClick={beginEditSummary}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </Button>
              )}
            </div>
          </CardHeader>
          <CardContent className="pt-0 pb-4">
            {editingSummary ? (
              <div className="space-y-3">
                <textarea
                  className="soft-input w-full min-h-[120px] text-sm p-3 rounded-xl border bg-card/40 focus:ring-2 focus:ring-primary/20 outline-none transition-all resize-y"
                  value={summaryDraft.business ?? ""}
                  onChange={(e) =>
                    setSummaryDraft((prev) => ({
                      ...prev,
                      business: e.target.value,
                    }))
                  }
                  placeholder="Describe the core business..."
                />
                <div className="flex items-center justify-end gap-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setEditingSummary(false)}
                  >
                    Cancel
                  </Button>
                  <Button size="sm" onClick={saveSummary} disabled={saving}>
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />{" "}
                        Saving…
                      </>
                    ) : (
                      "Save"
                    )}
                  </Button>
                </div>
              </div>
            ) : empty ? (
              <p className="text-sm text-muted-foreground italic">
                No summary yet.
              </p>
            ) : (
              <div className="space-y-2">
                <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-1.5 prose-strong:font-semibold text-sm">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {businessRaw!}
                  </ReactMarkdown>
                </div>
                {hasAnySections && (
                  <div className="flex justify-end">
                    <button
                      onClick={() => setViewMoreOpen(true)}
                      className="flex items-center gap-1.5 text-xs text-tag-text/70 hover:text-tag-text transition-colors group mt-1"
                    >
                      <span className="font-medium">View full summary</span>
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-tag-text/30 group-hover:border-tag-text/60 transition-colors">
                        <ChevronsRight className="h-2.5 w-2.5" />
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Full summary sheet */}
        <Sheet open={viewMoreOpen} onOpenChange={setViewMoreOpen}>
          <SheetContent
            side="right"
            className="max-w-none sm:max-w-none w-[min(720px,95vw)] p-0 overflow-y-auto"
          >
            <SheetHeader className="px-6 py-4 border-b sticky top-0 bg-background z-10">
              <SheetTitle className="text-base font-semibold">
                Company Summary
              </SheetTitle>
            </SheetHeader>
            <div className="px-6 py-5 space-y-0">
              {sections.map(({ key, label, Icon, raw }) => {
                const sectionEmpty = isEmpty(raw);
                const md = sectionEmpty ? "" : String(raw ?? "");
                return (
                  <section key={key} className="py-5 border-t first:border-t-0">
                    <div className="flex items-center gap-3 mb-3">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground flex-shrink-0">
                        <Icon className="h-4 w-4" />
                      </span>
                      <h3 className="font-semibold text-sm">{label}</h3>
                    </div>
                    {sectionEmpty ? (
                      <p className="text-sm text-muted-foreground italic ml-10">
                        Not mentioned.
                      </p>
                    ) : (
                      <div className="ml-10 prose prose-sm max-w-none dark:prose-invert prose-p:my-2 prose-strong:font-semibold text-sm">
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>
                          {md}
                        </ReactMarkdown>
                      </div>
                    )}
                  </section>
                );
              })}

              {isInvestor && dealId && (
                <div className="pt-6 pb-2 border-t mt-2">
                  <Button
                    variant="outline"
                    className="w-full h-10 rounded-xl border-tag-text/40 bg-tag-bg/30 text-tag-text hover:bg-tag-bg hover:border-tag-text/70 text-sm font-semibold transition-all"
                    onClick={() => setShowScoreBreakdown(true)}
                  >
                    {hasAnyInvestorScore
                      ? "Edit your score"
                      : "+ Add your score"}
                  </Button>
                </div>
              )}
            </div>
          </SheetContent>
        </Sheet>

        {isInvestor && dealId && (
          <DealScoreBreakdown
            dealId={dealId}
            isOpen={showScoreBreakdown}
            onClose={() => setShowScoreBreakdown(false)}
            initialTab="my"
            onScoreUpdate={(updated) => setInvestorScoreStatus(updated)}
          />
        )}
      </>
    );
  }

  return (
    <Card className="h-full rounded-2xl border border-muted/25 shadow-[0_1px_0_rgba(0,0,0,0.04)]">
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <CardTitle className="text-base font-semibold">
              Company Summary
            </CardTitle>
            <Badge variant="secondary" className="text-[10px]" />
          </div>
          {canEditFounders && !editingSummary && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 px-2 text-xs"
              onClick={beginEditSummary}
            >
              <Pencil className="h-3.5 w-3.5 mr-1" />
              Edit Summary
            </Button>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-8">
        {/* Summary rows */}
        {!summary ? (
          <div className="text-sm text-muted-foreground">
            No summary yet. Generating…
          </div>
        ) : (
          <div>
            {sections.map(({ key, label, Icon, raw }, idx) => {
              if (editingSummary) {
                return (
                  <section key={key} className="py-5 border-t first:border-t-0">
                    <div className="flex items-center gap-3 mb-2">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Icon className="h-4 w-4" />
                      </span>
                      <h3 className="font-medium text-sm">{label}</h3>
                    </div>
                    <textarea
                      className="soft-input w-full min-h-[100px] text-sm p-3 rounded-xl border bg-card/40 focus:ring-2 focus:ring-primary/20 outline-none transition-all"
                      value={summaryDraft[key] ?? ""}
                      onChange={(e) =>
                        setSummaryDraft((prev) => ({
                          ...prev,
                          [key]: e.target.value,
                        }))
                      }
                      placeholder={`Enter ${label.toLowerCase()} details...`}
                    />
                  </section>
                );
              }

              const empty = isEmpty(raw);
              const md = empty ? "" : String(raw ?? "");
              const { lead, rest } = empty
                ? { lead: "", rest: "" }
                : splitTwo(md);
              const hasMore = !!rest.trim();
              const open = !!expanded[key];

              return (
                <section key={key} className="py-5 border-t first:border-t-0">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                        <Icon className="h-4 w-4" />
                      </span>
                      <h3 className="font-medium text-sm">{label}</h3>
                    </div>

                    {hasMore && (
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() =>
                          setExpanded((p) => ({ ...p, [key]: !p[key] }))
                        }
                      >
                        {open ? (
                          <span className="inline-flex items-center gap-1">
                            Show less <ChevronUp className="h-3.5 w-3.5" />
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">
                            Read more <ChevronDown className="h-3.5 w-3.5" />
                          </span>
                        )}
                      </Button>
                    )}
                  </div>

                  <div className="mt-2 text-sm relative">
                    {empty ? (
                      <p className="text-muted-foreground italic">
                        Not mentioned.
                      </p>
                    ) : (
                      <>
                        <div className="prose prose-sm max-w-none dark:prose-invert prose-p:my-2 prose-strong:font-semibold">
                          <ReactMarkdown
                            remarkPlugins={[remarkGfm]}
                            components={{
                              a: ({ node, ...props }) => (
                                <a
                                  {...props}
                                  rel="noopener noreferrer nofollow"
                                />
                              ),
                              h1: (p) => (
                                <h3
                                  className="text-base font-semibold"
                                  {...p}
                                />
                              ),
                              h2: (p) => (
                                <h4 className="text-sm font-semibold" {...p} />
                              ),
                              h3: (p) => (
                                <h5 className="text-sm font-medium" {...p} />
                              ),
                              table: (p) => (
                                <div className="overflow-x-auto">
                                  <table
                                    className="table-auto w-full text-xs"
                                    {...p}
                                  />
                                </div>
                              ),
                              code: (p) => (
                                <code
                                  className="px-1 py-0.5 rounded bg-muted"
                                  {...p}
                                />
                              ),
                            }}
                          >
                            {lead}
                          </ReactMarkdown>
                        </div>

                        {!open && hasMore && (
                          <div
                            aria-hidden
                            className="pointer-events-none absolute left-0 right-0 -bottom-1 h-8 bg-gradient-to-b from-transparent to-muted/60 rounded-b-md"
                          />
                        )}

                        {open && hasMore && (
                          <div className="mt-2 prose prose-sm max-w-none dark:prose-invert prose-p:my-2 prose-strong:font-semibold">
                            <ReactMarkdown remarkPlugins={[remarkGfm]}>
                              {rest}
                            </ReactMarkdown>
                          </div>
                        )}
                      </>
                    )}
                  </div>

                  {idx !== sections.length - 1 && <div className="mt-5" />}
                </section>
              );
            })}

            {editingSummary && (
              <div className="flex items-center justify-end gap-2 pt-4 border-t">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setEditingSummary(false)}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={saveSummary} disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" /> Saving…
                    </>
                  ) : (
                    "Save Summary"
                  )}
                </Button>
              </div>
            )}
          </div>
        )}

        {/* ===== Founders (cards + inline editor) ===== */}
        {!hideTeam && (
          <div className="pt-2 border-t">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-3">
                <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary text-primary-foreground">
                  <Users className="h-4 w-4" />
                </span>
                <h3 className="font-medium text-sm">Founders</h3>
              </div>

              {canEditFounders && !editing && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs"
                  onClick={beginEdit}
                >
                  <Pencil className="h-3.5 w-3.5 mr-1" />
                  Edit
                </Button>
              )}
            </div>

            {!editing ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {founderSlots.map(({ person, placeholderTitle }, idx) => {
                  const name = person
                    ? displayFullName(person.first_name, person.last_name)
                    : "—";

                  const roleText = person
                    ? person.role?.trim() || "—"
                    : placeholderTitle;

                  return (
                    <div
                      key={person?.id ?? `placeholder-${idx}`}
                      className={cn(
                        "rounded-xl border p-3 flex flex-col items-center text-center min-h-[186px] justify-between",
                        person ? "bg-card/40" : "bg-muted/20 border-dashed",
                      )}
                    >
                      <div className="w-full flex flex-col items-center">
                        <div className="mb-2">
                          {person ? (
                            <Initials
                              first={person.first_name}
                              last={person.last_name}
                              linkedin_url={person.linkedin_url}
                            />
                          ) : (
                            <div className="h-12 w-12 rounded-full bg-muted flex items-center justify-center text-muted-foreground text-sm">
                              :)
                            </div>
                          )}
                        </div>
                        <div className="text-sm font-medium w-full leading-tight">
                          {name}
                        </div>
                        <div className="text-xs text-muted-foreground mt-0.5">
                          {roleText}
                        </div>

                        {person && showEmails && person.email && (
                          <div
                            className="text-[10px] text-muted-foreground mt-1 truncate w-full px-1"
                            title={person.email}
                          >
                            {person.email}
                          </div>
                        )}

                        {!person && (
                          <div className="text-[11px] text-muted-foreground mt-2">
                            Open founder slot
                          </div>
                        )}
                      </div>

                      {person && (
                        <div className="w-full flex flex-wrap items-center justify-center gap-1.5 mt-2">
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-[10px]",
                              isCurrentDealEditor(person)
                                ? "bg-blue-50 text-blue-700 border-blue-200"
                                : "bg-zinc-50 text-zinc-600 border-zinc-200"
                                  ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                                  : "bg-muted/50 text-muted-foreground border-border",
                            )}
                          >
                            {isCurrentDealEditor(person) ? "Editor" : "Viewer"}
                          </Badge>
                          {person.is_registered && (
                            <Badge
                              variant="outline"
                              className="text-[10px] bg-badge-bg text-badge-text border-badge-text/30"
                            >
                              Active
                            </Badge>
                          )}
                        </div>
                      )}

                      {person &&
                        person.email &&
                        !person.is_registered &&
                        !isVerified && (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 mt-2 text-[10px] w-full"
                            onClick={() => {
                              if (!dealId) return;
                              dealService
                                .updateDeal(dealId, {
                                  team: [
                                    {
                                      id: person.id,
                                      first_name: person.first_name,
                                      last_name: person.last_name,
                                      email: person.email,
                                      founder: true,
                                      // @ts-ignore: send_invite is handled by backend but missing from DTO type
                                      send_invite: true, // Force send invite
                                    },
                                  ],
                                })
                                .then(() => {
                                  toast.success(
                                    `Invitation sent to ${person.first_name || "founder"}.`,
                                  );
                                  if (onFoundersSaved) onFoundersSaved();
                                })
                                .catch((e) => {
                                  toast.error(
                                    e.message || "Failed to send invitation",
                                  );
                                });
                            }}
                          >
                            <Send className="h-3 w-3 mr-1" />
                            Invite
                          </Button>
                        )}
                      {person &&
                        canTransferEditor &&
                        !isCurrentDealEditor(person) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 mt-2 text-[10px] w-full"
                            disabled={transferringEditorId === person.id}
                            onClick={() => assignEditor(person.id)}
                          >
                            {transferringEditorId === person.id ? (
                              <Loader2 className="h-3 w-3 mr-1 animate-spin" />
                            ) : null}
                            Make Editor
                          </Button>
                        )}
                      {person &&
                        canTransferEditor &&
                        isCurrentDealEditor(person) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            className="h-7 mt-2 text-[10px] w-full"
                            disabled
                          >
                            Current Admin
                          </Button>
                        )}
                    </div>
                  );
                })}
              </div>
            ) : (
              // ===== Edit mode =====
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {draft.map((f, idx) => (
                    <div
                      key={f.id ?? `draft-${idx}`}
                      className={cn(
                        "rounded-xl border p-3 space-y-2 relative transition-all",
                        f._delete
                          ? "opacity-50 bg-destructive/5 border-destructive/20"
                          : "bg-card",
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center text-muted-foreground text-sm">
                            {((f.first_name ?? "") + (f.last_name ?? "")).trim()
                              ? `${(f.first_name ?? "").slice(0, 1)}${(f.last_name ?? "").slice(0, 1)}`.toUpperCase()
                              : "•"}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            Founder
                          </div>
                        </div>

                        {/* Delete / Undo Button */}
                        {(f.id ||
                          f.first_name ||
                          f.last_name ||
                          f.email ||
                          f.role) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(
                              "h-7 w-7",
                              f._delete
                                ? "text-primary hover:text-primary-foreground hover:bg-primary"
                                : "text-muted-foreground hover:text-destructive hover:bg-destructive/10",
                            )}
                            onClick={() => {
                              setDraft((d) => {
                                const cp = structuredClone(d);
                                if (cp[idx].id) {
                                  cp[idx]._delete = !cp[idx]._delete;
                                } else {
                                  // New row: just remove it if empty, but here we probably want to just clear it or remove from array
                                  // Let's simplify: if it's a new row, we can just remove it from the array if the user wants
                                  cp.splice(idx, 1);
                                }
                                return cp;
                              });
                            }}
                            title={
                              f._delete ? "Undo removal" : "Remove founder"
                            }
                          >
                            {f._delete ? (
                              <RotateCcw className="h-4 w-4" />
                            ) : (
                              <Trash2 className="h-4 w-4" />
                            )}
                          </Button>
                        )}
                      </div>

                      <div
                        className={cn(
                          "space-y-2",
                          f._delete && "pointer-events-none",
                        )}
                      >
                        {f._delete && (
                          <div className="absolute inset-0 flex items-center justify-center z-10">
                            <Badge variant="destructive" className="shadow-sm">
                              Marked for removal
                            </Badge>
                          </div>
                        )}
                        <Input
                          placeholder="First name"
                          value={f.first_name ?? ""}
                          onChange={(e) =>
                            setDraft((d) => {
                              const cp = structuredClone(d);
                              cp[idx].first_name = e.target.value;
                              return cp;
                            })
                          }
                        />
                        <Input
                          placeholder="Last name"
                          value={f.last_name ?? ""}
                          onChange={(e) =>
                            setDraft((d) => {
                              const cp = structuredClone(d);
                              cp[idx].last_name = e.target.value;
                              return cp;
                            })
                          }
                        />
                        <Input
                          placeholder="Role (e.g., CEO)"
                          value={f.role ?? ""}
                          onChange={(e) =>
                            setDraft((d) => {
                              const cp = structuredClone(d);
                              cp[idx].role = e.target.value;
                              return cp;
                            })
                          }
                        />

                        <Input
                          placeholder="Email"
                          type="email"
                          value={f.email ?? ""}
                          onChange={(e) =>
                            setDraft((d) => {
                              const cp = structuredClone(d);
                              cp[idx].email = e.target.value;
                              return cp;
                            })
                          }
                        />
                        <div className="flex items-center justify-between rounded-md border px-2 py-1">
                          <div className="text-xs text-muted-foreground">
                            Editor access
                          </div>
                          <Switch
                            checked={f.access_role === "editor"}
                            disabled={!f.id || !!f._delete}
                            onCheckedChange={(checked) =>
                              setDraft((d) => {
                                const cp = structuredClone(d);
                                cp.forEach((row, i) => {
                                  if (i === idx) {
                                    cp[i].access_role = checked
                                      ? "editor"
                                      : "viewer";
                                  } else if (checked) {
                                    cp[i].access_role = "viewer";
                                  }
                                });
                                return cp;
                              })
                            }
                          />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setDraft((d) => {
                        // add an extra empty slot only if we have <4
                        if (d.length >= 4) return d;
                        return [
                          ...d,
                          {
                            founder: true,
                            first_name: "",
                            last_name: "",
                            role: "",
                          },
                        ];
                      })
                    }
                    disabled={draft.length >= 4}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add founder
                  </Button>

                  <div className="flex gap-2">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditing(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={save}
                      disabled={saving || !dealId}
                    >
                      {saving ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />{" "}
                          Saving…
                        </>
                      ) : (
                        "Save"
                      )}
                    </Button>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  Tip: leave a placeholder row empty to ignore it. Setting role
                  is optional; unknown roles show as “—”.
                </p>
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
