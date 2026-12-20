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
export const ANTHROPIC_API_BASE = 'https://api.anthropic.com'

export async function createAnthropicClient(
  apiKey: string,
  options: { fetch?: typeof fetch } = {},
): Promise<{ client: MessagesClient; errors: SdkErrors }> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({
    apiKey,
    // Pinned so nothing (env, config) can redirect the visitor's key elsewhere.
    baseURL: ANTHROPIC_API_BASE,
    dangerouslyAllowBrowser: true,
    maxRetries: 2,
    ...(options.fetch ? { fetch: options.fetch } : {}),
  })
  return { client, errors: Anthropic }
}
