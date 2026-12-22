import {
  Banknote,
  CircleEllipsis,
  Landmark,
  Smartphone,
  Wallet,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import type { PaymentMethod } from '@/types/database'

/** Payment method tiles (Cash, JazzCash, Easypaisa, Bank, Raast, Other — §7.2.6). */
export const METHOD_ICONS: Record<PaymentMethod, LucideIcon> = {
  cash: Banknote,
  jazzcash: Smartphone,
  easypaisa: Wallet,
  bank: Landmark,
  raast: Zap,
  other: CircleEllipsis,
}
