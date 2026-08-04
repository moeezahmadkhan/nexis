import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { sectorService, SectorSuggestionListItem, SectorSuggestionStatusFE, SectorOption } from "@/services/sectorService";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Input } from "@/components/ui/input";

import { Check, X, RefreshCw, ShieldAlert, Filter, ChevronsUpDown, Brain, Link2 } from "lucide-react";
import { Link } from "react-router-dom";
/* ---------- helpers ---------- */

const formatWhen = (iso?: string) => {
  if (!iso) return "—";
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  const mins = Math.round(abs / 60000);
  if (mins < 60) return rtf.format(-Math.sign(diff) * mins, "minute");
  const hours = Math.round(mins / 60);
  if (hours < 24) return rtf.format(-Math.sign(diff) * hours, "hour");
  const days = Math.round(hours / 24);
  if (days <= 7) return rtf.format(-Math.sign(diff) * days, "day");
  return d.toLocaleString();
};

const statusBadge = (s: SectorSuggestionStatusFE) => {
  const v = s.toLowerCase();
  if (v === "approved") return <Badge className="bg-badge-bg text-badge-text border border-badge-text/20">approved</Badge>;
  if (v === "rejected") return <Badge className="bg-destructive/10 text-destructive border-destructive/40/20">rejected</Badge>;
  return <Badge variant="secondary">pending</Badge>;
};

/* ---------- page ---------- */

