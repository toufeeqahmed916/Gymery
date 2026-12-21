// WhatsApp via free wa.me click-to-chat links only (CLAUDE.md §9).
// Never use whatsapp-web.js, Baileys or any unofficial automation.

/** 03001234567 / +923001234567 → 923001234567 */
export const toIntlPK = (phone: string) => phone.replace(/\D/g, '').replace(/^0/, '92')

export const waLink = (phone: string, text: string) =>
  `https://wa.me/${toIntlPK(phone)}?text=${encodeURIComponent(text)}`

export const openWhatsApp = (phone: string, text: string) => {
  window.open(waLink(phone, text), '_blank', 'noopener,noreferrer')
}

export type TemplateVars = Partial<
  Record<
    | 'member_name'
    | 'gym_name'
    | 'plan'
    | 'end_date'
    | 'days_left'
    | 'amount'
    | 'balance'
    | 'payment_accounts'
    | 'receipt_no'
    | 'trainer_name'
    | 'card_link',
    string | number
  >
>

/** Replaces `{variable}` placeholders; unknown variables are left as-is. */
export function renderTemplate(body: string, vars: TemplateVars): string {
  return body.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = vars[key as keyof TemplateVars]
    return value === undefined ? match : String(value)
  })
}
