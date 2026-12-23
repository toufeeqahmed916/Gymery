import {
  CircleAlert,
  CircleCheck,
  Download,
  FileSpreadsheet,
  TriangleAlert,
  Upload,
  Users,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Card, SectionHeader } from '@/components/ui/card'
import { SelectField } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { FormError } from '@/features/auth/AuthShell'
import type { Plan } from '@/features/plans/api'
import { errorMessage } from '@/lib/errors'
import { dotJoin, formatDate, formatPhonePK, formatRs } from '@/lib/format'
import { existingPhones, useImportMembers } from './api'
import {
  IMPORT_FIELDS,
  MAX_ROWS,
  buildPreview,
  cell,
  guessMapping,
  guessPlan,
  readSheet,
  sample,
  sampleCsv,
  text,
  type ImportField,
  type Mapping,
  type PreviewRow,
  type Sheet,
} from './import'

type Stage = 'pick' | 'map' | 'preview' | 'done'

/** Setup step: Excel/CSV import with column mapping, preview and phone duplicates (§7.2.1). */
export function ImportStep({
  gymId,
  plans,
  onBack,
  onNext,
}: {
  gymId: string
  plans: Plan[]
  onBack: () => void
  onNext: () => void
}) {
  const { t } = useTranslation()
  const input = useRef<HTMLInputElement>(null)
  const importMembers = useImportMembers(gymId)
  const [stage, setStage] = useState<Stage>('pick')
  const [fileName, setFileName] = useState('')
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [mapping, setMapping] = useState<Mapping | null>(null)
  const [planMap, setPlanMap] = useState<Record<string, string>>({})
  const [phones, setPhones] = useState<Set<string>>(new Set())
  const [skipDupes, setSkipDupes] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [imported, setImported] = useState(0)
  const [reading, setReading] = useState(false)

  const pick = async (file: File) => {
    setError(null)
    setReading(true)
    try {
      const s = await readSheet(file)
      const m = guessMapping(s.headers)
      setFileName(file.name)
      setSheet(s)
      setMapping(m)
      setPlanMap(autoPlans(s, m))
      setPhones(await existingPhones(gymId))
      setStage('map')
    } catch (e) {
      console.error(e)
      const code = e instanceof Error ? e.message : ''
      setError(
        code === 'too_many_rows'
          ? t('setup.import.tooMany', { max: MAX_ROWS })
          : code === 'empty_file'
            ? t('setup.import.empty')
            : t('setup.import.unreadable'),
      )
    } finally {
      setReading(false)
    }
  }

  const autoPlans = (s: Sheet, m: Mapping) => {
    const out: Record<string, string> = {}
    for (const r of s.rows) {
      const v = text(cell(r, m.plan)).toLowerCase()
      if (v && !(v in out)) out[v] = guessPlan(v, plans)
    }
    return out
  }

  const setColumn = (field: ImportField, col: number) => {
    if (!sheet || !mapping) return
    const next = { ...mapping, [field]: col }
    setMapping(next)
    if (field === 'plan') setPlanMap(autoPlans(sheet, next))
  }

  const preview = useMemo(
    () => (sheet && mapping ? buildPreview(sheet, mapping, planMap, phones) : []),
    [sheet, mapping, planMap, phones],
  )
  const skipped = preview.filter((r) => r.issues.includes('noName'))
  const dupes = preview.filter((r) => !r.issues.includes('noName') && r.duplicate)
  const ready = preview.filter((r) => !r.issues.includes('noName') && !(skipDupes && r.duplicate))
  const warned = ready.filter((r) => r.issues.length > 0)

  const runImport = () => {
    setError(null)
    importMembers.mutate(ready, {
      onSuccess: (n) => {
        setImported(n)
        setStage('done')
      },
      onError: (e) => setError(errorMessage(e)),
    })
  }

  const downloadSample = () => {
    const url = URL.createObjectURL(sampleCsv())
    const a = document.createElement('a')
    a.href = url
    a.download = 'gymery-members-sample.csv'
    a.click()
    URL.revokeObjectURL(url)
  }

  const fileInput = (
    <input
      ref={input}
      type="file"
      accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
      className="hidden"
      onChange={(e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (f) void pick(f)
      }}
    />
  )

  const wizardNav = (
    <div className="grid grid-cols-2 gap-3">
      <Button variant="secondary" size="lg" onClick={onBack}>
        {t('common.back')}
      </Button>
      <Button size="lg" onClick={onNext}>
        {t('setup.members.next')}
      </Button>
    </div>
  )

  if (stage === 'pick') {
    return (
      <>
        <Card className="flex flex-col items-center gap-4 py-8 text-center">
          {fileInput}
          <span className="btn-3d-primary grid size-16 place-items-center rounded-[20px] text-white">
            <FileSpreadsheet size={30} aria-hidden="true" />
          </span>
          <div className="flex max-w-sm flex-col gap-1">
            <p className="text-title text-ink">{t('setup.import.pickTitle')}</p>
            <p className="text-body text-ink-3">{t('setup.import.pickBody')}</p>
          </div>
          {error && <FormError message={error} />}
          <Button size="lg" disabled={reading} onClick={() => input.current?.click()}>
            <Upload size={18} aria-hidden="true" />
            {reading ? t('common.loading') : t('setup.import.choose')}
          </Button>
          <Button variant="ghost" onClick={downloadSample}>
            <Download size={16} aria-hidden="true" />
            {t('setup.import.sample')}
          </Button>
        </Card>
        {wizardNav}
      </>
    )
  }

  if (stage === 'done') {
    return (
      <>
        <Card className="flex flex-col items-center gap-3 py-8 text-center">
          <span className="grid size-14 place-items-center rounded-full bg-primary-soft text-success">
            <CircleCheck size={30} aria-hidden="true" />
          </span>
          <p className="font-display text-h2 text-ink">
            {t('setup.import.doneTitle', { count: imported })}
          </p>
          <p className="text-body text-ink-3">{t('setup.import.doneBody')}</p>
        </Card>
        {wizardNav}
      </>
    )
  }

  if (!sheet || !mapping) return null
  const columns = sheet.headers
  const planValues = Object.keys(planMap)

  if (stage === 'map') {
    return (
      <div className="flex flex-col gap-4">
        <Card className="flex flex-col gap-4">
          <SectionHeader title={t('setup.import.mapTitle')} />
          <p className="text-caption text-ink-3">
            {t('setup.import.mapBody', { file: fileName, count: sheet.rows.length })}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {IMPORT_FIELDS.map((f) => (
              <SelectField
                key={f}
                label={t(`setup.import.fields.${f}`)}
                value={mapping[f]}
                onChange={(e) => setColumn(f, Number(e.target.value))}
                error={f === 'full_name' && mapping[f] === -1 ? t('form.required') : undefined}
              >
                <option value={-1}>{t('setup.import.notInFile')}</option>
                {columns.map((c, i) => (
                  <option key={i} value={i}>
                    {c}
                    {sheet.rows[0] && sample(sheet.rows[0][i])
                      ? ` — ${sample(sheet.rows[0][i])}`
                      : ''}
                  </option>
                ))}
              </SelectField>
            ))}
          </div>
        </Card>

        {mapping.plan !== -1 && planValues.length > 0 && (
          <Card className="flex flex-col gap-3">
            <SectionHeader title={t('setup.import.planTitle')} />
            <p className="text-caption text-ink-3">{t('setup.import.planBody')}</p>
            {planValues.map((v) => (
              <SelectField
                key={v}
                label={`“${v}”`}
                value={planMap[v] ?? ''}
                onChange={(e) => setPlanMap({ ...planMap, [v]: e.target.value })}
              >
                <option value="">{t('setup.import.noPlan')}</option>
                {plans.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </SelectField>
            ))}
          </Card>
        )}

        <div className="grid grid-cols-2 gap-3">
          <Button variant="secondary" size="lg" onClick={() => setStage('pick')}>
            {t('setup.import.otherFile')}
          </Button>
          <Button size="lg" disabled={mapping.full_name === -1} onClick={() => setStage('preview')}>
            {t('common.next')}
          </Button>
        </div>
      </div>
    )
  }

  // preview
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-3 gap-3">
        <Count icon={Users} value={ready.length} label={t('setup.import.ready')} />
        <Count icon={TriangleAlert} value={warned.length} label={t('setup.import.warnings')} />
        <Count icon={CircleAlert} value={skipped.length} label={t('setup.import.skipped')} />
      </div>

      {dupes.length > 0 && (
        <Card className="flex items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="text-body font-semibold text-ink">
              {t('setup.import.dupes', { count: dupes.length })}
            </p>
            <p className="text-caption text-ink-3">{t('setup.import.dupesBody')}</p>
          </div>
          <Switch checked={skipDupes} onChange={setSkipDupes} label={t('setup.import.skipDupes')} />
        </Card>
      )}

      <Card className="px-4 py-2">
        <ul className="divide-y divide-border">
          {preview.slice(0, 40).map((r) => (
            <PreviewItem key={r.line} row={r} plans={plans} skipDupes={skipDupes} />
          ))}
        </ul>
        {preview.length > 40 && (
          <p className="py-3 text-center text-caption text-ink-3">
            {t('setup.import.more', { count: preview.length - 40 })}
          </p>
        )}
      </Card>

      {error && <FormError message={error} />}
      <div className="grid grid-cols-2 gap-3">
        <Button variant="secondary" size="lg" onClick={() => setStage('map')}>
          {t('common.back')}
        </Button>
        <Button
          size="lg"
          disabled={ready.length === 0 || importMembers.isPending}
          onClick={runImport}
        >
          {importMembers.isPending
            ? t('common.loading')
            : t('setup.import.importN', { count: ready.length })}
        </Button>
      </div>
    </div>
  )
}

