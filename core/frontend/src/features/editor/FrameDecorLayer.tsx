import { useEffect, useRef, useState } from 'react'
import type { Template } from '../templates/catalog'
import { findFrameStyle } from '../templates/frameStyles'
import { drawFrameDecor } from './frameDecor'
import { ensureFont } from './fonts'
import type { FramePreset } from './presets'

interface Props {
  template: Template
  frameStyleId: string | undefined
  frame: FramePreset
}

/**
 * The frame style's marks on the preview, drawn by the same code as the export onto a canvas the size of the preview,
 * so what you see is exactly what you save. It sits above the photos and below stickers and text.
 */
export function FrameDecorLayer({ template, frameStyleId, frame }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const style = findFrameStyle(frameStyleId)
  const [fontsLoaded, setFontsLoaded] = useState(0)

  // Redraw once the style's fonts arrive; until then the marks show in a fallback font.
  useEffect(() => {
    let live = true
    void Promise.all((style.fonts ?? []).map(ensureFont)).then(() => live && setFontsLoaded((n) => n + 1))
    return () => {
      live = false
    }
  }, [style])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !style.decorate) return
    const draw = () => {
      const { width, height } = canvas.getBoundingClientRect()
      const context = width && height ? canvas.getContext('2d') : null
      if (!context) return
      const scale = window.devicePixelRatio || 1
      canvas.width = Math.round(width * scale)
      canvas.height = Math.round(height * scale)
      context.setTransform(scale, 0, 0, scale, 0, 0)
      context.clearRect(0, 0, width, height)
      drawFrameDecor(context, template, frameStyleId, frame, width, height)
    }
    draw()
    if (typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    return () => observer.disconnect()
  }, [template, frameStyleId, frame, style, fontsLoaded])

  if (!style.decorate) return null
  return <canvas ref={canvasRef} aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
}
