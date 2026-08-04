// src/pages/Stats.tsx
import { useEffect, useMemo, useState } from "react";
import { statsService, PlatformStats } from "@/services/statsService";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Loader2,
  BarChart3,
  Users,
  Building2,
  Rocket,
  FileSpreadsheet,
  RefreshCw,
  PieChart as PieIcon,
  ListTree,
  MapPin,
} from "lucide-react";

/* -------------------------------------------------------------------------- */
/*                         Responsive CSS Bar List (no SVG)                   */
/* -------------------------------------------------------------------------- */
function BarList({
  data,
  max = Math.max(1, ...data.map(d => d.value)),
  showCount = true,
}: {
  data: { label: string; value: number }[];
  max?: number;
  showCount?: boolean;
}) {
  return (
    <div className="space-y-2">
      {data.map((d, i) => {
        const pct = Math.max(0, Math.min(100, (d.value / max) * 100));
        return (
          <div key={i} className="w-full">
            <div className="flex items-center justify-between mb-1">
              <span className="text-sm text-muted-foreground">{d.label}</span>
              {showCount && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-muted text-foreground">
                  {d.value}
                </span>
              )}
            </div>
            <div className="h-3 w-full rounded-full bg-muted/60">
              <div
                className="h-3 rounded-full bg-primary"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 Stat Card                                  */
/* -------------------------------------------------------------------------- */
const StatCard = ({
  title,
  icon: Icon,
  value,
  caption,
}: {
  title: string;
  icon: any;
  value: React.ReactNode;
  caption?: React.ReactNode;
}) => (
  <Card className="rounded-2xl border border-border/60 shadow-sm">
    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
      <CardTitle className="text-sm font-medium">{title}</CardTitle>
      <Icon className="h-4 w-4 text-muted-foreground" />
    </CardHeader>
    <CardContent>
      <div className="text-2xl font-bold">{value}</div>
      {caption && <p className="text-xs text-muted-foreground mt-1">{caption}</p>}
    </CardContent>
  </Card>
);

const StatsPage = () => {
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [exportingAS, setExportingAS] = useState(false);
  const [importingScores, setImportingScores] = useState(false);
  const [data, setData] = useState<PlatformStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStats = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await statsService.getPlatformStats();
      setData(res);
    } catch (err: any) {
      console.error(err);
      setError(err?.message || "Failed to load stats");
    } finally {
      setLoading(false);
    }
  };

  const handleExport = async () => {
    try {
      setExporting(true);
      const res = await statsService.exportToSheets();
      if (res.ok) {
        toast.success("Stats exported successfully", {
          description: res.message || "Data written to Google Sheets",
        });
      } else {
        toast.error("Export failed", { description: res.message });
      }
    } catch (err: any) {
      toast.error("Export failed", { description: err?.message || "Unexpected error" });
    } finally {
      setExporting(false);
    }
  };

  const handleExportAngelSchool = async () => {
    try {
      setExportingAS(true);
      const res = await statsService.exportToAngelSchool();
      if (res.ok) {
        const detail =
          res.updated !== undefined && res.appended !== undefined
            ? `${res.updated} updated, ${res.appended} appended`
            : res.message;
        toast.success("AngelSchool sheet updated", { description: detail });
      } else {
        toast.error("AngelSchool export failed", { description: res.message });
      }
    } catch (err: any) {
      toast.error("AngelSchool export failed", {
        description: err?.message || "Unexpected error",
      });
    } finally {
      setExportingAS(false);
    }
  };

  const handleImportScores = async () => {
    try {
      setImportingScores(true);
      const res = await statsService.importFromAIScoring();
      if (res.ok) {
        toast.success("AI Scores imported successfully", {
          description: res.message,
        });
        loadStats();
      } else {
        toast.error("AI Scores import failed", { description: res.message });
      }
    } catch (err: any) {
      toast.error("Import failed", {
        description: err?.message || "Unexpected error",
      });
    } finally {
      setImportingScores(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, []);

  /* ------------------------------ chart series ----------------------------- */
  const investorTypeSeries = useMemo(() => {
    if (!data?.users?.investorTypeDistribution?.length) return [];
    return data.users.investorTypeDistribution.map((r) => ({
      label: r.investor_type || "Unspecified",
      value: r.count,
    }));
  }, [data]);

  const dealsByStageSeries = useMemo(() => {
    if (!data?.deals?.byStage?.length) return [];
    return data.deals.byStage.map((r) => ({
      label: (r.stage || "Unspecified").replace(/_/g, " "),
      value: r.count,
    }));
  }, [data]);

  const startupsByRegionSeries = useMemo(() => {
    if (!data?.startups?.byRegion?.length) return [];
    const sorted = [...data.startups.byRegion].sort((a, b) => b.count - a.count);
    return sorted.slice(0, 10).map((r) => ({
      label: r.region || "Unspecified",
      value: r.count,
    }));
  }, [data]);

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <BarChart3 className="h-7 w-7 text-tag-text" />
            Platform Stats
          </h1>
          <p className="text-muted-foreground mt-1">
            Key metrics about users, startups, and deals
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Button onClick={loadStats} variant="outline" disabled={loading}>
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
          <Button onClick={handleExport} disabled={exporting}>
            {exporting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Exporting…
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                Export to Sheets
              </>
            )}
          </Button>
          <Button
            onClick={handleExportAngelSchool}
            disabled={exportingAS}
            variant="outline"
          >
            {exportingAS ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Syncing…
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-4 w-4 mr-2" />
                Sync to AngelSchool
              </>
            )}
          </Button>
          <Button
            onClick={handleImportScores}
            disabled={importingScores}
            variant="outline"
          >
            {importingScores ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Importing…
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4 mr-2 text-primary" />
                Import AI Scores
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Loading/Error */}
      {loading && (
        <Card className="rounded-2xl">
          <CardContent className="py-10 text-center text-muted-foreground">
            <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
            Loading stats…
          </CardContent>
        </Card>
      )}

      {error && (
        <Card className="rounded-2xl">
          <CardContent className="py-10 text-center text-destructive font-medium">
            {error}
          </CardContent>
        </Card>
      )}

      {/* Stats display */}
      {!loading && !error && data && (
        <>
          {/* KPIs */}
          <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              title="Total Users"
              icon={Users}
              value={data.users.total}
              caption={
                <>
                  Founders: {data.users.founders} • Investors: {data.users.investors} • Connectors: {data.users.connectors}
                </>
              }
            />
            <StatCard
              title="Total Startups"
              icon={Rocket}
              value={data.startups.total}
              caption="Active records in system"
            />
            <StatCard
              title="Total Deals"
              icon={Building2}
              value={data.deals.total}
              caption={`${data.deals.openToRecommendations} open to recommendations`}
            />
            <StatCard
              title="Last Updated"
              icon={BarChart3}
              value={new Date(data.timestamp).toLocaleString()}
              caption="Server timestamp"
            />
          </div>

          {/* Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <Card className="rounded-2xl border border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <PieIcon className="h-5 w-5 text-tag-text" />
                  Investor Type Distribution
                </CardTitle>
                <CardDescription>Breakdown of investor types</CardDescription>
              </CardHeader>
              <CardContent>
                {investorTypeSeries.length > 0 ? (
                  <>
                    <BarList data={investorTypeSeries} />
                    <div className="mt-3 text-xs text-muted-foreground">
                      Showing {investorTypeSeries.length} categories
                    </div>
                  </>
                ) : (
                  <p className="text-muted-foreground text-sm">No investor type data available</p>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <ListTree className="h-5 w-5 text-tag-text" />
                  Deals by Stage
                </CardTitle>
                <CardDescription>Current pipeline breakdown</CardDescription>
              </CardHeader>
              <CardContent>
                {dealsByStageSeries.length > 0 ? (
                  <>
                    <BarList data={dealsByStageSeries} />
                    <div className="mt-3 text-xs text-muted-foreground">
                      Total stages: {dealsByStageSeries.length}
                    </div>
                  </>
                ) : (
                  <p className="text-muted-foreground text-sm">No deal stage data</p>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MapPin className="h-5 w-5 text-tag-text" />
                  Startups by Region
                </CardTitle>
                <CardDescription>Geographical distribution (top 10)</CardDescription>
              </CardHeader>
              <CardContent>
                {startupsByRegionSeries.length > 0 ? (
                  <>
                    <BarList data={startupsByRegionSeries} />
                    <div className="mt-3 text-xs text-muted-foreground">
                      Showing top {startupsByRegionSeries.length} regions
                    </div>
                  </>
                ) : (
                  <p className="text-muted-foreground text-sm">No region data</p>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Tables (unchanged content, softer styling) */}
          <div className="grid gap-6 grid-cols-1 md:grid-cols-2">
            <Card className="rounded-2xl border border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle>Investor Type Distribution (Table)</CardTitle>
                <CardDescription>Same data as chart, tabular view</CardDescription>
              </CardHeader>
              <CardContent>
                {data.users.investorTypeDistribution?.length > 0 ? (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2 font-medium">Investor Type</th>
                        <th className="text-right py-2 font-medium">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.users.investorTypeDistribution.map((r, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="py-2">{r.investor_type || "Unspecified"}</td>
                          <td className="text-right py-2">{r.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-muted-foreground text-sm">No investor type data available</p>
                )}
              </CardContent>
            </Card>

            <Card className="rounded-2xl border border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle>Deals by Stage (Table)</CardTitle>
                <CardDescription>Same data as chart, tabular view</CardDescription>
              </CardHeader>
              <CardContent>
                {data.deals.byStage?.length > 0 ? (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2 font-medium">Stage</th>
                        <th className="text-right py-2 font-medium">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.deals.byStage.map((r, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="py-2 capitalize">{r.stage || "Unspecified"}</td>
                          <td className="text-right py-2">{r.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-muted-foreground text-sm">No deal stage data</p>
                )}
              </CardContent>
            </Card>

            <Card className="md:col-span-2 rounded-2xl border border-border/60 shadow-sm">
              <CardHeader>
                <CardTitle>Startups by Region (Table)</CardTitle>
                <CardDescription>Complete list</CardDescription>
              </CardHeader>
              <CardContent>
                {data.startups.byRegion?.length > 0 ? (
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-2 font-medium">Region</th>
                        <th className="text-right py-2 font-medium">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.startups.byRegion.map((r, i) => (
                        <tr key={i} className="border-b last:border-0">
                          <td className="py-2">{r.region || "Unspecified"}</td>
                          <td className="text-right py-2">{r.count}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : (
                  <p className="text-muted-foreground text-sm">No region data</p>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
};

export default StatsPage;
