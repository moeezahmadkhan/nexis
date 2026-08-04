import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"; // NEW

import { dealService, DealListItemDto, DEAL_PIPELINE_STAGES } from "@/services/dealService";
import { Calendar, Filter, Grid, LayoutList, Plus, Search, Upload, Eye, BarChart3 } from "lucide-react";
import { ConnectionsTab } from "./ConnectionsTab"; // NEW

type DealRow = DealListItemDto & {
  funding_goal_display?: string | null;
  founder_user_id?: string;
};

const formatDate = (iso?: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString();
};

const Dashboard = () => {
  const { user, roleTags } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  // Loading / data
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<DealRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  // UI state
  const [view, setView] = useState<"grid" | "list">("grid");
  const [searchTerm, setSearchTerm] = useState("");
  const [sectorFilter, setSectorFilter] = useState("all");
  const [stageFilter, setStageFilter] = useState("all");

  // Fetch deals (same style as Deals page)
  useEffect(() => {
    (async () => {
      try {
        setLoading(true);
        const data = await dealService.getDealsByUser(user.id);
        setRows(data as DealRow[]);
      } catch (e: any) {
        console.error(e);
        setError(e?.message || "Failed to load deals");
        toast({ title: "Failed to load deals", description: String(e?.message || e) });
      } finally {
        setLoading(false);
      }
    })();
  }, [toast, user.id]);

  // Founder scoping (same logic used on Deals)
  const isFounderOnlyView =
    roleTags.isFounder && !roleTags.isAdmin && !roleTags.isInvestor && !roleTags.isConnector;

  const scopedRows = useMemo(() => {
    if (!isFounderOnlyView) return rows;
    if (!rows.length || rows.every(r => typeof (r as any).founder_user_id === "undefined")) {
      return rows; // until backend includes founder_user_id in list DTO
    }
    return rows.filter(r => (r as any).founder_user_id === user?.id);
  }, [isFounderOnlyView, rows, user?.id]);

  // Derived filter options
  const sectors = useMemo(() => {
    const set = new Set<string>();
    scopedRows.forEach(r => { if (r.sector_name) set.add(r.sector_name); });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [scopedRows]);

  const stages = useMemo(() => DEAL_PIPELINE_STAGES as readonly string[], []);

  // Filtering
  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return scopedRows.filter(r => {
      const matchesSearch =
        !q ||
        r.startup_name?.toLowerCase().includes(q) ||
        r.one_liner?.toLowerCase().includes(q) ||
        r.sector_name?.toLowerCase().includes(q) ||
        (r.tags || []).some(t => t.toLowerCase().includes(q));

      const matchesSector = sectorFilter === "all" || r.sector_name === sectorFilter;
      const stageLabel = (r.diligence_stage ?? "Unassigned");
      const matchesStage = stageFilter === "all" || stageLabel === stageFilter;

      return matchesSearch && matchesSector && matchesStage;
    });
  }, [scopedRows, searchTerm, sectorFilter, stageFilter]);

  // Quick stats
  const totalDeals = scopedRows.length;
  const updatedThisMonth = useMemo(() => {
    const now = new Date();
    const m = now.getMonth();
    const y = now.getFullYear();
    return scopedRows.filter(r => {
      const d = r.last_updated ? new Date(r.last_updated) : null;
      return d && d.getMonth() === m && d.getFullYear() === y;
    }).length;
  }, [scopedRows]);

  const uniqueSectors = useMemo(() => sectors.length, [sectors]);

  const onOpenDeal = (dealId: string) => navigate(`/deals/${dealId}`);

  // MAIN RENDER CONTENT (Deals List) - Refactored into a variable for Tabs usage
  const DealsContent = (
    <div className="space-y-8">
      {/* Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        <Card className="hover:shadow-md transition-shadow duration-200">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
            <CardTitle className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
              Total Deals
            </CardTitle>
            <Upload className="h-5 w-5 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{totalDeals}</div>
            <p className="text-sm text-muted-foreground mt-1">Current scope</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Updated This Month</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{updatedThisMonth}</div>
            <p className="text-xs text-muted-foreground">Based on last update</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Unique Sectors</CardTitle>
            <BarChart3 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{uniqueSectors}</div>
            <p className="text-xs text-muted-foreground">Across your deals</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">View</CardTitle>
            <Grid className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="flex gap-2">
            <Button
              variant={view === "grid" ? "default" : "outline"}
              onClick={() => setView("grid")}
              className="flex-1"
            >
              <Grid className="h-4 w-4 mr-2" />
              Grid
            </Button>
            <Button
              variant={view === "list" ? "default" : "outline"}
              onClick={() => setView("list")}
              className="flex-1"
            >
              <LayoutList className="h-4 w-4 mr-2" />
              List
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-col sm:flex-row gap-4 items-center">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground h-4 w-4" />
              <Input
                placeholder="Search by company, sector, tags…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>

            <Select value={sectorFilter} onValueChange={setSectorFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filter by sector" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Sectors</SelectItem>
                {sectors.map(sector => (
                  <SelectItem key={sector} value={sector}>{sector}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select value={stageFilter} onValueChange={setStageFilter}>
              <SelectTrigger className="w-[200px]">
                <SelectValue placeholder="Filter by stage" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Pipeline Stages</SelectItem>
                {stages.map(s => (
                  <SelectItem key={s} value={s}>{s}</SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button variant="outline">
              <Filter className="mr-2 h-4 w-4" />
              More Filters
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Body */}
      {loading ? (
        <Card><CardContent className="py-10 text-center">Loading…</CardContent></Card>
      ) : error ? (
        <Card><CardContent className="py-10 text-center text-destructive">{error}</CardContent></Card>
      ) : filtered.length === 0 ? (
        <Card className="text-center py-12">
          <CardContent>
            {searchTerm || sectorFilter !== "all" || stageFilter !== "all" ? (
              <>
                <Search className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                <CardTitle className="mb-2">No deals found</CardTitle>
                <CardDescription>Try adjusting your search or filters.</CardDescription>
              </>
            ) : (
              <>
                <Upload className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                <CardTitle className="mb-2">No deals yet</CardTitle>
                <CardDescription className="mb-6">
                  {roleTags.isAdmin
                    ? "No deals have been uploaded to the platform yet."
                    : "Get started by uploading your first pitch deck to create a deal."}
                </CardDescription>
                {roleTags.isFounder && (
                  <Link to="/deals/new">
                    <Button>
                      <Plus className="mr-2 h-4 w-4" />
                      Create Your First Deal
                    </Button>
                  </Link>
                )}
              </>
            )}
          </CardContent>
        </Card>
      ) : view === "list" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {filtered.length} {filtered.length === 1 ? "Deal" : "Deals"}
            </CardTitle>
            <CardDescription>
              {searchTerm || sectorFilter !== "all" || stageFilter !== "all"
                ? "Filtered results"
                : "All deals in scope"}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {filtered.map((d) => (
              <button
                key={d.id}
                onClick={() => onOpenDeal(d.id)}
                className="w-full text-left rounded-md border p-4 hover:bg-muted/50 transition"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold">{d.startup_name}</div>
                    <div className="text-sm text-muted-foreground line-clamp-2">{d.one_liner || "-"}</div>
                  </div>
                  <Badge variant="secondary">{d.diligence_stage ?? "Unassigned"}</Badge>
                </div>
                <div className="flex items-center gap-2 mt-2 flex-wrap">
                  {d.sector_name && <Badge variant="secondary">{d.sector_name}</Badge>}
                  {d.stage && <Badge variant="outline">{d.stage}</Badge>}
                  {d.funding_goal_display && <Badge variant="outline">Goal: {d.funding_goal_display}</Badge>}
                </div>
                <div className="flex justify-between text-xs text-muted-foreground mt-2">
                  <span>Updated: {formatDate(d.last_updated) || "-"}</span>
                  <span>{Array.isArray(d.tags) && d.tags.length > 0 ? `${d.tags.length} tag(s)` : "No tags"}</span>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 xl:grid-cols-3 gap-6">
          {filtered.map((d) => (
            <Card key={d.id} className="hover:shadow-md transition-shadow cursor-pointer">
              <CardHeader>
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-lg">{d.startup_name}</CardTitle>
                    <CardDescription className="mt-1">{d.one_liner || "-"}</CardDescription>
                  </div>
                  <Badge variant="secondary">{d.diligence_stage ?? "Unassigned"}</Badge>
                </div>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Sector</span>
                    <span className="text-sm font-medium">{d.sector_name || "-"}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">Updated</span>
                    <span className="text-sm">{formatDate(d.last_updated) || "-"}</span>
                  </div>
                  {Array.isArray(d.tags) && d.tags.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {d.tags.slice(0, 4).map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-xs">
                          {tag}
                        </Badge>
                      ))}
                      {d.tags.length > 4 && (
                        <Badge variant="secondary" className="text-xs">+{d.tags.length - 4}</Badge>
                      )}
                    </div>
                  )}
                  <div className="pt-2">
                    <Link to={`/deals/${d.id}`}>
                      <Button variant="outline" className="w-full">
                        <Eye className="h-4 w-4 mr-2" />
                        View Deal
                      </Button>
                    </Link>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );

  return (
    <div className="p-8 space-y-8 bg-background min-h-full">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-4xl font-bold tracking-tight">
            {roleTags.isAdmin ? "Admin Dashboard" : "My Dashboard"}
          </h1>
          <p className="text-lg text-muted-foreground mt-2">
            {isFounderOnlyView
              ? "Your startup’s deals overview"
              : roleTags.isAdmin
                ? "Platform overview and deal activity"
                : (roleTags.isInvestor || roleTags.isConnector)
                  ? "Browse and track opportunities"
                  : "All deals in your scope"}
          </p>
        </div>
        {roleTags.isFounder && (
          <Link to="/deals/new">
            <Button size="lg" className="h-12 px-6 text-base font-medium">
              <Plus className="mr-2 h-5 w-5" />
              New Deal
            </Button>
          </Link>
        )}
      </div>

      {/* Tabs for Founders */}
      {isFounderOnlyView ? (
        <Tabs defaultValue="deals" className="space-y-6">
          <TabsList>
            <TabsTrigger value="deals">My Deals</TabsTrigger>
            <TabsTrigger value="connections">Connections</TabsTrigger>
          </TabsList>
          
          <TabsContent value="deals">
            {DealsContent}
          </TabsContent>
          
          <TabsContent value="connections">
            <ConnectionsTab />
          </TabsContent>
        </Tabs>
      ) : (
        /* Standard View for Investors/Admins */
        DealsContent
      )}
    </div>
  );
};

export default Dashboard;
