/**
 * Client-side image compression before upload (CLAUDE.md §4 free-plan rules):
 * max 1280px (logos 512px), WebP ~0.75, stepping quality down until the file
 * fits the bucket limit (logos 200 KB, photos 150 KB, screenshots 300 KB).
 */
export const IMAGE_LIMITS = {
  logo: { maxSide: 512, maxBytes: 200 * 1024 },
  photo: { maxSide: 1280, maxBytes: 150 * 1024 },
  screenshot: { maxSide: 1280, maxBytes: 300 * 1024 },
} as const

export type ImageKind = keyof typeof IMAGE_LIMITS

export async function compressImage(file: File, kind: ImageKind): Promise<Blob> {
  const { maxSide, maxBytes } = IMAGE_LIMITS[kind]
  const bitmap = await createImageBitmap(file)
  let scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))

  for (let attempt = 0; attempt < 6; attempt++) {
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext('2d')
    if (!ctx) break
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const quality = Math.max(0.45, 0.75 - attempt * 0.08)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    )
    if (blob && blob.size <= maxBytes) {
      bitmap.close()
      return blob
    }
    scale *= 0.85
  }
  bitmap.close()
  throw new Error('image_too_large')
}
