import { useQuery } from '@tanstack/react-query'
import i18n from '@/lib/i18n'

/** Check-in QR (§7.2.17): the QR holds the member_code; the scanner reads it back. */
export async function qrDataUrl(text: string, width = 512): Promise<string> {
  const QR = (await import('qrcode')).default
  return QR.toDataURL(text, {
    margin: 1,
    width,
    errorCorrectionLevel: 'M',
    color: { dark: '#1D1020', light: '#FFFFFF' },
  })
}

export function useQrDataUrl(text: string | null | undefined) {
  return useQuery({
    queryKey: ['qr', text],
    enabled: !!text,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    queryFn: () => qrDataUrl(text as string),
  })
}

/** Loads an image (e.g. the public gym logo) and re-encodes it as PNG for jsPDF. */
async function imageAsPng(url: string): Promise<{ data: string; ratio: number } | null> {
  try {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    const side = 256
    const ratio = img.naturalWidth / img.naturalHeight || 1
    canvas.width = ratio >= 1 ? side : Math.round(side * ratio)
    canvas.height = ratio >= 1 ? Math.round(side / ratio) : side
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
    return { data: canvas.toDataURL('image/png'), ratio }
  } catch {
    return null
  }
}

export type QrCardInput = { full_name: string; member_code: string }

/**
 * A4 sheet of QR cards (8 per page, 2 × 4), drawn straight into jsPDF so it stays
 * sharp and fast for hundreds of members. Labels use English: the built-in PDF
 * font cannot draw Urdu script.
 */
export async function buildQrPdf(
  gym: { name: string; logo_url: string | null },
  members: QrCardInput[],
): Promise<Blob> {
  const [{ jsPDF }, logo] = await Promise.all([
    import('jspdf'),
    gym.logo_url ? imageAsPng(gym.logo_url) : Promise.resolve(null),
    i18n.loadLanguages('en'),
  ])
  const t = i18n.getFixedT('en')
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true })

  const margin = 12
  const gapX = 10
  const gapY = 7
  const cardW = 88
  const cardH = 62
  const perPage = 8
  const plum = '#35063E'
  const ink = '#1D1020'
  const muted = '#8D8191'

  for (let i = 0; i < members.length; i++) {
    const m = members[i] as QrCardInput
    const slot = i % perPage
    if (i > 0 && slot === 0) doc.addPage()
    const x = margin + (slot % 2) * (cardW + gapX)
    const y = margin + Math.floor(slot / 2) * (cardH + gapY)

    // card + header band
    doc.setDrawColor('#ECE5EE')
    doc.setLineWidth(0.3)
    doc.setFillColor('#FFFFFF')
    doc.roundedRect(x, y, cardW, cardH, 4, 4, 'FD')
    doc.setFillColor(plum)
    doc.roundedRect(x, y, cardW, 13, 4, 4, 'F')
    doc.rect(x, y + 8, cardW, 5, 'F')

    let textX = x + 5
    if (logo) {
      let h = 8
      let w = h * logo.ratio
      if (w > 16) {
        w = 16
        h = w / logo.ratio
      }
      // alias: the logo is stored once and reused on every card
      doc.addImage(logo.data, 'PNG', x + 4, y + 6.5 - h / 2, w, h, 'gym-logo', 'FAST')
      textX = x + 6 + w
    }
    doc.setTextColor('#FFFFFF')
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(10)
    doc.text(doc.splitTextToSize(gym.name, cardW - (textX - x) - 4)[0] as string, textX, y + 8)

    // QR on the right
    const qr = await qrDataUrl(m.member_code, 240)
    const qrSize = 42
    doc.addImage(qr, 'PNG', x + cardW - qrSize - 3, y + 16, qrSize, qrSize, undefined, 'FAST')

    // member details on the left
    const leftW = cardW - qrSize - 10
    doc.setTextColor(ink)
    doc.setFontSize(12)
    const lines = doc.splitTextToSize(m.full_name, leftW) as string[]
    const name = lines.slice(0, 2)
    if (lines.length > 2) name[1] = `${name[1] ?? ''}...`
    doc.text(name, x + 5, y + 22)
    const afterName = y + 22 + name.length * 5
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7.5)
    doc.setTextColor(muted)
    doc.text(t('qr.code').toUpperCase(), x + 5, afterName + 3)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(15)
    doc.setTextColor(plum)
    doc.text(m.member_code, x + 5, afterName + 10)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(7)
    doc.setTextColor(muted)
    doc.text(doc.splitTextToSize(t('qr.scan'), leftW) as string[], x + 5, y + cardH - 9)
    doc.text(t('app.poweredBy'), x + 5, y + cardH - 4)
  }

  return doc.output('blob')
}
