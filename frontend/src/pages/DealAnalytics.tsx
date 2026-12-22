import { AnalyticsComingSoon } from '@/components/analytics/AnalyticsComingSoon';

export default function AnalyticsTab({ dealId }: { dealId?: string }) {
  return (
    <div className="py-4">
      {/* <AnalyticsDashboard dealId={dealId} /> */}
      <AnalyticsComingSoon />
    </div>
  );
}
