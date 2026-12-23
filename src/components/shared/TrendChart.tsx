import { lazy, Suspense, type ComponentProps } from 'react'
import type { TrendChartImpl } from './TrendChartImpl'

export type { TrendPoint } from './TrendChartImpl'

// Recharts is over 100 KB: the page shows first and the chart fills in (§12).
const Impl = lazy(() => import('./TrendChartImpl').then((m) => ({ default: m.TrendChartImpl })))

export function TrendChart(props: ComponentProps<typeof TrendChartImpl>) {
  return (
    <Suspense
      fallback={
        <div
          style={{ height: props.height ?? 160 }}
          className="animate-pulse rounded-tile bg-surface-2"
        />
      }
    >
      <Impl {...props} />
    </Suspense>
  )
}
