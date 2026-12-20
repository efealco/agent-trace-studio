/** "claude-haiku-5-5" -> "haiku 5.5" for compact labels. */
export function shortModel(model?: string): string | undefined {
  return model
    ?.replace(/^claude-/, '')
    .replace(/-\d{8}$/, '')
    .replace(/-(\d+)-(\d+)$/, ' $1.$2')
}