function Count({ icon: Icon, value, label }: { icon: typeof Users; value: number; label: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-card bg-surface p-3 shadow-card">
      <Icon size={16} className="text-accent-strong" aria-hidden="true" />
      <span className="font-brand text-h1 font-bold text-ink num">{value}</span>
      <span className="text-caption text-ink-3">{label}</span>
    </div>
  )
}

function PreviewItem({
  row,
  plans,
  skipDupes,
}: {
  row: PreviewRow
  plans: Plan[]
  skipDupes: boolean
}) {
  const { t } = useTranslation()
  const skip = row.issues.includes('noName') || (skipDupes && row.duplicate)
  const plan = plans.find((p) => p.id === row.plan_id)
  const parts = [
    row.phone ? formatPhonePK(row.phone) : null,
    plan && row.end_date
      ? t('setup.import.till', { plan: plan.name, date: formatDate(row.end_date, 'd MMM yy') })
      : null,
    row.dues > 0 ? t('members.due', { amount: formatRs(row.dues) }) : null,
  ].filter(Boolean)
  const notes = [
    ...row.issues.map((i) => t(`setup.import.issues.${i}`)),
    row.duplicate ? t(`setup.import.dupe.${row.duplicate}`) : null,
  ].filter(Boolean)
  return (
    <li className={skip ? 'py-2.5 opacity-50' : 'py-2.5'}>
      <div className="flex items-baseline gap-2">
        <span className="w-8 shrink-0 text-caption text-ink-3 num">{row.line}</span>
        <div className="min-w-0 flex-1">
          <p dir="auto" className="truncate text-body font-semibold text-ink">
            {row.full_name || '—'}
          </p>
          {parts.length > 0 && (
            <p className="truncate text-caption text-ink-3">{dotJoin(...parts)}</p>
          )}
          {notes.length > 0 && (
            <p className="flex items-start gap-1 text-caption text-warning">
              <TriangleAlert size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
              {dotJoin(...notes)}
            </p>
          )}
        </div>
      </div>
    </li>
  )
}
