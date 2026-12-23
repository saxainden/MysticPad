import UTIF from 'utif'
import { sniffImage } from './bytes'

export async function displayUrlForAttachment(mime: string, data: Uint8Array): Promise<string> {
  const sniffed = sniffImage(data)
  const kind = sniffed?.mime ?? mime
  if (kind === 'image/tiff') {
    try {
      const ifds = UTIF.decode(data)
      if (ifds[0]) {
        UTIF.decodeImage(data, ifds[0])
        const rgba = UTIF.toRGBA8(ifds[0])
        const canvas = document.createElement('canvas')
        canvas.width = ifds[0].width
        canvas.height = ifds[0].height
        const ctx = canvas.getContext('2d')
        if (ctx) {
          const image = ctx.createImageData(canvas.width, canvas.height)
          image.data.set(rgba)
          ctx.putImageData(image, 0, 0)
          const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
          if (blob) return URL.createObjectURL(blob)
        }
      }
    } catch {
      // Fall through to a raw object URL if TIFF decoding fails.
    }
  }
  const bytes = new Uint8Array(data.byteLength)
  bytes.set(data)
  const blob = new Blob([bytes], { type: kind || 'application/octet-stream' })
  return URL.createObjectURL(blob)
}
