import type { ColorKey } from './helixLayout'

export type Rgb = [number, number, number]
export type Palette = Record<ColorKey, Rgb>

/** sRGB fallbacks (0..1) close to the dark-theme kind tokens, for jsdom / failed parsing. */
export const FALLBACK_PALETTE: Palette = {
  user: [0.42, 0.68, 1],
  assistant: [0.7, 0.6, 1],
  thinking: [1, 0.6, 0.85],
  tool_call: [1, 0.78, 0.35],
  tool_result: [0.35, 0.88, 0.66],
  error: [1, 0.45, 0.42],
  subagent: [0.4, 0.86, 0.95],
  strand: [0.55, 0.5, 1],
}

const VARS: Record<ColorKey, string> = {
  user: '--kind-user',
  assistant: '--kind-assistant',
  thinking: '--kind-thinking',
  tool_call: '--kind-tool_call',
  tool_result: '--kind-tool_result',
  error: '--kind-error',
  subagent: '--kind-subagent',
  strand: '--accent',
}

/**
 * Resolve the themed CSS color tokens (oklch) to sRGB by painting them onto a
 * 1×1 canvas: works for any CSS color syntax the browser understands.
 */
export function readPalette(el: Element = document.documentElement): Palette {
  const out: Palette = { ...FALLBACK_PALETTE }
  let ctx: CanvasRenderingContext2D | null
  try {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1
    ctx = canvas.getContext('2d', { willReadFrequently: true })
  } catch {
    ctx = null
  }
  if (!ctx) return out
  const style = getComputedStyle(el)
  for (const key of Object.keys(VARS) as ColorKey[]) {
    const value = style.getPropertyValue(VARS[key]).trim()
    if (!value) continue
    ctx.clearRect(0, 0, 1, 1)
    ctx.fillStyle = '#000'
    ctx.fillStyle = value
    ctx.fillRect(0, 0, 1, 1)
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
    if (a) out[key] = [r! / 255, g! / 255, b! / 255]
  }
  return out
}

export const toCss = ([r, g, b]: Rgb, alpha = 1) =>
  `rgb(${Math.round(r * 255)} ${Math.round(g * 255)} ${Math.round(b * 255)} / ${alpha})`
