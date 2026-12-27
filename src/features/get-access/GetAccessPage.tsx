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

/** Every slide twice: after the last one the first follows on, without rewinding. */
const LOOP = [...SLIDES, ...SLIDES]
const STEP_MS = 2000
/** A touch or a tap on a dot gives this long to read before the cards move again. */
const REST_MS = 5000

/** Public marketing page: feature cards that move by themselves (or by swipe) + WhatsApp CTA (§7.1.2). No sign-up. */
export default function GetAccessPage() {
  const { t } = useTranslation()
  const scroller = useRef<HTMLDivElement>(null)
  const slideRefs = useRef<(HTMLElement | null)[]>([])
  const [current, setCurrent] = useState(0)
  const position = useRef(0)
  const hold = useRef(false)
  const restUntil = useRef(0)

  useEffect(() => {
    const root = scroller.current
    if (!root) return
    // The card nearest the middle; at the very start that is always the first one.
    const track = () => {
      const a = root.getBoundingClientRect()
      const distance = (el: HTMLElement | null) => {
        if (!el) return Infinity
        const b = el.getBoundingClientRect()
        return Math.abs(b.left + b.width / 2 - (a.left + a.width / 2))
      }
      const all = slideRefs.current.map(distance)
      position.current = Math.abs(root.scrollLeft) < 4 ? 0 : all.indexOf(Math.min(...all))
      setCurrent(position.current % SLIDES.length)
    }
    root.addEventListener('scroll', track, { passive: true })
    return () => root.removeEventListener('scroll', track)
  }, [])

  // Scrolls only the row of cards, never the page.
  const goTo = (i: number, behavior: ScrollBehavior = 'smooth') => {
    const root = scroller.current
    const el = slideRefs.current[i]
    if (!root || !el) return
    const a = root.getBoundingClientRect()
    const b = el.getBoundingClientRect()
    root.scrollBy({ left: b.left + b.width / 2 - (a.left + a.width / 2), behavior })
  }

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const timer = window.setInterval(() => {
      if (hold.current || document.hidden || Date.now() < restUntil.current) return
      // In the second set: jump back to the same card in the first set (looks identical)
      if (position.current > SLIDES.length) {
        position.current -= SLIDES.length
        goTo(position.current, 'instant')
      }
      goTo(position.current + 1)
    }, STEP_MS)
    return () => window.clearInterval(timer)
  }, [])

  const rest = () => {
    restUntil.current = Date.now() + REST_MS
  }

  const ctaHref = SALES_WHATSAPP ? waLink(SALES_WHATSAPP, t('getAccess.waMessage')) : undefined

  return (
    <div className="flex min-h-dvh flex-col bg-bg">
      <header className="mx-auto flex w-full max-w-3xl items-center justify-between gap-3 px-5 pt-4">
        <Link to="/login" aria-label="Gymery" className="inline-flex min-h-11 items-center">
          <Logo />
        </Link>
        <LanguageToggle />
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col pt-8 pb-48">
        <div className="px-5">
          <h1 className="font-display text-h1 text-ink">{t('getAccess.title')}</h1>
          <p className="mt-2 text-body text-ink-2">{t('app.pitch')}</p>
        </div>

        {/* Only pauses the moving cards; nothing here needs a mouse */}
        {/* oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
        <section
          aria-roledescription="carousel"
          aria-label={t('getAccess.slides')}
          className="mt-6"
          onPointerEnter={(e) => (hold.current = e.pointerType === 'mouse')}
          onPointerLeave={() => (hold.current = false)}
          onTouchStart={rest}
          onTouchMove={rest}
          onKeyDown={rest}
        >
          <div
            ref={scroller}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- arrow keys scroll the slides
            tabIndex={0}
            className="flex snap-x snap-mandatory [scrollbar-width:none] gap-4 overflow-x-auto scroll-smooth px-5 pt-2 pb-6 motion-reduce:scroll-auto"
          >
            {LOOP.map(({ key, Mock }, i) => (
              <article
                key={i}
                aria-hidden={i >= SLIDES.length || undefined}
                ref={(el) => {
                  slideRefs.current[i] = el
                }}
                data-index={i}
                aria-roledescription="slide"
                aria-label={t('getAccess.slideOf', {
                  n: (i % SLIDES.length) + 1,
                  total: SLIDES.length,
                })}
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
                onClick={() => {
                  rest()
                  goTo(i)
                }}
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
