import { AnalyticsDashboard } from '@/components/analytics/AnalyticsDashboard';

export default function AnalyticsPage() {
  return (
    <div className="container mx-auto py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold">Founder Analytics</h1>
        <p className="text-muted-foreground mt-2">
          Track investor engagement and optimize your fundraising
        </p>
      </div>
      <AnalyticsDashboard />
    </div>
  );
}
