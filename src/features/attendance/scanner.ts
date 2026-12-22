/**
 * Camera QR scanner for check-in mode (§7.2.8). Uses the phone's built-in
 * BarcodeDetector when it has one (fast on Android Chrome); otherwise loads
 * @zxing/browser on demand. QR content is the member_code (or a link ending in it).
 */

export type ScanProblem = 'insecure' | 'denied' | 'unavailable'

export class ScannerError extends Error {
  problem: ScanProblem
  constructor(problem: ScanProblem) {
    super(problem)
    this.problem = problem
    this.name = 'ScannerError'
  }
}

type DetectedCode = { rawValue: string }
type BarcodeDetectorLike = { detect: (source: HTMLVideoElement) => Promise<DetectedCode[]> }
type BarcodeDetectorCtor = {
  new (opts: { formats: string[] }): BarcodeDetectorLike
  getSupportedFormats: () => Promise<string[]>
}

async function nativeDetector(): Promise<BarcodeDetectorLike | null> {
  const Ctor = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
  if (!Ctor) return null
  try {
    const formats = await Ctor.getSupportedFormats()
    return formats.includes('qr_code') ? new Ctor({ formats: ['qr_code'] }) : null
  } catch {
    return null
  }
}

/** "https://…/m/ABC123" or " abc123 " → "ABC123". */
export function codeFromScan(text: string): string {
  const trimmed = text.trim()
  const last =
    trimmed
      .split(/[/?#=]/)
      .filter(Boolean)
      .pop() ?? trimmed
  return last.toUpperCase()
}

/** Starts the back camera and calls `onCode` for every QR it reads. Returns a stop function. */
export async function startScanner(
  video: HTMLVideoElement,
  onCode: (text: string) => void,
): Promise<() => void> {
  if (!window.isSecureContext) throw new ScannerError('insecure')
  if (!navigator.mediaDevices?.getUserMedia) throw new ScannerError('unavailable')

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    })
  } catch (err) {
    const name = err instanceof DOMException ? err.name : ''
    throw new ScannerError(
      name === 'NotAllowedError' || name === 'SecurityError' ? 'denied' : 'unavailable',
    )
  }

  const stopStream = () => {
    for (const track of stream.getTracks()) track.stop()
    video.srcObject = null
  }

  const detector = await nativeDetector()
  if (detector) {
    video.srcObject = stream
    video.muted = true
    video.playsInline = true
    await video.play().catch(() => undefined)
    let stopped = false
    let timer = 0
    const tick = async () => {
      if (stopped) return
      try {
        if (video.readyState >= 2) {
          const codes = await detector.detect(video)
          if (codes[0]?.rawValue) onCode(codes[0].rawValue)
        }
      } catch {
        // a bad frame; keep going
      }
      if (!stopped) timer = window.setTimeout(() => void tick(), 220)
    }
    void tick()
    return () => {
      stopped = true
      window.clearTimeout(timer)
      stopStream()
    }
  }

  try {
    const { BrowserQRCodeReader } = await import('@zxing/browser')
    const reader = new BrowserQRCodeReader(undefined, { delayBetweenScanAttempts: 250 })
    const controls = await reader.decodeFromStream(stream, video, (result) => {
      if (result) onCode(result.getText())
    })
    return () => {
      controls.stop()
      stopStream()
    }
  } catch (err) {
    stopStream()
    console.warn('qr scanner', err)
    throw new ScannerError('unavailable')
  }
}
