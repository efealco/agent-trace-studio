/** Token-type colors shared by analytics and compare. */
export const TOKEN_SEGMENTS = [
  { key: 'inputTokens', label: 'Input', color: 'var(--kind-user)' },
  { key: 'outputTokens', label: 'Output', color: 'var(--kind-assistant)' },
  { key: 'cacheReadTokens', label: 'Cache read', color: 'var(--kind-tool_result)' },
  { key: 'cacheWriteTokens', label: 'Cache write', color: 'var(--kind-tool_call)' },
] as const
