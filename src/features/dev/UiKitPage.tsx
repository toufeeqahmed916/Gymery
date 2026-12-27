import {
  Banknote,
  Bell,
  BarChart3,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Dumbbell,
  Home,
  ImagePlus,
  Landmark,
  LayoutGrid,
  MessageSquareText,
  MoonStar,
  Pencil,
  QrCode,
  ScanLine,
  Settings,
  Smartphone,
  Sparkles,
  Timer,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  Zap,
  Hourglass,
  CircleEllipsis,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Logo } from '@/components/brand/Logo'
import { BottomNav } from '@/components/layout/BottomNav'
import { PageHeader } from '@/components/layout/PageHeader'
import { Sidebar } from '@/components/layout/Sidebar'
import { AmountDisplay } from '@/components/shared/AmountDisplay'
import { AmountEntry } from '@/components/shared/AmountEntry'
import { IconChip } from '@/components/shared/Avatar'
import { CategoryBar } from '@/components/shared/CategoryBar'
import { HeroCard } from '@/components/shared/HeroCard'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { MembershipCard } from '@/components/shared/MembershipCard'
import { EmptyState, StreakCard, WhatsAppButton } from '@/components/shared/Misc'
import { QuickActions } from '@/components/shared/QuickActions'
import { ProgressRing, RingChart } from '@/components/shared/RingChart'
import { MemberRow, ProgressRow, TransactionRow } from '@/components/shared/Rows'
import { FilterChips, SegmentedControl } from '@/components/shared/SegmentedControl'
import { StatTile } from '@/components/shared/StatTile'
import { StatusBadge, type Status } from '@/components/shared/StatusBadge'
import { ThemeToggle } from '@/components/shared/ThemeToggle'
import { TileGrid } from '@/components/shared/TileGrid'
import { TrendChart, type TrendPoint } from '@/components/shared/TrendChart'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { Field } from '@/components/ui/input'
import { cn } from '@/lib/cn'
import { formatDate, formatNumber, formatRs } from '@/lib/format'

// Phase 1 component kit. Sample data is fictional Gymery content in PKR.

const trend: TrendPoint[] = [
  { label: '1 Dec', current: 18000, previous: 15000 },
  { label: '4', current: 42000, previous: 36000 },
  { label: '7', current: 61000, previous: 58000 },
  { label: '10', current: 98000, previous: 79000 },
  { label: '13', current: 121000, previous: 101000 },
  { label: '16', current: 162000, previous: 128000 },
  { label: '19', current: 205000, previous: 151000 },
  { label: '22', current: 248600, previous: 176000 },
  { label: '25', current: null, previous: 204000 },
  { label: '31', current: null, previous: 232000 },
]

const members: { name: string; plan: string; date: string; status: Status; days?: number }[] = [
  { name: 'Ali Raza', plan: 'monthly', date: '2027-01-14', status: 'active', days: 23 },
  { name: 'Sara Khan', plan: 'quarterly', date: '2026-12-25', status: 'expiring', days: 3 },
  { name: 'Usman Tariq', plan: 'monthly', date: '2026-12-18', status: 'expired' },
  { name: 'Hina Javed', plan: 'annual', date: '2027-08-02', status: 'frozen' },
  { name: 'Bilal Ahmed', plan: 'pt', date: '2027-01-05', status: 'inactive' },
]

type Method = 'cash' | 'jazzcash' | 'easypaisa' | 'bank' | 'raast' | 'other'
type Period = 'month' | 'quarter' | 'year'
type NavKey = 'home' | 'members' | 'insights' | 'more'
type MemberFilter = 'all' | 'active' | 'expiring' | 'expired' | 'frozen' | 'dues'

function Section({
  title,
  children,
  className,
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-3', className)}>
      <h2 className="text-micro text-ink-3 uppercase">{title}</h2>
      {children}
    </section>
  )
}