const AdminSectorSuggestions = () => {
  const { roleTags } = useAuth();
  const { toast } = useToast();

  const isAdmin = !!roleTags.isAdmin;

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<SectorSuggestionListItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<"all" | SectorSuggestionStatusFE>("all");
  const [search, setSearch] = useState("");

  const [sectors, setSectors] = useState<SectorOption[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [detailsTarget, setDetailsTarget] = useState<SectorSuggestionListItem | null>(null);

  // dialogs
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveTarget, setApproveTarget] = useState<SectorSuggestionListItem | null>(null);
  const [approveMode, setApproveMode] = useState<"map" | "create">("map");
  const [approveSectorId, setApproveSectorId] = useState<string>("");
  const [approveNote, setApproveNote] = useState("");
  const [approveSaving, setApproveSaving] = useState(false);

  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectTarget, setRejectTarget] = useState<SectorSuggestionListItem | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rejectSaving, setRejectSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const q = filter === "all" ? undefined : { status: filter };
      const [suggestions, opts] = await Promise.all([
        sectorService.listSuggestions(q),
        sectorService.getSectorOptions(),
      ]);
      setRows(suggestions);
      setSectors(opts);
    } catch (err: any) {
      setError(err?.message || "Failed to load sector suggestions");
    } finally {
      setLoading(false);
    }
  };

  const openDetails = (row: SectorSuggestionListItem) => {
    setDetailsTarget(row);
    setDetailsOpen(true);
  };

  useEffect(() => {
    if (!isAdmin) return;
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, filter]);

  const filteredRows = useMemo(() => {
    const txt = search.trim().toLowerCase();
    if (!txt) return rows;
    return rows.filter((r) =>
      [r.name, r.denormalized_name, r.mapped_sector?.name, r.mapped_sector?.denormalized_name]
        .filter(Boolean)
        .some((s) => s!.toLowerCase().includes(txt))
    );
  }, [rows, search]);

  const onRefresh = async () => {
    try {
      setRefreshing(true);
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const openApprove = (row: SectorSuggestionListItem) => {
    setApproveTarget(row);
    setApproveOpen(true);
    setApproveMode("map");
    setApproveSectorId("");
    setApproveNote("");
  };

  const submitApprove = async () => {
    if (!approveTarget) return;
    if (approveMode === "map" && !approveSectorId) {
      toast({ title: "Pick a sector", description: "Select an existing sector to map to.", variant: "destructive" });
      return;
    }
    try {
      setApproveSaving(true);
      await sectorService.approveSuggestion(approveTarget.id, {
        map_to_sector_id: approveMode === "map" ? approveSectorId : undefined,
        create_new: approveMode === "create",
        reviewer_note: approveNote || undefined,
      });
      toast({ title: "Suggestion approved", description: approveMode === "map" ? "Mapped to existing sector." : "New sector created." });
      setApproveOpen(false);
      await load();
    } catch (err: any) {
      toast({ title: "Approve failed", description: err?.message || "Something went wrong", variant: "destructive" });
    } finally {
      setApproveSaving(false);
    }
  };

  const openReject = (row: SectorSuggestionListItem) => {
    setRejectTarget(row);
    setRejectNote("");
    setRejectOpen(true);
  };

  const submitReject = async () => {
    if (!rejectTarget) return;
    try {
      setRejectSaving(true);
      await sectorService.rejectSuggestion(rejectTarget.id, { reviewer_note: rejectNote || undefined });
      toast({ title: "Suggestion rejected" });
      setRejectOpen(false);
      await load();
    } catch (err: any) {
      toast({ title: "Reject failed", description: err?.message || "Something went wrong", variant: "destructive" });
    } finally {
      setRejectSaving(false);
    }
  };

  /* ---------- access guard ---------- */
  if (!isAdmin) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldAlert className="h-5 w-5 text-amber" />
          <h1 className="text-2xl font-bold">Admins Only</h1>
        </div>
        <Card>
          <CardContent className="py-10 text-center text-muted-foreground">
            You don’t have permission to view sector suggestions.
          </CardContent>
        </Card>
      </div>
    );
  }

  /* ---------- UI ---------- */
  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-3xl font-bold">Sector Suggestions</h1>
          <p className="text-muted-foreground">Review, approve, or reject proposed sectors</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" onClick={onRefresh} disabled={refreshing}>
            <RefreshCw className="h-4 w-4 mr-2" />
            {refreshing ? "Refreshing…" : "Refresh"}
          </Button>
        </div>
      </div>

      <Card>
        <CardHeader className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <CardTitle>Suggestions</CardTitle>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between">
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <Select value={filter} onValueChange={(v) => setFilter(v as any)}>
                <SelectTrigger className="w-[160px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="pending">Pending</SelectItem>
                  <SelectItem value="approved">Approved</SelectItem>
                  <SelectItem value="rejected">Rejected</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="flex items-center gap-2">
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name / denormalized"
                className="w-[260px]"
              />
              <ChevronsUpDown className="h-4 w-4 text-muted-foreground" />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="py-10 text-center">Loading…</div>
          ) : error ? (
            <div className="py-10 text-center text-destructive">{error}</div>
          ) : filteredRows.length === 0 ? (
            <div className="py-10 text-center text-muted-foreground">No suggestions</div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Suggested Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Mapped Sector</TableHead>
                  <TableHead>ML</TableHead>
                  <TableHead>Startups</TableHead>
                  <TableHead>Submitted</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRows.map((r) => {
                  return (
                    <TableRow key={r.id}>
                      <TableCell>
                        <div className="flex flex-col">
                          <span className="font-medium">{r.name}</span>
                          <span className="text-xs text-muted-foreground">{r.denormalized_name}</span>
                        </div>
                      </TableCell>

                      <TableCell>{statusBadge(r.status)}</TableCell>

                      <TableCell>
                        {r.mapped_sector ? (
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary">{r.mapped_sector.name}</Badge>
                            <span className="text-xs text-muted-foreground">{r.mapped_sector.denormalized_name}</span>
                          </div>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>

                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Brain className="h-4 w-4 text-muted-foreground" />
                          <div className="flex flex-col">
                            <span className="text-sm">{r.ml?.decision || "—"}</span>
                            <span className="text-xs text-muted-foreground">
                              {r.ml?.confidence != null ? `conf: ${Math.round((r.ml.confidence as number) * 100)}%` : "—"}
                            </span>
                          </div>
                        </div>
                      </TableCell>

                      <TableCell>
                        {r.pitch_decks && r.pitch_decks.length > 0 ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="px-1 h-auto"
                            onClick={() => openDetails(r)}
                          >
                            <div className="flex items-center gap-2">
                              <Link2 className="h-4 w-4 text-muted-foreground" />
                              <span className="text-sm">
                                {r.pitch_decks.length} startup{r.pitch_decks.length > 1 ? "s" : ""}
                              </span>
                              {/* Optional: show first startup name inline */}
                              {r.pitch_decks[0]?.startup_name && (
                                <span className="text-xs text-muted-foreground">
                                  · {r.pitch_decks[0].startup_name}
                                </span>
                              )}
                            </div>
                          </Button>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>

                      <TableCell className="whitespace-nowrap">{formatWhen(r.created_at)}</TableCell>

                      <TableCell className="text-right space-x-2">
                        {r.status === "pending" ? (
                          <>
                            <Button size="sm" onClick={() => openApprove(r)}>
                              <Check className="h-4 w-4 mr-1" /> Approve
                            </Button>
                            <Button size="sm" variant="outline" onClick={() => openReject(r)}>
                              <X className="h-4 w-4 mr-1" /> Reject
                            </Button>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Startup / pitch-deck details dialog */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Related startups</DialogTitle>
            <DialogDescription>
              {detailsTarget ? (
                <>
                  Sector suggestion:{" "}
                  <span className="font-medium">{detailsTarget.name}</span>{" "}
                  <span className="text-muted-foreground">
                    ({detailsTarget.denormalized_name})
                  </span>
                </>
              ) : null}
            </DialogDescription>
          </DialogHeader>

          {detailsTarget?.pitch_decks && detailsTarget.pitch_decks.length > 0 ? (
            <div className="space-y-4">
              {detailsTarget.pitch_decks.map((pd) => (
                <div
                  key={pd.id}
                  className="border rounded-md p-3 flex flex-col gap-1"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-medium">
                        {pd.startup_name || "Unknown startup"}
                      </div>
                      {pd.one_liner && (
                        <div className="text-sm text-muted-foreground">
                          {pd.one_liner}
                        </div>
                      )}
                    </div>

                    {pd.deal_id && (
                      <Button asChild variant="outline" size="sm">
                        {/* adjust route to whatever your deal page is */}
                        <Link to={`/deals/${pd.deal_id}`}>View deal</Link>

                      </Button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground mt-1">
                    <span>Pitch deck ID: {pd.id}</span>
                    {pd.ml_sector_value && (
                      <span>ML sector: {pd.ml_sector_value}</span>
                    )}
                    <span>Uploaded: {formatWhen(pd.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="py-6 text-center text-muted-foreground">
              No startups / pitch decks linked to this suggestion yet.
            </div>
          )}
        </DialogContent>
      </Dialog>


      {/* Approve dialog */}
      <Dialog open={approveOpen} onOpenChange={setApproveOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Approve suggestion</DialogTitle>
            <DialogDescription>
              {approveTarget ? (
                <>
                  <span className="font-medium">{approveTarget.name}</span>{" "}
                  <span className="text-muted-foreground">({approveTarget.denormalized_name})</span>
                </>
              ) : null}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <RadioGroup
              value={approveMode}
              onValueChange={(v: "map" | "create") => setApproveMode(v)}
              className="grid grid-cols-2 gap-2"
            >
              <div className="flex items-center space-x-2 border rounded-md p-3">
                <RadioGroupItem value="map" id="map" />
                <Label htmlFor="map">Map to existing</Label>
              </div>
              <div className="flex items-center space-x-2 border rounded-md p-3">
                <RadioGroupItem value="create" id="create" />
                <Label htmlFor="create">Create new</Label>
              </div>
            </RadioGroup>

            {approveMode === "map" && (
              <div className="space-y-1">
                <Label className="text-xs text-muted-foreground">Existing Sector</Label>
                <Select value={approveSectorId} onValueChange={setApproveSectorId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a sector" />
                  </SelectTrigger>
                  <SelectContent className="max-h-[320px]">
                    {sectors.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name} <span className="text-muted-foreground">({s.denormalized_name})</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Reviewer note (optional)</Label>
              <Textarea
                placeholder="Why are you approving this? (optional)"
                value={approveNote}
                onChange={(e) => setApproveNote(e.target.value)}
                rows={3}
              />
            </div>

            <Separator />

            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setApproveOpen(false)}>Cancel</Button>
              <Button onClick={submitApprove} disabled={approveSaving}>
                {approveSaving ? "Approving…" : "Approve"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Reject dialog */}
      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Reject suggestion</DialogTitle>
            <DialogDescription>
              {rejectTarget ? (
                <>
                  <span className="font-medium">{rejectTarget.name}</span>{" "}
                  <span className="text-muted-foreground">({rejectTarget.denormalized_name})</span>
                </>
              ) : null}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <Label className="text-xs text-muted-foreground">Reason (optional)</Label>
            <Textarea
              placeholder="Provide a brief reason (optional)"
              value={rejectNote}
              onChange={(e) => setRejectNote(e.target.value)}
              rows={4}
            />
            <Separator />
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => setRejectOpen(false)}>Cancel</Button>
              <Button variant="destructive" onClick={submitReject} disabled={rejectSaving}>
                {rejectSaving ? "Rejecting…" : "Reject"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminSectorSuggestions;
