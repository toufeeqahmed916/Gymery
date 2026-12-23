import { Download, FileDown, QrCode, Search, Share2 } from 'lucide-react'
import { forwardRef, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { PageHeader } from '@/components/layout/PageHeader'
import { Avatar } from '@/components/shared/Avatar'
import { EmptyState } from '@/components/shared/Misc'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Field } from '@/components/ui/input'
import { useOwnerGym } from '@/features/app/owner'
import { useMembers, type MemberListRow } from '@/features/members/api'
import { receiptImage, saveReceipt, shareReceipt } from '@/features/payments/receipt'
import { buildQrPdf, useQrDataUrl } from './qr'

const PAGE = 24

/** Member QR cards (§7.2.17): share one card as a picture, or print an A4 sheet. */
export default function QrCardsPage() {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const only = params.get('member')
  const { gym } = useOwnerGym()
  const members = useMembers(gym.id)
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [making, setMaking] = useState(false)

  const list = useMemo(() => {
    const all = (members.data ?? []).filter((m) => m.active)
    if (only) return all.filter((m) => m.id === only)
    const q = query.trim().toLowerCase()
    if (!q) return all
    const digits = q.replace(/\D/g, '')
    return all.filter(
      (m) =>
        m.full_name.toLowerCase().includes(q) ||
        m.member_code.toLowerCase().includes(q) ||
        (digits.length >= 3 && (m.phone ?? '').replace(/\D/g, '').includes(digits)),
    )
  }, [members.data, only, query])

  const makePdf = async () => {
    setMaking(true)
    try {
      const blob = await buildQrPdf(gym, list)
      const name = list.length === 1 ? list[0]?.member_code : gym.slug
      saveReceipt(blob, `qr-cards-${name ?? 'gym'}.pdf`)
    } catch (err) {
      console.error(err)
      toast.error(t('qr.failed'))
    } finally {
      setMaking(false)
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-5">
      <PageHeader
        title={t('qr.title')}
        onBack={() => void navigate(only ? `/app/members/${only}` : '/app/more')}
      />
      <p className="text-body text-ink-2">{t('qr.body')}</p>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        {!only && (
          <Field
            label={t('common.search')}
            placeholder={t('qr.searchPlaceholder')}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setLimit(PAGE)
            }}
            trailing={<Search aria-hidden="true" />}
            className="flex-1"
          />
        )}
        <Button
          variant="primary"
          size="lg"
          disabled={making || list.length === 0}
          onClick={() => void makePdf()}
          className="sm:w-auto"
        >
          <FileDown size={18} aria-hidden="true" />
          {making ? t('qr.making') : t('qr.pdfCount', { count: list.length })}
        </Button>
      </div>

      {members.isPending ? (
        <p className="text-body text-ink-3">{t('common.loading')}</p>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={QrCode}
            title={query ? t('qr.noResults') : t('qr.empty')}
            className="py-4"
          />
        </Card>
      ) : (
        <>
          <ul className="grid grid-cols-1 justify-items-center gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {list.slice(0, limit).map((m) => (
              <li key={m.id}>
                <ShareableCard member={m} />
              </li>
            ))}
          </ul>
          {list.length > limit && (
            <Button variant="secondary" size="lg" onClick={() => setLimit(list.length)}>
              {t('qr.showAll')} ({list.length})
            </Button>
          )}
        </>
      )}
      {only && (
        <Button variant="ghost" onClick={() => void navigate('/app/qr-cards')}>
          {t('qr.showAll')}
        </Button>
      )}
    </div>
  )
}

function ShareableCard({ member }: { member: MemberListRow }) {
  const { t } = useTranslation()
  const { gym } = useOwnerGym()
  const ref = useRef<HTMLDivElement>(null)
  const [busy, setBusy] = useState(false)
  const fileName = `qr-${member.member_code}.png`

  const picture = async () => {
    if (!ref.current) throw new Error('no_card')
    return receiptImage(ref.current)
  }

  const share = async () => {
    setBusy(true)
    try {
      await shareReceipt({
        blob: await picture(),
        fileName,
        text: t('qr.shareText', {
          gym: gym.name,
          name: member.full_name,
          code: member.member_code,
        }),
        phone: member.phone,
      })
    } catch (err) {
      console.error(err)
      toast.error(t('qr.failed'))
    } finally {
      setBusy(false)
    }
  }

  const save = async () => {
    setBusy(true)
    try {
      saveReceipt(await picture(), fileName)
    } catch (err) {
      console.error(err)
      toast.error(t('qr.failed'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <QrCard ref={ref} gym={gym} member={member} />
      <div className="grid grid-cols-2 gap-2">
        <Button variant="whatsapp" size="md" disabled={busy} onClick={() => void share()}>
          <Share2 size={16} aria-hidden="true" />
          {t('qr.share')}
        </Button>
        <Button variant="secondary" size="md" disabled={busy} onClick={() => void save()}>
          <Download size={16} aria-hidden="true" />
          {t('qr.save')}
        </Button>
      </div>
    </div>
  )
}

/** The picture that is shared: always light, fixed 300px wide, gym white-label. */
export const QrCard = forwardRef<
  HTMLDivElement,
  {
    gym: { name: string; logo_url: string | null }
    member: Pick<MemberListRow, 'full_name' | 'member_code'>
  }
>(function QrCard({ gym, member }, ref) {
  const { t } = useTranslation()
  const qr = useQrDataUrl(member.member_code)
  return (
    <div
      ref={ref}
      className="w-[300px] overflow-hidden rounded-card bg-white text-[#1D1020] shadow-card"
    >
      <div className="flex items-center gap-2.5 bg-gradient-hero px-4 py-3 text-white">
        <Avatar
          name={gym.name}
          src={gym.logo_url}
          size={32}
          className="rounded-lg bg-white/15 text-white"
        />
        <p dir="auto" className="min-w-0 flex-1 truncate text-title font-semibold">
          {gym.name}
        </p>
      </div>
      <div className="flex flex-col items-center gap-2 px-5 pt-4 pb-4 text-center">
        <p dir="auto" className="line-clamp-2 font-display text-h2 break-words">
          {member.full_name}
        </p>
        <div className="grid size-[200px] place-items-center">
          {qr.data ? (
            <img src={qr.data} alt="" width={200} height={200} className="size-[200px]" />
          ) : (
            <QrCode size={48} className="text-[#CFC3D2]" aria-hidden="true" />
          )}
        </div>
        <p className="text-micro tracking-[0.04em] text-[#716475] uppercase">{t('qr.code')}</p>
        <p className="-mt-1 font-display text-h1 tracking-[0.08em] text-[#35063E]">
          {member.member_code}
        </p>
        <p className="text-caption text-[#4F4153]">{t('qr.scan')}</p>
        <p className="text-[10px] text-[#716475]">{t('app.poweredBy')}</p>
      </div>
    </div>
  )
})
