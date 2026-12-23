import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  Dumbbell,
  HandCoins,
  Receipt,
  Repeat,
  Tags,
  TrendingUp,
  UserMinus,
  UserPlus,
  UserRoundSearch,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { AmountDisplay } from '@/components/shared/AmountDisplay'
import { CategoryBar } from '@/components/shared/CategoryBar'
import { RingChart } from '@/components/shared/RingChart'
import { SegmentedControl } from '@/components/shared/SegmentedControl'
import { StatTile } from '@/components/shared/StatTile'
import { TrendChart } from '@/components/shared/TrendChart'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { METHOD_ICONS } from '@/features/app/methods'
import { useOwnerGym } from '@/features/app/owner'
import { FormError } from '@/features/auth/AuthShell'
import { CATEGORY_COLORS, CATEGORY_ICONS } from '@/features/expenses/api'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/errors'
import { formatCompactRs, formatDate, formatRs, todayPK } from '@/lib/format'
import type { ExpenseCategory, PaymentMethod } from '@/types/database'
import {
  buildPeriodTrend,
  percentChange,
  periodRange,
  useInsights,
  type Insights,
  type Period,
} from './api'

const PLAN_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
  'var(--chart-6)',
]

/** §7.2.12 Insights: Month / Quarter / Year, trend, KPIs, revenue by plan, member status. */
export default function InsightsPage() {
  const { t } = useTranslation()
  const { gym, settings } = useOwnerGym()
  const [period, setPeriod] = useState<Period>('month')
  const range = periodRange(period, todayPK())
  const insights = useInsights(gym.id, range)
  const [exporting, setExporting] = useState(false)
  const d = insights.data
  const g = settings.digit_grouping

  const exportIt = async () => {
    if (!d) return
    setExporting(true)
    try {
      const { exportInsights } = await import('./export')
      await exportInsights(gym, d, t)
    } catch (err) {
      console.error(err)
      toast.error(errorMessage(err))
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <PageHeader
        title={t('insights.title')}
        subtitle={`${formatDate(range.from, 'd MMM')} – ${formatDate(range.to, 'd MMM yyyy')}`}
        action={
          <Button
            variant="secondary"
            size="sm"
            disabled={!d || exporting}
            onClick={() => void exportIt()}
          >
            <Download size={16} aria-hidden="true" />
            {t('insights.export')}
          </Button>
        }
      />
      <SegmentedControl
        label={t('insights.title')}
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'month', label: t('insights.month') },
          { value: 'quarter', label: t('insights.quarter') },
          { value: 'year', label: t('insights.year') },
        ]}
      />

      {insights.isPending && (
        <div className="h-72 animate-pulse rounded-card bg-surface shadow-card" />
      )}
      {insights.isLoadingError && <FormError message={errorMessage(insights.error)} />}
      {d && <InsightsBody d={d} period={period} range={range} grouping={g} />}
    </div>
  )
}

function Delta({ now, before, invert = false }: { now: number; before: number; invert?: boolean }) {
  const { t } = useTranslation()
  const pct = percentChange(now, before)
  if (pct === null)
    return <span className="text-caption text-ink-3">{t('insights.noCompare')}</span>
  const up = pct >= 0
  const good = invert ? !up : up
  const Icon = up ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={cn(
        'inline-flex items-center gap-0.5 text-caption font-semibold num',
        good ? 'text-success' : 'text-danger',
      )}
    >
      <Icon size={14} aria-hidden="true" />
      <bdi>{t('insights.vsPrevious', { value: `${Math.abs(pct)}%` })}</bdi>
    </span>
  )
}

