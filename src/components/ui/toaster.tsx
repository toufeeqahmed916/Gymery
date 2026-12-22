import { useTranslation } from 'react-i18next'
import { Toaster } from 'sonner'
import { useTheme } from '@/hooks/use-theme'

/** Sonner toasts in Gymery colours; follows theme and RTL. */
export default function AppToaster() {
  const { i18n } = useTranslation()
  const { theme } = useTheme()
  return (
    <Toaster
      position="top-center"
      theme={theme}
      dir={i18n.dir()}
      toastOptions={{
        classNames: {
          toast: '!rounded-tile !bg-surface !text-ink !shadow-card !border-border !font-sans',
          description: '!text-ink-2',
        },
      }}
    />
  )
}
