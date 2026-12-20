import { DOCS, type DocEntry } from './corpus'

/** Okapi BM25 over the bundled corpus (title boosted, light stemming, stopwords). */
const STOPWORDS = new Set(
  'a an and are as at be by for from has have how i in is it its of on or that the this to was what when which with you your do does can should vs about into than then'.split(
    ' ',
  ),
)

export function tokenizeText(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((t) => !STOPWORDS.has(t)).map(stem)
}

/** Tiny suffix stripper: enough to match "databases" ~ "database", "quantized" ~ "quantize". */
function stem(t: string): string {
  if (t.length <= 3) return t
  if (t.endsWith('ies') && t.length > 4) return t.slice(0, -3) + 'y'
  if (t.endsWith('ing') && t.length > 5) return t.slice(0, -3)
  if (t.endsWith('ed') && t.length > 4) return t.slice(0, -2)
  if (t.endsWith('es') && t.length > 4 && /(ss|x|ch|sh)es$/.test(t)) return t.slice(0, -2)
  if (t.endsWith('s') && !t.endsWith('ss')) return t.slice(0, -1)
  return t
}

interface IndexedDoc {
  doc: DocEntry
  tf: Map<string, number>
  length: number
}

const K1 = 1.2
const B = 0.75
const TITLE_BOOST = 2

function buildIndex(docs: readonly DocEntry[]) {
  const indexed: IndexedDoc[] = docs.map((doc) => {
    const tokens = [
      ...Array.from({ length: TITLE_BOOST }, () => tokenizeText(doc.title)).flat(),
      ...tokenizeText(doc.tags.join(' ')),
      ...tokenizeText(doc.body),
    ]
    const tf = new Map<string, number>()
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1)
    return { doc, tf, length: tokens.length }
  })
  const df = new Map<string, number>()
  for (const d of indexed) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1)
  const avgLength = indexed.reduce((s, d) => s + d.length, 0) / Math.max(indexed.length, 1)
  return { indexed, df, avgLength, n: indexed.length }
}

let index: ReturnType<typeof buildIndex> | null = null

export interface SearchHit {
  id: string
  title: string
  score: number
  snippet: string
}

export function searchDocs(query: string, topK = 3, docs: readonly DocEntry[] = DOCS): SearchHit[] {
  const idx = docs === DOCS ? (index ??= buildIndex(DOCS)) : buildIndex(docs)
  const terms = [...new Set(tokenizeText(query))]
  if (terms.length === 0) return []
  const scored = idx.indexed.map((d) => {
    let score = 0
    for (const term of terms) {
      const f = d.tf.get(term)
      if (!f) continue
      const n = idx.df.get(term) ?? 0
      const idf = Math.log(1 + (idx.n - n + 0.5) / (n + 0.5))
      score += (idf * (f * (K1 + 1))) / (f + K1 * (1 - B + (B * d.length) / idx.avgLength))
    }
    return { d, score }
  })
  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
    .map(({ d, score }) => ({
      id: d.doc.id,
      title: d.doc.title,
      score: Math.round(score * 100) / 100,
      snippet: bestSnippet(d.doc.body, terms),
    }))
}

/** The sentence window with the most query-term hits (max ~320 chars). */
function bestSnippet(body: string, terms: string[]): string {
  const sentences = body.match(/[^.!?]+[.!?]+/g) ?? [body]
  let best = 0
  let bestScore = -1
  sentences.forEach((s, i) => {
    const tokens = new Set(tokenizeText(s))
    const score = terms.filter((t) => tokens.has(t)).length
    if (score > bestScore) {
      bestScore = score
      best = i
    }
  })
  let out = sentences[best]!.trim()
  const next = sentences[best + 1]
  if (next && out.length + next.length < 320) out += ' ' + next.trim()
  return out
}
