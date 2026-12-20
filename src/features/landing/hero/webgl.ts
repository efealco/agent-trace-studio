/** True when the browser can create a WebGL context. Cached after the first probe. */
let cached: boolean | undefined

export function hasWebGL(): boolean {
  if (cached !== undefined) return cached
  try {
    const canvas = document.createElement('canvas')
    const gl =
      (canvas.getContext('webgl2', {
        failIfMajorPerformanceCaveat: true,
      }) as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl', {
        failIfMajorPerformanceCaveat: true,
      }) as WebGLRenderingContext | null)
    cached = !!gl
    // Release the probe context right away.
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
  } catch {
    cached = false
  }
  return cached
}
