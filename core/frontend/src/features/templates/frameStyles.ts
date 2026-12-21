import QRCode from 'qrcode'
import type { Proportions } from './shape'

/** Everything a frame style needs to draw its marks, in the pixels of the canvas it draws on. */
export interface DecorScene {
  width: number
  height: number
  padding: number
  gridTop: number
  gridBottom: number
  cells: { x: number; y: number; width: number; height: number }[]
  ink: string
  background: string
  /** The address the Ephemora mark's QR code opens. */
  siteUrl: string
  date: Date
}

/**
 * A frame style is the decoration around the photos, chosen on Choose look and independent of the frame colour (its
 * marks are drawn in the frame's ink). `reshape` makes room for the marks in the composition's own units (`short` is
 * the short side); `decorate` draws them on the preview's canvas layer and on every export the same way.
 */
export interface FrameStyle {
  id: string
  label: string
  description: string
  reshape?: (p: Proportions, short: number) => Proportions
  /** Corner radius of each photo, as a share of the photo's short side. */
  photoRadius?: number
  decorate?: (context: CanvasRenderingContext2D, scene: DecorScene) => void
  /** Fonts the marks are drawn in, loaded before any export. */
  fonts?: string[]
}

const short = (scene: DecorScene) => Math.min(scene.width, scene.height)

function withInk(context: CanvasRenderingContext2D, scene: DecorScene, alpha: number, draw: () => void) {
  context.save()
  context.filter = 'none'
  context.globalAlpha = alpha
  context.strokeStyle = scene.ink
  context.fillStyle = scene.ink
  draw()
  context.restore()
}