export default function UiKitPage() {
  const { t } = useTranslation()
  const [period, setPeriod] = useState<Period>('month')
  const [nav, setNav] = useState<NavKey>('home')
  const [filter, setFilter] = useState<MemberFilter>('all')
  const [method, setMethod] = useState<Method>('jazzcash')
  const [amount, setAmount] = useState(3000)
  const [today] = useState(() => new Date())

  const navItems = [
    { value: 'home' as const, label: t('nav.home'), icon: Home },
    { value: 'members' as const, label: t('nav.members'), icon: Users },
    { value: 'insights' as const, label: t('nav.insights'), icon: BarChart3 },
    { value: 'more' as const, label: t('nav.more'), icon: LayoutGrid },
  ] satisfies Parameters<typeof BottomNav<NavKey>>[0]['items']

  const todayItems = [
    { icon: Wallet, label: t('home.feesDueToday'), count: 5, color: 'var(--warning)' },
    { icon: Hourglass, label: t('home.expiringIn7'), count: 8, color: 'var(--chart-2)' },
    { icon: MoonStar, label: t('home.inactive7'), count: 4, color: 'var(--danger)' },
    { icon: UserPlus, label: t('home.newLeads'), count: 2, color: 'var(--chart-4)' },
    { icon: Timer, label: t('home.trialsEnding'), count: 1, color: 'var(--info)' },
  ]

  return (
    <div className="min-h-dvh pb-32 lg:pb-10">
      {/* Toolbar */}
      <div className="sticky top-0 z-30 border-b border-border/70 bg-bg/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-5 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <Logo size={32} />
            <span className="hidden truncate text-caption text-ink-3 sm:inline">
              {t('dev.subtitle')}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <LanguageToggle />
            <ThemeToggle />
          </div>
        </div>
      </div>

      <main className="mx-auto grid max-w-[1200px] grid-cols-[minmax(0,1fr)] gap-10 px-5 pt-6 lg:grid-cols-2 lg:gap-x-10">
        <div className="lg:col-span-2">
          <h1 className="font-display text-h1">{t('dev.title')}</h1>
          <p className="text-caption text-ink-3">{t('dev.subtitle')}</p>
        </div>

        {/* ---------------- Home ---------------- */}
        <Section title={t('dev.sections.home')}>
          <HeroCard
            greeting={t('home.greeting')}
            title="Iron Fitness Club"
            monthLabel={formatDate(today, 'MMM yyyy')}
            label={t('home.collectedThisMonth')}
            amount={248600}
            subline={t('home.expectedLine', { expected: formatRs(350000), percent: 71, days: 9 })}
            progress={0.71}
            stats={[
              {
                label: t('home.dueToday'),
                value: '5',
                delta: { text: '+2', direction: 'up' },
              },
              { label: t('home.expiring7d'), value: '8' },
              {
                label: t('home.pending'),
                value: formatNumber(42500),
                delta: { text: t('home.members', { count: 11 }), direction: 'flat' },
              },
            ]}
          />
          <QuickActions
            className="mt-2"
            actions={[
              { key: 'add', label: t('actions.addMember'), icon: UserPlus },
              { key: 'fee', label: t('actions.collectFee'), icon: Banknote },
              { key: 'checkin', label: t('actions.checkIn'), icon: ScanLine },
              { key: 'remind', label: t('actions.reminders'), icon: Bell },
            ]}
          />
          <Card className="p-2">
            <SectionHeader title={t('home.today')} className="px-3 pt-3 pb-1" />
            <ul>
              {todayItems.map(({ icon, label, count, color }) => (
                <li key={label}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-3 rounded-tile px-3 py-2.5 text-start transition-colors hover:bg-surface-2/60"
                  >
                    <IconChip icon={icon} color={color} size={36} />
                    <span className="flex-1 text-body font-medium text-ink">{label}</span>
                    <span className="font-brand text-title font-bold text-ink num">{count}</span>
                    <ChevronRight
                      size={18}
                      className="text-ink-3 rtl:rotate-180"
                      aria-hidden="true"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <SectionHeader
              title={t('home.latestPayments')}
              action={
                <Button variant="ghost" size="sm">
                  {t('common.viewAll')}
                </Button>
              }
            />
            <div className="mt-2 divide-y divide-border">
              <TransactionRow
                name="Ali Raza"
                title="Ali Raza"
                subline={`${t('plans.monthly')} · 6:42 AM`}
                amount={3000}
                meta={t('fee.methods.jazzcash')}
              />
              <TransactionRow
                name="Sara Khan"
                title="Sara Khan"
                subline={`${t('plans.quarterly')} · 9:15 AM`}
                amount={8000}
                meta={t('fee.methods.cash')}
              />
              <TransactionRow
                icon={Zap}
                title={t('insights.expenses')}
                subline="K-Electric · 11:30 AM"
                amount={-14500}
                meta={t('fee.methods.bank')}
              />
            </div>
          </Card>
        </Section>

        {/* ---------------- Insights ---------------- */}
        <Section title={t('dev.sections.insights')}>
          <PageHeader title={t('insights.title')} subtitle={t('insights.subtitle')} />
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
          <Card>
            <div className="flex items-start justify-between gap-3">
              <div>
                <AmountDisplay value={248600} size="lg" className="text-ink" />
                <p className="text-caption text-ink-3">{t('insights.collectedSoFar')}</p>
              </div>
              <span className="inline-flex items-center gap-1 text-caption font-semibold text-success num">
                <TrendingUp size={14} aria-hidden="true" />
                {t('insights.vsLast', { value: '+18%' })}
              </span>
            </div>
            <TrendChart data={trend} ariaLabel={t('insights.collectionTrend')} height={170} />
          </Card>
          <Card>
            <SectionHeader title={t('insights.revenueByPlan')} />
            <div className="mt-4 flex flex-col gap-4">
              <CategoryBar
                icon={CalendarDays}
                color="var(--chart-1)"
                label={t('plans.monthly')}
                amount={126000}
                share={1}
              />
              <CategoryBar
                icon={Sparkles}
                color="var(--chart-2)"
                label={t('plans.quarterly')}
                amount={64000}
                share={0.51}
              />
              <CategoryBar
                icon={Dumbbell}
                color="var(--chart-3)"
                label={t('plans.pt')}
                amount={38000}
                share={0.3}
              />
              <CategoryBar
                icon={TrendingUp}
                color="var(--chart-4)"
                label={t('plans.annual')}
                amount={20600}
                share={0.16}
              />
            </div>
          </Card>
          <Card>
            <SectionHeader title={t('insights.memberStatus')} />
            <RingChart
              className="mt-4"
              centerLabel={t('insights.totalMembers')}
              segments={[
                { label: t('status.active'), value: 142, color: 'var(--chart-1)' },
                { label: t('status.expiring'), value: 18, color: 'var(--chart-2)' },
                { label: t('status.expired'), value: 26, color: 'var(--chart-3)' },
                { label: t('status.frozen'), value: 6, color: 'var(--chart-6)' },
              ]}
            />
          </Card>
        </Section>

        {/* ---------------- Buttons + Status ---------------- */}
        <Section title={t('dev.sections.buttons')}>
          <Card className="flex flex-col gap-4">
            <Button size="lg" block>
              {t('fee.save', { amount: formatRs(3000) })}
            </Button>
            <div className="flex flex-wrap items-center gap-3">
              <Button>{t('dev.primary')}</Button>
              <Button variant="secondary">{t('dev.secondary')}</Button>
              <Button variant="ghost">{t('dev.ghost')}</Button>
              <Button disabled>{t('common.disabled')}</Button>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button size="icon" aria-label={t('actions.checkIn')}>
                <QrCode size={20} />
              </Button>
              <Button size="icon" variant="secondary" aria-label={t('common.call')}>
                <Smartphone size={20} />
              </Button>
              <WhatsAppButton round phone="03001234567" text={t('dev.sampleWa')} />
              <Button size="fab" aria-label={t('nav.add')}>
                <UserPlus size={22} />
              </Button>
            </div>
            <div className="rounded-tile bg-gradient-hero p-4">
              <Button variant="onHero" block>
                {t('dev.onHero')}
              </Button>
            </div>
          </Card>
        </Section>

        <Section title={t('dev.sections.status')}>
          <Card className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
            {(
              [
                'active',
                'paid',
                'checkedIn',
                'expiring',
                'partial',
                'pending',
                'expired',
                'overdue',
                'inactive',
                'frozen',
                'trial',
              ] as const
            ).map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
            <StatusBadge status="expiring" label={t('status.daysLeft', { count: 3 })} />
          </Card>
          <div className="grid grid-cols-2 gap-3">
            <StatTile
              icon={UserPlus}
              label={t('insights.newMembers')}
              value="24"
              delta={{ text: '+8%', positive: true }}
            />
            <StatTile
              icon={TrendingUp}
              iconColor="var(--chart-4)"
              label={t('insights.renewalRate')}
              value="82%"
              delta={{ text: '-3%', positive: false }}
            />
            <StatTile
              icon={Wallet}
              iconColor="var(--chart-3)"
              label={t('insights.expenses')}
              value={formatRs(86000)}
              progress={0.62}
              caption={t('insights.ofTarget', { percent: 62 })}
            />
            <StatTile
              icon={Landmark}
              iconColor="var(--chart-5)"
              label={t('insights.profit')}
              value={formatRs(162600)}
              delta={{ text: '+12%', positive: true }}
            />
          </div>
        </Section>

        {/* ---------------- Members ---------------- */}
        <Section title={t('dev.sections.members')}>
          <FilterChips
            label={t('members.filter')}
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: t('members.all'), count: 192 },
              { value: 'active', label: t('status.active'), count: 142 },
              { value: 'expiring', label: t('status.expiring'), count: 18 },
              { value: 'expired', label: t('status.expired'), count: 26 },
              { value: 'frozen', label: t('status.frozen'), count: 6 },
              { value: 'dues', label: t('members.pendingDues'), count: 11 },
            ]}
          />
          <Card className="py-2">
            <div className="divide-y divide-border">
              {members.map((m) => (
                <MemberRow
                  key={m.name}
                  name={m.name}
                  subline={`${t(`plans.${m.plan}` as 'plans.monthly')} · ${formatDate(m.date, 'd MMM')}`}
                  onClick={() => undefined}
                  trailing={
                    <StatusBadge
                      status={m.status}
                      label={
                        m.status === 'expiring' && m.days
                          ? t('status.daysLeft', { count: m.days })
                          : undefined
                      }
                    />
                  }
                />
              ))}
            </div>
          </Card>
        </Section>

        <Section title={t('dev.sections.membership')}>
          <MembershipCard
            planName={t('plans.quarterly')}
            endDate="2027-01-14"
            daysLeft={23}
            totalDays={90}
            status="active"
            onRenew={() => undefined}
            onFreeze={() => undefined}
          />
          <ProgressRow
            icon={Dumbbell}
            title={t('plans.pt')}
            subtitle={t('progress.ptPackage')}
            right={t('progress.sessions', { used: 7, total: 12 })}
            progress={7 / 12}
            caption={t('progress.percent', { percent: 58 })}
          />
          <ProgressRow
            icon={Wallet}
            title="Sara Khan"
            subtitle={t('progress.duesPlan')}
            right={formatRs(5000)}
            rightCaption={t('progress.paidOf', { amount: formatRs(8000) })}
            progress={5 / 8}
            caption={t('progress.percent', { percent: 62 })}
          />
        </Section>

        {/* ---------------- Collect fee ---------------- */}
        <Section title={t('dev.sections.fee')}>
          <div className="overflow-hidden rounded-[32px] bg-surface shadow-card ring-1 ring-border">
            <AmountEntry
              title={t('fee.title')}
              amount={amount}
              onAmountChange={setAmount}
              subline={t('fee.forMember', { plan: t('plans.monthly'), name: 'Ali Raza' })}
            >
              <div className="flex flex-col gap-2.5">
                <p className="text-title text-ink">{t('fee.method')}</p>
                <TileGrid<Method>
                  label={t('fee.method')}
                  value={method}
                  onChange={setMethod}
                  tiles={[
                    { value: 'cash', label: t('fee.methods.cash'), icon: Banknote },
                    { value: 'jazzcash', label: t('fee.methods.jazzcash'), icon: Smartphone },
                    { value: 'easypaisa', label: t('fee.methods.easypaisa'), icon: Wallet },
                    { value: 'bank', label: t('fee.methods.bank'), icon: Landmark },
                    { value: 'raast', label: t('fee.methods.raast'), icon: CreditCard },
                    { value: 'other', label: t('fee.methods.other'), icon: CircleEllipsis },
                  ]}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field
                  label={t('fee.date')}
                  defaultValue={t('fee.today', { date: formatDate(today, 'd MMM') })}
                  trailing={<CalendarDays />}
                  readOnly
                />
                <Field
                  label={t('fee.receiptNo')}
                  defaultValue="IFC-2026-0042"
                  trailing={<ClipboardList />}
                  readOnly
                  className="num"
                />
              </div>
              <Field
                label={t('fee.note')}
                placeholder={t('fee.notePlaceholder')}
                trailing={<Pencil />}
              />
              <button
                type="button"
                className="flex items-center gap-3 rounded-tile border-[1.5px] border-dashed border-border bg-surface-2/50 p-3 text-start"
              >
                <IconChip icon={ImagePlus} size={38} />
                <span>
                  <span className="block text-body font-semibold text-ink">{t('fee.attach')}</span>
                  <span className="block text-caption text-ink-3">{t('fee.attachHint')}</span>
                </span>
              </button>
              <Button size="lg" block disabled={!amount}>
                {t('fee.save', { amount: formatRs(amount) })}
              </Button>
            </AmountEntry>
          </div>
        </Section>

        {/* ---------------- Empty + WhatsApp ---------------- */}
        <Section title={t('dev.sections.empty')}>
          <Card>
            <EmptyState
              icon={Users}
              title={t('empty.noMembers')}
              body={t('empty.noMembersBody')}
              action={
                <Button>
                  <UserPlus size={18} aria-hidden="true" />
                  {t('empty.addFirst')}
                </Button>
              }
            />
          </Card>
          <WhatsAppButton
            block
            phone="03001234567"
            text={t('dev.sampleWa')}
            label={t('actions.reminders')}
          />
        </Section>

        {/* ---------------- Member card (dark) ---------------- */}
        <Section title={t('dev.sections.memberCard')}>
          <div className="dark rounded-[32px] bg-bg p-4 text-ink">
            <div className="relative overflow-hidden rounded-hero bg-gradient-dark-hero p-5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="grid size-10 place-items-center rounded-full bg-white/10 font-brand font-bold text-white">
                    IF
                  </span>
                  <div>
                    <p className="text-title text-white">Iron Fitness Club</p>
                    <p className="text-caption text-white/60">{t('card.member')}</p>
                  </div>
                </div>
                <StatusBadge status="active" />
              </div>
              <div className="mt-6 flex items-center gap-4">
                <ProgressRing
                  value={23 / 30}
                  size={84}
                  stroke={7}
                  trackColor="rgba(255,255,255,0.1)"
                  color="var(--color-brand-300)"
                >
                  <div className="text-center leading-none">
                    <p className="font-brand text-h1 font-bold text-white num">23</p>
                    <p className="mt-0.5 text-[10px] font-semibold text-white/60 uppercase">
                      {t('membership.daysLeftShort')}
                    </p>
                  </div>
                </ProgressRing>
                <div>
                  <p className="font-display text-h1 text-white">Ali Raza</p>
                  <p className="text-caption text-white/70">
                    {t('plans.monthly')} ·{' '}
                    {t('membership.validTill', { date: formatDate('2027-01-14', 'd MMM') })}
                  </p>
                </div>
              </div>
              <div className="mt-6 flex flex-col items-center gap-2 rounded-tile bg-white p-4">
                <QrCode
                  size={132}
                  strokeWidth={1.25}
                  className="text-brand-950"
                  aria-hidden="true"
                />
                <p className="text-caption font-semibold text-brand-900">{t('card.scanAtDesk')}</p>
              </div>
            </div>
            <StreakCard
              className="mt-3"
              days={12}
              week={[true, true, false, true, true, true, false]}
              todayIndex={5}
            />
            <div className="mt-3 flex items-center gap-3 rounded-card bg-surface p-4 shadow-card">
              <IconChip icon={MessageSquareText} size={38} />
              <p className="flex-1 text-caption text-ink-2">{t('card.gymTimings')}</p>
            </div>
          </div>
        </Section>

        {/* ---------------- Palette ---------------- */}
        <Section title={t('dev.sections.palette')}>
          <div className="flex overflow-hidden rounded-tile shadow-card" aria-hidden="true">
            {(
              [
                'bg-brand-50',
                'bg-brand-100',
                'bg-brand-200',
                'bg-brand-300',
                'bg-brand-400',
                'bg-brand-500',
                'bg-brand-600',
                'bg-brand-700',
                'bg-brand-800',
                'bg-brand-900',
                'bg-brand-950',
              ] as const
            ).map((c) => (
              <div key={c} className={cn('h-12 flex-1', c)} />
            ))}
          </div>
          <div className="flex overflow-hidden rounded-tile shadow-card" aria-hidden="true">
            {(
              [
                'bg-chart-1',
                'bg-chart-2',
                'bg-chart-3',
                'bg-chart-4',
                'bg-chart-5',
                'bg-chart-6',
              ] as const
            ).map((c) => (
              <div key={c} className={cn('h-8 flex-1', c)} />
            ))}
          </div>
        </Section>

        {/* ---------------- Desktop sidebar ---------------- */}
        <Section title={t('dev.sections.desktop')} className="hidden lg:col-span-2 lg:flex">
          <div className="flex h-[440px] overflow-hidden rounded-card shadow-card ring-1 ring-border">
            <Sidebar
              value={nav}
              onChange={setNav}
              items={[
                ...navItems.slice(0, 3),
                { value: 'more' as const, label: t('nav.settings'), icon: Settings },
              ]}
              footer={<p className="text-caption text-ink-3">{t('app.poweredBy')}</p>}
            />
            <div className="flex-1 bg-bg p-6">
              <PageHeader title={t('nav.home')} subtitle="Iron Fitness Club" />
            </div>
          </div>
        </Section>
      </main>

      <BottomNav
        className="lg:hidden"
        items={navItems}
        value={nav}
        onChange={setNav}
        onAdd={() => undefined}
      />
    </div>
  )
}
