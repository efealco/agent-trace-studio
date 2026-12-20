import type { Trace } from '@/core/trace/schema'
import { importAny } from '@/core/trace/importers'

/**
 * Share links: the trace JSON is gzip-compressed (CompressionStream) and
 * base64url-encoded into the URL hash, `#t=<payload>`. The hash never reaches
 * a server, so a shared trace stays between the people who have the link.
 */
export const SHARE_HASH_PREFIX = '#t='
/** Longest payload we put in a URL (~48 KB). Larger traces are offered as a download. */
export const MAX_SHARE_PAYLOAD_CHARS = 48_000
/** Refuse to inflate more than this (zip-bomb guard). */
export const MAX_DECODED_BYTES = 8 * 1024 * 1024

async function pipe(
  bytes: Uint8Array,
  transform: GenericTransformStream,
  limit?: number,
): Promise<Uint8Array> {
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(transform as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)
  const reader = stream.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (limit !== undefined && total > limit) {
      await reader.cancel()
      throw new Error('Shared trace is too large to open')
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.byteLength
  }
  return out
}

export function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  const CHUNK = 0x8000
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return btoa(bin).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function fromBase64Url(text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('Share link is malformed')
  const b64 =
    text.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - (text.length % 4)) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

/** Compact JSON -> gzip -> base64url. */
export async function encodeTrace(trace: Trace): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(trace))
  return toBase64Url(await pipe(json, new CompressionStream('gzip')))
}

/** base64url -> gunzip -> JSON -> validated trace (normalized or Anthropic transcript). */
export async function decodeTrace(payload: string): Promise<Trace> {
  let bytes: Uint8Array
  try {
    bytes = await pipe(fromBase64Url(payload), new DecompressionStream('gzip'), MAX_DECODED_BYTES)
  } catch (e) {
    if ((e as Error).message.includes('too large')) throw e
    throw new Error('Share link is corrupted or truncated', { cause: e })
  }
  let data: unknown
  try {
    data = JSON.parse(new TextDecoder().decode(bytes))
  } catch (e) {
    throw new Error('Share link does not contain valid JSON', { cause: e })
  }
  return importAny(data)
}

export type ShareLinkResult =
  | { ok: true; url: string; payloadChars: number }
  | { ok: false; reason: 'too_large'; payloadChars: number }

/** Build `<base>studio?view=live#t=<payload>`, or report that the trace is too large. */
export async function buildShareLink(
  trace: Trace,
  base: string = `${location.origin}${import.meta.env.BASE_URL}`,
  maxChars = MAX_SHARE_PAYLOAD_CHARS,
): Promise<ShareLinkResult> {
  const payload = await encodeTrace(trace)
  if (payload.length > maxChars)
    return { ok: false, reason: 'too_large', payloadChars: payload.length }
  const root = base.endsWith('/') ? base : `${base}/`
  return {
    ok: true,
    // No `trace=` param: the studio would redirect an unknown id before the hash is read.
    url: `${root}studio?view=live${SHARE_HASH_PREFIX}${payload}`,
    payloadChars: payload.length,
  }
}

/** Extract the payload from a location hash, if it is a share link. */
export function payloadFromHash(hash: string): string | null {
  if (!hash.startsWith(SHARE_HASH_PREFIX)) return null
  const payload = hash.slice(SHARE_HASH_PREFIX.length)
  return payload.length ? payload : null
}