/** Relative luminance, enough to tell a light colour from a dark one. */
function luminance(color: string) {
  const hex = color.replace('#', '')
  if (!/^[0-9a-f]{6}$/i.test(hex)) return 0.5
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const qrCache = new Map<string, ReturnType<typeof QRCode.create>['modules']>()

/** The QR pattern for a text, worked out once: video export draws it on every frame. */
function qrModules(text: string) {
  let modules = qrCache.get(text)
  if (!modules) {
    modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules
    qrCache.set(text, modules)
  }
  return modules
}

/** Draws a QR code. Scanners expect dark modules on a light ground, so on a dark frame it sits on a light tile. */
function drawQr(context: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, scene: DecorScene) {
  const modules = qrModules(text)
  const dark = luminance(scene.ink) < luminance(scene.background) ? scene.ink : scene.background
  const light = dark === scene.ink ? scene.background : scene.ink
  const cell = size / modules.size
  context.save()
  context.filter = 'none'
  if (light === scene.ink) {
    const quiet = cell * 2
    context.fillStyle = light
    context.fillRect(x - quiet, y - quiet, size + quiet * 2, size + quiet * 2)
  }
  context.fillStyle = dark
  for (let row = 0; row < modules.size; row++) {
    for (let col = 0; col < modules.size; col++) {
      // A hair of overlap stops seams between modules at small sizes.
      if (modules.get(row, col)) context.fillRect(x + col * cell, y + row * cell, cell + 0.4, cell + 0.4)
    }
  }
  context.restore()
}

function letterSpacing(context: CanvasRenderingContext2D, spacing: string) {
  // letterSpacing is newer than the rest of canvas text; without it the mark is simply set tighter.
  if ('letterSpacing' in context) (context as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = spacing
}

const formatDate = (date: Date) => [date.getDate(), date.getMonth() + 1, date.getFullYear()].map((n) => String(n).padStart(2, '0')).join(' · ')

export const frameStyles: FrameStyle[] = [
  { id: 'bare', label: 'Bare', description: 'Just your photos and the frame colour.' },
  {
    id: 'ephemora',
    label: 'Ephemora',
    description: 'Our wordmark and a QR code above slim, even margins.',
    fonts: ['montserrat'],
    reshape: (p, s) => ({ ...p, padding: 0.04 * s, gap: 0.04 * s, header: 0.16 * s }),
    decorate: (context, scene) => {
      const s = short(scene)
      const middle = scene.gridTop / 2 + scene.padding * 0.15
      const qr = 0.1 * s
      withInk(context, scene, 1, () => {
        context.textBaseline = 'middle'
        context.textAlign = 'left'
        context.font = `500 ${0.068 * s}px "Montserrat", sans-serif`
        letterSpacing(context, `${0.004 * s}px`)
        context.fillText('EPHEMORA', scene.padding, middle)
      })
      drawQr(context, scene.siteUrl, scene.width - scene.padding - qr, middle - qr / 2, qr, scene)
    },
  },
  {
    id: 'gallery',
    label: 'Gallery mat',
    description: 'A wide, bottom-weighted mat with a hairline round each photo.',
    reshape: (p, s) => ({ ...p, padding: Math.max(p.padding * 1.7, 0.075 * s), gap: Math.max(p.gap * 1.4, 0.05 * s), captionHeight: Math.max(p.captionHeight, 0.16 * s) }),
    decorate: (context, scene) => {
      const s = short(scene)
      const offset = 0.014 * s
      withInk(context, scene, 0.55, () => {
        context.lineWidth = Math.max(1, 0.0022 * s)
        scene.cells.forEach((cell) => context.strokeRect(cell.x - offset, cell.y - offset, cell.width + offset * 2, cell.height + offset * 2))
      })
    },
  },
  {
    id: 'stationery',
    label: 'Stationery',
    description: 'A fine double rule, like a letterpress card.',
    reshape: (p, s) => ({ ...p, padding: p.padding + 0.035 * s }),
    decorate: (context, scene) => {
      const s = short(scene)
      const outer = 0.026 * s
      const inner = outer + 0.011 * s
      withInk(context, scene, 0.8, () => {
        context.lineWidth = Math.max(1, 0.0035 * s)
        context.strokeRect(outer, outer, scene.width - outer * 2, scene.height - outer * 2)
        context.lineWidth = Math.max(1, 0.0015 * s)
        context.strokeRect(inner, inner, scene.width - inner * 2, scene.height - inner * 2)
      })
    },
  },
  {
    id: 'film',
    label: 'Film',
    description: 'Sprocket holes and edge print, like a 35 mm strip.',
    fonts: ['space-mono'],
    reshape: (p, s) => ({ ...p, padding: Math.max(p.padding, 0.12 * s) }),
    decorate: (context, scene) => {
      const s = short(scene)
      const vertical = scene.height >= scene.width
      const length = vertical ? scene.height : scene.width
      const holeAcross = 0.042 * s
      const holeAlong = 0.03 * s
      const pitch = holeAlong * 2.2
      const count = Math.floor((length - pitch) / pitch)
      const start = (length - (count - 1) * pitch) / 2
      const edge = scene.padding * 0.3
      withInk(context, scene, 0.9, () => {
        for (let i = 0; i < count; i++) {
          const along = start + i * pitch - holeAlong / 2
          for (const side of [edge - holeAcross / 2, (vertical ? scene.width : scene.height) - edge - holeAcross / 2]) {
            context.beginPath()
            if (vertical) context.roundRect?.(side, along, holeAcross, holeAlong, holeAlong * 0.25)
            else context.roundRect?.(along, side, holeAlong, holeAcross, holeAlong * 0.25)
            context.fill()
          }
        }
      })
      withInk(context, scene, 0.6, () => {
        context.font = `400 ${0.026 * s}px "Space Mono", monospace`
        context.textBaseline = 'middle'
        context.textAlign = 'center'
        const lane = scene.padding * 0.72
        scene.cells.forEach((cell, i) => {
          const label = `${i + 1}  ▸  ${i + 1}A`
          if (vertical) {
            context.save()
            context.translate(lane, cell.y + cell.height / 2)
            context.rotate(-Math.PI / 2)
            context.fillText(label, 0, 0)
            context.restore()
          } else {
            context.fillText(label, cell.x + cell.width / 2, scene.height - lane)
          }
        })
        const mark = 'EPHEMORA 400'
        if (vertical) {
          context.save()
          context.translate(scene.width - lane, scene.height / 2)
          context.rotate(Math.PI / 2)
          context.fillText(mark, 0, 0)
          context.restore()
        } else {
          context.fillText(mark, scene.width / 2, lane)
        }
      })
    },
  },
  {
    id: 'soft',
    label: 'Soft',
    description: 'Rounded photo corners and a little more air.',
    photoRadius: 0.08,
    reshape: (p) => ({ ...p, padding: p.padding * 1.2, gap: p.gap * 1.2 }),
  },
  {
    id: 'keepsake',
    label: 'Keepsake',
    description: 'The date set between fine rules above the photos.',
    fonts: ['cormorant'],
    reshape: (p, s) => ({ ...p, header: 0.085 * s }),
    decorate: (context, scene) => {
      const s = short(scene)
      const middle = scene.padding * 0.55 + scene.gridTop / 2
      const text = formatDate(scene.date)
      withInk(context, scene, 0.85, () => {
        context.font = `500 ${0.04 * s}px "Ephemora Cormorant", Georgia, serif`
        letterSpacing(context, `${0.006 * s}px`)
        context.textAlign = 'center'
        context.textBaseline = 'middle'
        context.fillText(text, scene.width / 2, middle)
        const half = context.measureText(text).width / 2 + 0.03 * s
        const rule = Math.min(0.16 * s, scene.width / 2 - half - scene.padding)
        context.lineWidth = Math.max(1, 0.002 * s)
        context.beginPath()
        context.moveTo(scene.width / 2 - half - rule, middle)
        context.lineTo(scene.width / 2 - half, middle)
        context.moveTo(scene.width / 2 + half, middle)
        context.lineTo(scene.width / 2 + half + rule, middle)
        context.stroke()
      })
    },
  },
  {
    id: 'deco',
    label: 'Deco',
    description: 'Stepped Art Deco corners for a champagne-toast feel.',
    reshape: (p, s) => ({ ...p, padding: Math.max(p.padding, 0.085 * s) }),
    decorate: (context, scene) => {
      const s = short(scene)
      const inset = 0.022 * s
      const step = 0.012 * s
      const arm = 0.11 * s
      withInk(context, scene, 0.8, () => {
        context.lineWidth = Math.max(1, 0.003 * s)
        const corners: [number, number, number, number][] = [
          [inset, inset, 1, 1], [scene.width - inset, inset, -1, 1],
          [inset, scene.height - inset, 1, -1], [scene.width - inset, scene.height - inset, -1, -1],
        ]
        context.beginPath()
        for (const [x, y, dx, dy] of corners) {
          for (let i = 0; i < 3; i++) {
            const o = i * step
            const reach = arm - i * step * 2.2
            context.moveTo(x + dx * o, y + dy * (o + reach))
            context.lineTo(x + dx * o, y + dy * o)
            context.lineTo(x + dx * (o + reach), y + dy * o)
          }
        }
        context.stroke()
        for (const [x, y, dx, dy] of corners) {
          const cx = x + dx * step * 3.6
          const cy = y + dy * step * 3.6
          const r = step * 0.55
          context.beginPath()
          context.moveTo(cx, cy - r)
          context.lineTo(cx + r, cy)
          context.lineTo(cx, cy + r)
          context.lineTo(cx - r, cy)
          context.closePath()
          context.fill()
        }
      })
    },
  },
]

export const findFrameStyle = (id: string | null | undefined) => frameStyles.find((style) => style.id === id) ?? frameStyles[0]

/** Where the Ephemora mark's QR code points: the configured public address, or this site. */
export const siteUrl = () => (import.meta.env.VITE_SITE_URL as string | undefined) || (typeof window !== 'undefined' ? window.location.origin : 'https://ephemora.app')
