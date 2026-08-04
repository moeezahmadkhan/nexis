import { useEffect, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import {
  Eye,
  Bookmark,
  MessageSquare,
  Heart,
  TrendingUp,
  FileText,
  CheckCircle2,
  XCircle,
  AlertCircle,
  ArrowRight,
  Loader2,
  Lock,
  Mail,
  RotateCcw,
} from 'lucide-react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { founderAnalyticsService, type FounderDashboard } from '@/services/founderAnalyticsService';

import { dealService } from '@/services/dealService';
import { useToast } from '@/hooks/use-toast';

export function AnalyticsDashboard({ dealId }: { dealId?: string }) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState<FounderDashboard | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [requesting, setRequesting] = useState(false);
  const [requestSent, setRequestSent] = useState(false);

  useEffect(() => {
    loadDashboard();
  }, [dealId]);

  const loadDashboard = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await founderAnalyticsService.getFounderDashboard(dealId);
      setDashboard(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  };

  const handleRequestAccess = async () => {
    if (!dealId) return;
    try {
      setRequesting(true);
      await dealService.requestAccess(dealId);
      setRequestSent(true);
      toast({
        title: 'Request Sent',
        description: 'Successfully requested analytics access from the founder.',
      });
    } catch (err: any) {
      toast({
        title: 'Request failed',
        description: err.message || 'Could not send request',
        variant: 'destructive',
      });
    } finally {
      setRequesting(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-tag-text" />
      </div>
    );
  }

  if (error || !dashboard) {
    const isAccessError = error?.toLowerCase().includes('permission') || 
                         error?.toLowerCase().includes('access') || 
                         error?.toLowerCase().includes('approve') ||
                         error?.toLowerCase().includes('verified');

    return (
      <div className="flex items-center justify-center py-20 px-4">
        <Card className="w-full max-w-md shadow-lg border-muted/20">
          <CardHeader className="text-center pb-2">
            <div className="mx-auto h-12 w-12 rounded-full bg-destructive/10 flex items-center justify-center mb-4">
              <Lock className="h-6 w-6 text-destructive" />
            </div>
            <CardTitle className="text-xl font-bold text-foreground">
              {isAccessError ? 'Access Restricted' : 'Error Loading Dashboard'}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6 pt-2">
            <p className="text-center text-muted-foreground text-sm leading-relaxed">
              {error || 'We encountered an issue loading the analytics data. Please try again or request access if this is a restricted deal.'}
            </p>
            
            <div className="flex flex-col gap-3">
              {dealId && isAccessError && (
                <>
                  {!requestSent ? (
                    <Button 
                      onClick={handleRequestAccess} 
                      disabled={requesting}
                      className="w-full h-11 font-medium transition-all hover:scale-[1.02]"
                    >
                      {requesting ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                      ) : (
                        <Mail className="h-4 w-4 mr-2" />
                      )}
                      Ask founder to accept via email
                    </Button>
                  ) : (
                    <div className="bg-success-bg dark:bg-success-bg/20 text-success dark:text-success p-4 rounded-xl text-sm font-medium flex items-center gap-3 border border-success/40 dark:border-success/40">
                      <CheckCircle2 className="h-5 w-5 shrink-0" />
                      <span>Access request sent successfully! You'll be notified once approved.</span>
                    </div>
                  )}
                </>
              )}
              
              <Button 
                variant="outline" 
                onClick={loadDashboard} 
                className="w-full h-11 border-muted-foreground/20 hover:bg-muted/50"
              >
                <div className="flex items-center gap-2">
                  <RotateCcw className="h-4 w-4" />
                  <span>Retry Loading</span>
                </div>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { snapshot, funnel, trends, investorSignals, dataroomStatus, insights } = dashboard;

  const dealStatusConfig = {
    live: { label: 'Live', color: 'bg-success', icon: CheckCircle2 },
    under_review: { label: 'Under Review', color: 'bg-amber', icon: AlertCircle },
    needs_action: { label: 'Needs Action', color: 'bg-destructive', icon: XCircle },
  };

  const statusInfo = dealStatusConfig[snapshot.dealStatus];

  const getReadinessColor = (level: string) => {
    switch (level) {
      case 'excellent': return 'text-success';
      case 'good': return 'text-blue';
      case 'basic': return 'text-amber';
      case 'not_ready': return 'text-destructive';
      default: return 'text-muted-foreground';
    }
  };

  const getInsightIcon = (type: string) => {
    switch (type) {
      case 'critical': return <XCircle className="h-5 w-5 text-destructive" />;
      case 'warning': return <AlertCircle className="h-5 w-5 text-amber" />;
      case 'success': return <CheckCircle2 className="h-5 w-5 text-success" />;
      default: return <AlertCircle className="h-5 w-5 text-blue" />;
    }
  };

  const getInsightBg = (type: string) => {
    switch (type) {
      case 'critical': return 'bg-destructive-bg dark:bg-destructive-bg border-destructive/40 dark:border-destructive/40';
      case 'warning': return 'bg-amber-bg dark:bg-amber-bg border-amber/40 dark:border-amber/40';
      case 'success': return 'bg-success-bg dark:bg-success-bg border-success/40 dark:border-success/40';
      default: return 'bg-blue-bg dark:bg-blue-bg border-blue/40 dark:border-blue/40';
    }
  };

  return (
    <div className="space-y-8">
      {/* NEW: Insights & Recommendations - Top Priority */}
      {insights && insights.insights.length > 0 && (
        <section>
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-2xl font-bold">Insights & Recommendations</h2>
              <p className="text-sm text-muted-foreground mt-1">
                Actionable steps to improve investor engagement
              </p>
            </div>
            <div className="text-right">
              <div className={`text-3xl font-bold ${getReadinessColor(insights.readinessLevel)}`}>
                {insights.completenessScore}%
              </div>
              <p className="text-xs text-muted-foreground capitalize">{insights.readinessLevel.replace('_', ' ')}</p>
            </div>
          </div>

          <div className="space-y-4">
            {insights.insights.map((insight, index) => (
              <Card key={index} className={`border ${getInsightBg(insight.type)}`}>
                <CardContent className="p-6">
                  <div className="flex gap-4">
                    <div className="flex-shrink-0">
                      {getInsightIcon(insight.type)}
                    </div>
                    <div className="flex-1 space-y-2">
                      <div className="flex items-start justify-between gap-4">
                        <h3 className="font-semibold text-base">{insight.title}</h3>
                        <Badge variant="outline" className="text-xs shrink-0">
                          {insight.category.replace('_', ' ')}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground">{insight.description}</p>
                      <div className="bg-white/50 dark:bg-black/20 rounded-md p-3 border border-current/10">
                        <p className="text-sm font-medium">
                          <strong>Action:</strong> {insight.action}
                        </p>
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* 1. Top-Level Snapshot */}
      <section>
        <h2 className="text-xl font-semibold mb-4">Engagement Snapshot</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Deck Views</CardTitle>
              <Eye className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{snapshot.totalViews}</div>
              <p className="text-xs text-muted-foreground">
                {snapshot.uniqueViewers} unique viewers
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Saves</CardTitle>
              <Bookmark className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{snapshot.totalSaves}</div>
              <p className="text-xs text-muted-foreground">Investors interested</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Connections</CardTitle>
              <MessageSquare className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{snapshot.connectionRequests}</div>
              <p className="text-xs text-muted-foreground">Pending requests</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">High Scores</CardTitle>
              <Heart className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {investorSignals.filter(s => s.actions.scored && s.highIntent).length}
              </div>
              <p className="text-xs text-muted-foreground">Investor scores</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Health Score</CardTitle>
              <TrendingUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {snapshot.dealHealthScore !== null ? `${snapshot.dealHealthScore}/100` : 'N/A'}
              </div>
              <p className="text-xs text-muted-foreground">AI composite score</p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Deal Status</CardTitle>
              <statusInfo.icon className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="flex items-center gap-2">
                <div className={`w-2 h-2 rounded-full ${statusInfo.color}`} />
                <span className="text-sm font-medium">{statusInfo.label}</span>
              </div>
              <p className="text-xs text-muted-foreground mt-1">Current state</p>
            </CardContent>
          </Card>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* 2. Investor Funnel */}
        <div className="lg:col-span-1">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Investor Funnel</CardTitle>
              <CardDescription>
                Conversion stages
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-6">
                <div className="space-y-3">
                  <div>
                    <div className="flex justify-between mb-2">
                      <span className="text-sm font-medium">Viewed</span>
                      <span className="text-sm text-muted-foreground">{funnel.viewed}</span>
                    </div>
                    <Progress value={100} className="h-2" />
                  </div>

                  <div className="flex items-center gap-2 pl-4">
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">
                      {funnel.conversionRates.viewToSave}% viewed to saved
                    </span>
                  </div>

                  <div>
                    <div className="flex justify-between mb-2">
                      <span className="text-sm font-medium">Saved</span>
                      <span className="text-sm text-muted-foreground">{funnel.saved}</span>
                    </div>
                    <Progress
                      value={funnel.viewed > 0 ? (funnel.saved / funnel.viewed) * 100 : 0}
                      className="h-2"
                    />
                  </div>

                  <div className="flex items-center gap-2 pl-4">
                    <ArrowRight className="h-4 w-4 text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">
                      {funnel.conversionRates.saveToScore}% saved to scored
                    </span>
                  </div>

                  <div>
                    <div className="flex justify-between mb-2">
                      <span className="text-sm font-medium">Scored</span>
                      <span className="text-sm text-muted-foreground">{funnel.scored}</span>
                    </div>
                    <Progress
                      value={funnel.viewed > 0 ? (funnel.scored / funnel.viewed) * 100 : 0}
                      className="h-2"
                    />
                  </div>
                </div>

                {funnel.viewed > 10 && funnel.saved < 3 && (
                  <div className="bg-amber-bg dark:bg-amber-bg border border-amber/40 dark:border-amber/40 rounded-lg p-4">
                    <p className="text-sm text-amber dark:text-amber">
                      <strong>Insight:</strong> High views but low interest. Consider updating your deck's first few slides.
                    </p>
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* 3. Trends Chart */}
        <div className="lg:col-span-2">
          <Card className="h-full">
            <CardHeader>
              <CardTitle>Engagement Trends</CardTitle>
              <CardDescription>Daily activity summary</CardDescription>
            </CardHeader>
            <CardContent>
              {trends.length > 0 ? (
                <div className="h-[300px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={trends}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="date" />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="views" stroke="#3b82f6" name="Views" strokeWidth={2} dot={false} />
                      <Line type="monotone" dataKey="saves" stroke="#8b5cf6" name="Saves" strokeWidth={2} dot={false} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="h-[300px] flex items-center justify-center text-muted-foreground">
                  No activity trends yet
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 4. Investor Signals */}
      <Card>
        <CardHeader>
          <CardTitle>Investor Signals</CardTitle>
          <CardDescription>Recent interactions from verified investors</CardDescription>
        </CardHeader>
        <CardContent>
          {investorSignals.length > 0 ? (
            <div className="space-y-4">
              {investorSignals.slice(0, 10).map((signal) => ( // Show top 10
                <div
                  key={signal.investorId}
                  className="flex items-center justify-between p-4 border rounded-lg hover:border-primary/50 transition-colors"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <p className="font-medium">{signal.investorName}</p>
                      {signal.highIntent && (
                        <Badge variant="destructive" className="text-[10px] h-5">🔥 Intent</Badge>
                      )}
                      {signal.topMatch && (
                        <Badge variant="default" className="text-[10px] h-5">⭐ Match</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{signal.fundName || 'Independent Investor'}</p>
                  </div>
                  <div className="flex gap-2">
                    {signal.actions.viewed && <Badge variant="secondary" className="text-[10px]">Viewed</Badge>}
                    {signal.actions.saved && <Badge variant="secondary" className="text-[10px]">Saved</Badge>}
                    {signal.actions.scored && <Badge variant="secondary" className="text-[10px]">Scored</Badge>}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-10 text-muted-foreground">
              Waiting for investor interactions...
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        {/* 6. Dataroom Readiness */}
        <Card className="md:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-sm uppercase tracking-wider text-muted-foreground">
              <FileText className="h-4 w-4" />
              Readiness Checklist
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm">Pitch Deck</span>
              {dataroomStatus.pitchDeckUploaded ? <CheckCircle2 className="h-4 w-4 text-success" /> : <XCircle className="h-4 w-4 text-destructive" />}
            </div>
            <div className="flex items-center justify-between">
              <span className="text-sm">Data Room</span>
              {dataroomStatus.dataroomExists ? <CheckCircle2 className="h-4 w-4 text-success" /> : <XCircle className="h-4 w-4 text-destructive" />}
            </div>
            <div className="flex items-center justify-between opacity-50">
              <span className="text-sm">Financial Model (SOON)</span>
              <AlertCircle className="h-4 w-4 text-amber" />
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
