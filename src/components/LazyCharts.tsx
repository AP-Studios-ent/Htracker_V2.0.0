import React, { lazy, Suspense } from 'react';

// Chart.js weighs ~190 KB: load it after the first paint instead of with the app shell.
const load = () => import('./Charts');

const MonthlyBarChartLazy = lazy(() => load().then((m) => ({ default: m.MonthlyBarChart })));
const MonthlyEarningsChartLazy = lazy(() =>
  load().then((m) => ({ default: m.MonthlyEarningsChart }))
);
const RecentDaysChartLazy = lazy(() => load().then((m) => ({ default: m.RecentDaysChart })));
const DistributionDonutChartLazy = lazy(() =>
  load().then((m) => ({ default: m.DistributionDonutChart }))
);
const AnnualEarningsChartLazy = lazy(() =>
  load().then((m) => ({ default: m.AnnualEarningsChart }))
);

const ChartSkeleton: React.FC = () => (
  <div className="h-[284px] w-full rounded-xl bg-app/60 animate-pulse" aria-hidden="true" />
);

function withSuspense<P extends object>(Component: React.ComponentType<P>): React.FC<P> {
  const Wrapped: React.FC<P> = (props) => (
    <Suspense fallback={<ChartSkeleton />}>
      <Component {...props} />
    </Suspense>
  );
  return Wrapped;
}

export const MonthlyBarChart = withSuspense(MonthlyBarChartLazy);
export const MonthlyEarningsChart = withSuspense(MonthlyEarningsChartLazy);
export const RecentDaysChart = withSuspense(RecentDaysChartLazy);
export const DistributionDonutChart = withSuspense(DistributionDonutChartLazy);
export const AnnualEarningsChart = withSuspense(AnnualEarningsChartLazy);
