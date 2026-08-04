import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { dealService, DEAL_PIPELINE_STAGES } from "@/services/dealService";
import { getUnverifiedForFounder } from "@/services/pitchDeckService";
import { Calendar, Grid, LayoutList, Plus, Search, MapPin } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

const formatDate = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString();
};

const MyDeals = () => {
  const { user, roleTags } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [founderCanCreateDeal, setFounderCanCreateDeal] = useState(false);

  const [searchTerm, setSearchTerm] = useState("");
  const [sectorFilter, setSectorFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"updated_desc" | "company_asc" | "stage_asc">("updated_desc");

  const [view, setView] = useState<"list" | "kanban">("list");

  // fetch deals
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        setError(null);
        const data = await dealService.getAllDeals();

        // For now: only "my" deals (deals uploaded by me or added to pipeline)
        const mine = (data ?? []).filter((d: any) =>
          d.my_is_owner === true || d.my_in_pipeline === true || d.my_is_uploader === true
        );
        setRows(mine);
      } catch (e: any) {
        console.error(e);
        setError(e?.message || "Failed to load deals");
        toast({ title: "Failed to load My Deals", description: String(e?.message || e) });
      } finally {
        setLoading(false);
      }
    })();
  }, [user?.id, toast]);

  useEffect(() => {
    if (!roleTags.isFounder || !user?.id) {
      setFounderCanCreateDeal(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const [ownedDeals, unverifiedDecks] = await Promise.all([
          dealService.getDealsByUser(user.id),
          getUnverifiedForFounder(),
        ]);
        if (!cancelled) {
          setFounderCanCreateDeal(ownedDeals.length === 0 && unverifiedDecks.length === 0);
        }
      } catch {
        if (!cancelled) setFounderCanCreateDeal(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [roleTags.isFounder, user?.id]);

  const sectors = useMemo(() => {
    const set = new Set<string>();
    rows.forEach((r) => r.sector_name && set.add(r.sector_name));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [rows]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return rows.filter((r) => {
      const matchesSearch =
        !q ||
        r.startup_name?.toLowerCase().includes(q) ||
        r.one_liner?.toLowerCase().includes(q) ||
        r.sector_name?.toLowerCase().includes(q);
      const matchesSector = sectorFilter === "all" || r.sector_name === sectorFilter;
      const matchesStage = stageFilter === "all" || (r.ui_stage ?? "New Deal") === stageFilter;
      return matchesSearch && matchesSector && matchesStage;
    });
  }, [rows, searchTerm, sectorFilter, stageFilter]);

  const sorted = useMemo(() => {
    const arr = [...filtered];
    switch (sortBy) {
      case "company_asc":
        arr.sort((a, b) => (a.startup_name || "").localeCompare(b.startup_name || ""));
        break;
      case "stage_asc":
        arr.sort((a, b) => ((a.stage || "").localeCompare(b.stage || "")));
        break;
      default:
        arr.sort((a, b) => {
          const at = a.last_updated ? new Date(a.last_updated).getTime() : 0;
          const bt = b.last_updated ? new Date(b.last_updated).getTime() : 0;
          return bt - at;
        });
    }
    return arr;
  }, [filtered, sortBy]);

  const onOpenDeal = (id: string) => navigate(`/deals/${id}`);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold">My Deals</h1>
          <p className="text-muted-foreground mt-1">
            Deals you’ve uploaded or added to your pipeline.
          </p>
        </div>
        <div className="flex items-center gap-3">
          {roleTags.isFounder && founderCanCreateDeal && (
            <Link to="/deals/new">
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                New Deal
              </Button>
            </Link>
          )}
          <div className="flex border rounded-md overflow-hidden">
            <Button
              variant={view === "list" ? "default" : "ghost"}
              onClick={() => setView("list")}
              className="rounded-none"
              title="List view"
            >
              <LayoutList className="h-4 w-4" />
            </Button>
            <Button
              variant={view === "kanban" ? "default" : "ghost"}
              onClick={() => setView("kanban")}
              className="rounded-none"
              title="Kanban view"
            >
              <Grid className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </div>

      {/* Filters */}
      <Card className="soft-card">
        <CardContent className="pt-6">
          <div className="flex flex-col xl:flex-row gap-4 items-center">
            {/* search */}
            <div className="relative flex-1 max-w-md w-full">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search by company, sector, tags…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>

            {/* sector filter */}
            <Select value={sectorFilter} onValueChange={setSectorFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filter by sector" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sectors</SelectItem>
                {sectors.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* stage filter */}
            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Pipeline stage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Stages</SelectItem>
                {DEAL_PIPELINE_STAGES.map((s) => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* sort */}
            <Select value={sortBy} onValueChange={(v: any) => setSortBy(v)}>
              <SelectTrigger className="w-[220px]">
                <SelectValue placeholder="Sort by" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="updated_desc">Sort: Last Updated</SelectItem>
                <SelectItem value="company_asc">Sort: Company A→Z</SelectItem>
                <SelectItem value="stage_asc">Sort: Stage</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Body */}
      {loading ? (
        <Card className="soft-card">
          <CardContent className="py-10 text-center text-muted-foreground">Loading…</CardContent>
        </Card>
      ) : error ? (
        <Card className="soft-card">
          <CardContent className="py-10 text-center text-destructive">{error}</CardContent>
        </Card>
      ) : sorted.length === 0 ? (
        <Card className="soft-card">
          <CardContent className="py-10 text-center text-muted-foreground">No deals found.</CardContent>
        </Card>
      ) : view === "list" ? (
        <Card className="soft-card">
          <CardHeader>
            <CardTitle>My Deals ({sorted.length})</CardTitle>
            <CardDescription>
              All deals you’re directly associated with
            </CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto pretty-scroll">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Company</TableHead>
                  <TableHead>Sector</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Pipeline Stage</TableHead>
                  <TableHead>Last Updated</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.map((d) => {
                  const location = [d.country, d.region].filter(Boolean).join(", ");
                  return (
                    <TableRow
                      key={d.id}
                      onClick={() => onOpenDeal(d.id)}
                      className="hover:bg-muted/40 cursor-pointer transition"
                    >
                      <TableCell>
                        <div className="font-medium">{d.startup_name}</div>
                        <div className="text-sm text-muted-foreground line-clamp-1">
                          {d.one_liner || "—"}
                        </div>
                        {location && (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <MapPin className="h-3.5 w-3.5" />
                            <span>{location}</span>
                          </div>
                        )}
                      </TableCell>
                      <TableCell>{d.sector_name ? <Badge variant="secondary">{d.sector_name}</Badge> : "—"}</TableCell>
                      <TableCell>{d.stage ? <Badge variant="outline">{String(d.stage)}</Badge> : "—"}</TableCell>
                      <TableCell>{d.ui_stage ?? "—"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">{formatDate(d.last_updated)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : (
        // Kanban View
        <div className="grid gap-4 grid-cols-1 md:grid-cols-6">
          {DEAL_PIPELINE_STAGES.map((stage) => {
            const stageDeals = sorted.filter((d) => (d.ui_stage ?? "New Deal") === stage);
            return (
              <Card key={stage} className="soft-card overflow-hidden">
                <CardHeader className="py-3">
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-base">{stage}</CardTitle>
                    <Badge variant="secondary">{stageDeals.length}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-2 min-h-[120px]">
                  {stageDeals.length === 0 ? (
                    <div className="text-sm text-muted-foreground py-6 text-center">No deals</div>
                  ) : (
                    stageDeals.map((d) => (
                      <div
                        key={d.id}
                        className="rounded-md border bg-background p-3 hover:bg-muted/40 cursor-pointer transition"
                        onClick={() => onOpenDeal(d.id)}
                      >
                        <div className="font-medium text-sm">{d.startup_name}</div>
                        <div className="text-xs text-muted-foreground line-clamp-2 mt-1">
                          {d.one_liner || "—"}
                        </div>
                        <div className="flex items-center gap-1 mt-2 flex-wrap">
                          {d.sector_name && <Badge variant="secondary">{d.sector_name}</Badge>}
                          {d.stage && <Badge variant="outline" className="uppercase">{d.stage}</Badge>}
                        </div>
                      </div>
                    ))
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default MyDeals;
