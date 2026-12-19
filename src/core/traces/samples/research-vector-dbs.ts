import { TraceBuilder } from '../builder'

/** Illustrative sample: a research agent comparing vector databases with web tools. */
export function researchVectorDbs() {
  const b = new TraceBuilder('researcher', 'claude-opus-5-5', { systemTokens: 4_180 })

  b.user(
    'We need a vector database for ~40M embeddings (1536-dim) with metadata filtering and hybrid search. Compare **pgvector, Qdrant, Weaviate and Pinecone** on latency, filtering, ops burden and cost. Cite sources.',
  )
  b.wait(900).turn(96, 412)
  b.thinking(
    'Plan: (1) find recent independent benchmarks at the 10M–100M scale, (2) check each engine’s docs for filtered HNSW and hybrid (BM25 + dense) support, (3) gather pricing for a 40M × 1536 workload, (4) synthesize a recommendation with trade-offs. Start broad, then fetch primary sources.',
    2_400,
  )
  b.say(
    'I’ll start by looking for recent benchmarks, then verify each engine’s filtering and hybrid-search docs, and finally estimate cost for your workload.',
    700,
  )
  const s1 = b.call('web_search', {
    query:
      'vector database benchmark 2026 filtered search 50M vectors qdrant pgvector weaviate pinecone',
  })
  b.result(
    s1,
    [
      {
        title: 'ANN-Filtered Bench 2026: 12 engines at 10M–100M scale',
        url: 'https://example.org/ann-filtered-bench-2026',
        snippet: 'Filtered recall@10 and p99 latency under 5%, 20% and 60% selectivity…',
      },
      {
        title: 'pgvector 0.9: iterative index scans and halfvec at scale',
        url: 'https://example.org/pgvector-0-9-scale',
        snippet: 'Iterative scans fix the over-filtering problem for selective WHERE clauses…',
      },
      {
        title: 'Qdrant 1.16 release notes — payload index & multivector',
        url: 'https://example.org/qdrant-1-16',
        snippet: 'Filterable HNSW with on-disk payload indexes…',
      },
      {
        title: 'Pinecone serverless: pricing explained',
        url: 'https://example.org/pinecone-serverless-pricing',
        snippet: 'Read units, write units and storage…',
      },
    ],
    1_850,
  )
  b.wait(250).turn(1_240, 186)
  b.thinking(
    'The ANN-Filtered Bench looks independent and recent; fetch it first for latency numbers under selective filters.',
    1_100,
  )
  const f1 = b.call('web_fetch', { url: 'https://example.org/ann-filtered-bench-2026' })
  b.result(
    f1,
    '# ANN-Filtered Bench 2026\n\nDataset: 50M × 1536 (OpenAI-style embeddings), 8 vCPU / 64 GB nodes.\n\n| Engine | Recall@10 (20% filter) | p99 ms | QPS/node |\n|---|---|---|---|\n| Qdrant 1.16 | 0.97 | 18 | 1,450 |\n| Weaviate 1.31 | 0.95 | 27 | 1,020 |\n| pgvector 0.9 (HNSW, iterative scan) | 0.94 | 41 | 610 |\n| Pinecone serverless | 0.96 | 35* | n/a |\n\n*Pinecone measured end-to-end over the public endpoint.\n\nAt 60% selectivity all engines converge; at 1% selectivity pgvector without iterative scans drops to 0.61 recall.',
    2_600,
  )
  b.wait(300).turn(2_380, 240)
  b.thinking(
    'Qdrant leads on filtered latency; pgvector is acceptable if iterative scans are enabled. I need to confirm hybrid search support: Weaviate has native BM25F hybrid; Qdrant via sparse vectors; pgvector needs tsvector + RRF in SQL; Pinecone has sparse-dense.',
    1_900,
  )
  const s2 = b.call('web_search', {
    query: 'hybrid search sparse dense qdrant weaviate pgvector reciprocal rank fusion docs',
  })
  b.result(
    s2,
    [
      {
        title: 'Weaviate docs — Hybrid search (BM25F + vector, alpha)',
        url: 'https://example.org/weaviate-hybrid',
      },
      {
        title: 'Qdrant docs — Hybrid queries with sparse vectors & RRF',
        url: 'https://example.org/qdrant-hybrid',
      },
      {
        title: 'Hybrid search in Postgres with pgvector and tsvector',
        url: 'https://example.org/pg-hybrid',
      },
    ],
    1_400,
  )
  b.wait(200).turn(610, 150)
  const f2 = b.call('web_fetch', { url: 'https://example.org/qdrant-hybrid' })
  const f3 = b.call('web_fetch', { url: 'https://example.org/pg-hybrid' }, 120)
  b.result(
    f2,
    'Qdrant supports named sparse + dense vectors in one collection. The Query API fuses result lists server-side with RRF or DBSF. Payload indexes (keyword, integer, datetime) are used during HNSW traversal, so filters do not reduce recall.',
    1_700,
  )
  b.result(
    f3,
    'Combine a GIN index on tsvector with an HNSW index on the embedding column, then fuse with reciprocal rank fusion in a CTE. Works well up to tens of millions of rows; requires tuning `hnsw.ef_search` and `hnsw.iterative_scan = relaxed_order`.',
    900,
  )
  b.wait(250).turn(1_820, 210)
  b.thinking(
    'Now cost. For 40M × 1536 float32 ≈ 246 GB raw; with scalar/binary quantization much less. Need Pinecone serverless storage + read unit pricing and a managed Qdrant cluster estimate.',
    1_500,
  )
  const f4 = b.call('web_fetch', { url: 'https://example.org/pinecone-serverless-pricing' })
  b.result(
    f4,
    'Storage: $0.33/GB-month. Reads: $16 per 1M read units (a 1536-dim query on a 40M namespace ≈ 10–20 RU with metadata filter). Writes: $4 per 1M write units.',
    1_300,
  )
  b.wait(200).turn(540, 170)
  const s3 = b.call('web_search', {
    query: 'qdrant cloud pricing 40M vectors scalar quantization memory estimate',
  })
  b.result(
    s3,
    [
      {
        title: 'Qdrant capacity planning: memory = vectors × dims × 4B × 1.5 (or ÷4 with int8)',
        url: 'https://example.org/qdrant-capacity',
      },
      { title: 'Qdrant Cloud pricing calculator', url: 'https://example.org/qdrant-cloud-pricing' },
    ],
    1_200,
  )
  b.wait(200).turn(480, 520)
  const calc = b.call('calculator', {
    expression: '40e6 * 1536 * 1 * 1.5 / 1e9',
    note: 'int8 scalar quantization, 1.5x HNSW overhead → GB RAM',
  })
  b.result(calc, { result: 92.16, unit: 'GB' }, 40)
  b.wait(150).turn(60, 180)
  b.thinking(
    '~92 GB RAM with int8 quantization → 2 × 64 GB nodes with replication factor 2 is realistic for Qdrant. For pgvector, halfvec + HNSW on a db.r7g.4xlarge-class instance. Pinecone at 50 QPS sustained ≈ 2.6M queries/day × 15 RU ≈ $630/day — expensive at this QPS. Enough to write the comparison.',
    2_100,
  )
  b.wait(200).turn(40, 1_380)
  b.say(
    [
      '## Recommendation: **Qdrant** (self-hosted or Qdrant Cloud), with pgvector as the low-ops fallback',
      '',
      '| | pgvector 0.9 | Qdrant 1.16 | Weaviate 1.31 | Pinecone serverless |',
      '|---|---|---|---|---|',
      '| p99 @ 20% filter (50M) | 41 ms | **18 ms** | 27 ms | ~35 ms |',
      '| Filtered recall@10 | 0.94 | **0.97** | 0.95 | 0.96 |',
      '| Hybrid search | SQL + RRF (manual) | Native sparse + RRF | **Native BM25F** | Sparse-dense |',
      '| Ops burden | Low if you already run Postgres | Medium | Medium | **None** |',
      '| Est. monthly cost (40M, ~50 QPS) | ~$1.1k | ~$1.4k | ~$1.6k | ~$19k (read-heavy) |',
      '',
      '**Why Qdrant:** best filtered latency and recall in the 2026 benchmark, payload indexes are applied during graph traversal (no recall cliff on selective filters), and native sparse vectors give you hybrid search without a second system.',
      '',
      '**When to pick pgvector instead:** if the 40M rows already live in Postgres and p99 < 50 ms is acceptable — enable `iterative_scan` or recall collapses on selective filters.',
      '',
      '**Avoid Pinecone at this QPS** unless you value zero-ops over a ~10x cost premium.',
      '',
      'Sources: ANN-Filtered Bench 2026; Qdrant hybrid query docs; pgvector hybrid guide; Pinecone pricing page.',
    ].join('\n'),
    6_800,
  )
  b.wait(4_000)
  b.user('Great. What would the migration path from pgvector look like if we start there?')
  b.wait(800).turn(1_430, 620)
  b.thinking(
    'Keep it practical: dual-write, backfill with batch upserts, shadow-read comparison, then cut over. Use the same IDs so metadata joins keep working.',
    1_200,
  )
  b.say(
    '1. **Keep IDs stable** — use the Postgres primary key as the Qdrant point ID.\n2. **Backfill** with batched upserts (≈ 1k points/request, parallel 8) from a read replica.\n3. **Dual-write** new embeddings to both stores behind a feature flag.\n4. **Shadow reads**: query both, log overlap@10 and latency; target ≥ 0.9 overlap.\n5. **Cut over** per tenant, keep pgvector warm for a week as rollback.\n\nExpect ~2–3 engineering weeks including load testing.',
    3_900,
  )

  return b.build({
    id: 'sample-research-vector-dbs',
    title: 'Research: comparing vector databases',
    description:
      'A research agent uses web_search and web_fetch to compare pgvector, Qdrant, Weaviate and Pinecone, then answers a follow-up about migration.',
    createdAt: '2026-11-04T10:12:00.000Z',
    tags: ['research', 'web_search', 'web_fetch', 'sample'],
    meta: { sample: true, scenario: 'research' },
  })
}
