import { MessageCircle } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Logo } from '@/components/brand/Logo'
import { LanguageToggle } from '@/components/shared/LanguageToggle'
import { cn } from '@/lib/cn'
import { SALES_WHATSAPP } from '@/lib/env'
import { waLink } from '@/lib/whatsapp'
import { BrandMock, HisaabMock, OwesMock, QrMock, QuitMock, ReceiptMock } from './FeatureMocks'

const SLIDES: { key: string; Mock: ComponentType }[] = [
  { key: 'owes', Mock: OwesMock },
  { key: 'qr', Mock: QrMock },
  { key: 'receipts', Mock: ReceiptMock },
  { key: 'quit', Mock: QuitMock },
  { key: 'hisaab', Mock: HisaabMock },
  { key: 'brand', Mock: BrandMock },
]

/** Public marketing page: swipeable feature cards + WhatsApp CTA (§7.1.2). No sign-up. */
export default function GetAccessPage() {
  const { t } = useTranslation()
  const scroller = useRef<HTMLDivElement>(null)
  const slideRefs = useRef<(HTMLElement | null)[]>([])
  const [current, setCurrent] = useState(0)

  useEffect(() => {
    const root = scroller.current
    if (!root) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setCurrent(Number((entry.target as HTMLElement).dataset.index))
          }
        }
      },
      { root, threshold: 0.6 },
    )
    slideRefs.current.forEach((el) => el && observer.observe(el))
    return () => observer.disconnect()
  }, [])

  const goTo = (i: number) =>
    slideRefs.current[i]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' })

  const ctaHref = SALES_WHATSAPP ? waLink(SALES_WHATSAPP, t('getAccess.waMessage')) : undefined

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-5 pt-4">
        <Link to="/login" aria-label="Gymery" className="inline-flex min-h-11 items-center">
          <Logo size={32} />
        </Link>
        <LanguageToggle />
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col pt-8 pb-48">
        <div className="px-5">
          <h1 className="font-display text-h1 text-ink">{t('getAccess.title')}</h1>
          <p className="mt-2 text-body text-ink-2">{t('app.pitch')}</p>
        </div>

        <section
          aria-roledescription="carousel"
          aria-label={t('getAccess.slides')}
          className="mt-6"
        >
          <div
            ref={scroller}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- arrow keys scroll the slides
            tabIndex={0}
            className="flex snap-x snap-mandatory [scrollbar-width:none] gap-4 overflow-x-auto scroll-smooth px-5 pt-2 pb-6 motion-reduce:scroll-auto"
          >
            {SLIDES.map(({ key, Mock }, i) => (
              <article
                key={key}
                ref={(el) => {
                  slideRefs.current[i] = el
                }}
                data-index={i}
                aria-roledescription="slide"
                aria-label={t('getAccess.slideOf', { n: i + 1, total: SLIDES.length })}
                className="flex w-[82%] max-w-sm shrink-0 snap-center flex-col gap-5 rounded-hero bg-surface-2 p-5"
              >
                <div className="flex min-h-48 flex-col justify-center">
                  <Mock />
                </div>
                <div>
                  <h2 className="font-display text-h2 text-ink">
                    {t(`getAccess.${key}.title` as never)}
                  </h2>
                  <p className="mt-1.5 text-body text-ink-2">
                    {t(`getAccess.${key}.body` as never)}
                  </p>
                </div>
              </article>
            ))}
          </div>

          <div className="flex justify-center gap-1">
            {SLIDES.map(({ key }, i) => (
              <button
                key={key}
                type="button"
                onClick={() => goTo(i)}
                aria-label={t('getAccess.slideOf', { n: i + 1, total: SLIDES.length })}
                aria-current={current === i ? 'true' : undefined}
                className="grid h-11 w-10 place-items-center"
              >
                <span
                  className={cn(
                    'h-2 rounded-full transition-all duration-200',
                    current === i ? 'w-6 bg-primary' : 'w-2 bg-ink-3/40',
                  )}
                />
              </button>
            ))}
          </div>
        </section>
      </main>

      <footer className="fixed inset-x-0 bottom-0 bg-gradient-to-t from-bg via-bg to-bg/0 px-5 pt-8 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
        <div className="mx-auto flex max-w-md flex-col items-center gap-3">
          <a
            href={ctaHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-disabled={!ctaHref}
            className={cn(
              'btn-3d btn-3d-whatsapp inline-flex h-[52px] w-full items-center justify-center gap-2 rounded-control text-title font-semibold',
              !ctaHref && 'pointer-events-none opacity-60',
            )}
          >
            <MessageCircle size={20} aria-hidden="true" />
            {t('getAccess.cta')}
          </a>
          <p className="text-body text-ink-2">
            {t('getAccess.haveAccount')}{' '}
            <Link
              to="/login"
              className="inline-flex min-h-11 items-center font-semibold text-accent-strong"
            >
              {t('getAccess.signIn')}
            </Link>
          </p>
        </div>
      </footer>
    </div>
  )
}