function InsightsBody({
  d,
  period,
  range,
  grouping,
}: {
  d: Insights
  period: Period
  range: ReturnType<typeof periodRange>
  grouping: 'lakh' | 'international'
}) {
  const { t } = useTranslation()
  const trend = buildPeriodTrend(period, d, range)
  const money = (v: number) => formatCompactRs(v, grouping)
  const renewalRate = d.ended > 0 ? Math.round((d.renewed / d.ended) * 100) : null
  const perMember = d.paying_members > 0 ? Math.round(d.collected / d.paying_members) : 0
  const prevProfit = d.collected_prev - d.expenses_prev

  const planTotal = d.by_plan.reduce((s, p) => s + p.amount, 0)
  const methods = (Object.entries(d.by_method) as [PaymentMethod, number][])
    .map(([m, v]) => [m, Number(v)] as const)
    .sort((a, b) => b[1] - a[1])
  const methodTotal = methods.reduce((s, [, v]) => s + v, 0)
  const cats = (Object.entries(d.expenses_by_category) as [ExpenseCategory, number][])
    .map(([c, v]) => [c, Number(v)] as const)
    .sort((a, b) => b[1] - a[1])

  const kpis: {
    key: string
    icon: LucideIcon
    label: string
    value: string
    delta?: { text: string; positive: boolean }
    caption?: string
  }[] = [
    { key: 'new', icon: UserPlus, label: t('insights.newMembers'), value: String(d.new_members) },
    { key: 'renewals', icon: Repeat, label: t('insights.renewals'), value: String(d.renewals) },
    { key: 'churned', icon: UserMinus, label: t('insights.churned'), value: String(d.churned) },
    {
      key: 'rate',
      icon: TrendingUp,
      label: t('insights.renewalRate'),
      value: renewalRate === null ? '–' : `${renewalRate}%`,
      caption: t('insights.renewedOf', { renewed: d.renewed, ended: d.ended }),
    },
    { key: 'arpm', icon: Users, label: t('insights.perMember'), value: money(perMember) },
    { key: 'pt', icon: Dumbbell, label: t('insights.ptRevenue'), value: money(d.pt_revenue) },
    { key: 'expenses', icon: Receipt, label: t('insights.expenses'), value: money(d.expenses) },
    {
      key: 'profit',
      icon: HandCoins,
      label: d.profit >= 0 ? t('insights.profit') : t('insights.loss'),
      value: money(Math.abs(d.profit)),
      delta:
        percentChange(d.profit, prevProfit) === null
          ? undefined
          : {
              text: `${Math.abs(percentChange(d.profit, prevProfit) ?? 0)}%`,
              positive: d.profit >= prevProfit,
            },
    },
    {
      key: 'leads',
      icon: UserRoundSearch,
      label: t('insights.leadsJoined'),
      value: `${d.leads_joined}/${d.leads}`,
    },
    { key: 'referrals', icon: Tags, label: t('insights.referrals'), value: String(d.referrals) },
  ]

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
      <Card className="flex flex-col gap-3 lg:col-span-8">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-caption text-ink-3">{t('insights.collectedSoFar')}</p>
            <AmountDisplay value={d.collected} grouping={grouping} />
          </div>
          <Delta now={d.collected} before={d.collected_prev} />
        </div>
        <TrendChart data={trend} height={190} ariaLabel={t('insights.collectionTrend')} />
        <p className="text-caption text-ink-3">
          {t('insights.previousWas', { amount: formatRs(d.collected_prev, grouping) })}
        </p>
      </Card>

      <Card className="flex flex-col items-center gap-3 lg:col-span-4">
        <SectionHeader title={t('insights.memberStatus')} className="w-full" />
        <RingChart
          size={180}
          centerLabel={t('insights.totalMembers')}
          segments={[
            { label: t('status.active'), value: d.status.active, color: 'var(--chart-1)' },
            { label: t('status.expiring'), value: d.status.expiring, color: 'var(--chart-5)' },
            { label: t('status.expired'), value: d.status.expired, color: 'var(--chart-3)' },
            { label: t('status.frozen'), value: d.status.frozen, color: 'var(--chart-6)' },
          ]}
        />
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:col-span-12 lg:grid-cols-5">
        {kpis.map(({ key, ...k }) => (
          <StatTile key={key} {...k} />
        ))}
      </div>

      <Card className="flex flex-col gap-4 lg:col-span-6">
        <SectionHeader title={t('insights.revenueByPlan')} />
        {d.by_plan.length === 0 && <p className="text-body text-ink-3">{t('insights.noMoney')}</p>}
        {d.by_plan.map((p, i) => (
          <CategoryBar
            key={`${p.kind}-${p.name}`}
            icon={p.kind === 'plan' ? Tags : p.name === 'pt' ? Dumbbell : Receipt}
            color={PLAN_COLORS[i % PLAN_COLORS.length] ?? 'var(--chart-1)'}
            label={
              p.kind === 'plan'
                ? p.name
                : t(`payments.invoiceTypes.${p.name as 'pt'}`, { defaultValue: p.name })
            }
            amount={p.amount}
            share={planTotal > 0 ? p.amount / planTotal : 0}
          />
        ))}
      </Card>

      <Card className="flex flex-col gap-4 lg:col-span-6">
        <SectionHeader title={t('insights.byMethod')} />
        {methods.length === 0 && <p className="text-body text-ink-3">{t('insights.noMoney')}</p>}
        {methods.map(([m, v], i) => (
          <CategoryBar
            key={m}
            icon={METHOD_ICONS[m]}
            color={PLAN_COLORS[i % PLAN_COLORS.length] ?? 'var(--chart-1)'}
            label={t(`fee.methods.${m}`)}
            amount={v}
            share={methodTotal > 0 ? v / methodTotal : 0}
          />
        ))}
      </Card>

      {cats.length > 0 && (
        <Card className="flex flex-col gap-4 lg:col-span-6">
          <SectionHeader title={t('expenses.byType')} />
          {cats.map(([c, v]) => (
            <CategoryBar
              key={c}
              icon={CATEGORY_ICONS[c]}
              color={CATEGORY_COLORS[c]}
              label={t(`expenses.categories.${c}`)}
              amount={v}
              share={d.expenses > 0 ? v / d.expenses : 0}
            />
          ))}
        </Card>
      )}
    </div>
  )
}
