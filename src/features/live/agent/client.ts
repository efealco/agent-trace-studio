import type { SdkErrors } from './errors'
import type { MessagesClient } from './loop'

/**
 * Lazily load the official SDK (its own chunk, fetched only when a visitor
 * starts a real run) and build a browser client for their key.
 *
 * Key handling: the key is passed in from sessionStorage, never bundled or
 * logged; the SDK sends it only to its base URL, api.anthropic.com.
 * `dangerouslyAllowBrowser` is required for direct browser use and is safe
 * here because the key belongs to the visitor running the page.
 */
export async function createAnthropicClient(
  apiKey: string,
  options: { fetch?: typeof fetch } = {},
): Promise<{ client: MessagesClient; errors: SdkErrors }> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({
    apiKey,
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  })
  return { client, errors: Anthropic }
}

export const API_KEY_STORAGE_KEY = 'ats:live:anthropic-api-key'

export function loadApiKey(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.sessionStorage,
): string {
  try {
    return storage?.getItem(API_KEY_STORAGE_KEY) ?? ''
  } catch {
    return ''
  }
}

export function saveApiKey(
  key: string,
  storage: Pick<Storage, 'setItem' | 'removeItem'> | undefined = globalThis.sessionStorage,
): void {
  try {
    if (key) storage?.setItem(API_KEY_STORAGE_KEY, key)
    else storage?.removeItem(API_KEY_STORAGE_KEY)
  } catch {
    /* storage disabled: keep the key in memory for this page only */
  }
}

/** Light sanity check (format only; the API is the real judge). */
export function looksLikeApiKey(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key.trim())
}
