/** The visitor's API key lives in sessionStorage only (cleared when the tab closes). */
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
