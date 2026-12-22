import { Moon, Sun } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@/hooks/use-theme'
import { cn } from '@/lib/cn'

export function ThemeToggle({ className }: { className?: string }) {
  const { t } = useTranslation()
  const { theme, setTheme } = useTheme()
  const dark = theme === 'dark'
  return (
    <button
      type="button"
      onClick={() => setTheme(dark ? 'light' : 'dark')}
      aria-label={`${t('common.theme')}: ${dark ? t('common.dark') : t('common.light')}`}
      className={cn(
        'btn-3d btn-3d-secondary grid size-11 place-items-center rounded-full text-ink-2',
        className,
      )}
    >
      {dark ? <Moon size={19} /> : <Sun size={19} />}
    </button>
  )
}
