/**
 * The scripted "simulated live run": a realistic, recorded-style session
 * (thinking summaries, parallel tool calls, a sandboxed run_js call) that the
 * demo client streams through the real loop and recorder. Tool calls are
 * executed for real by the in-browser tools, so their results are genuine;
 * the scripted model text matches them (verified by demoScript.test.ts).
 */
export interface ScriptedTool {
  id: string
  name: string
  input: Record<string, unknown>
}

export interface ScriptedTurn {
  /** Time to first token, ms at 1x. */
  ttftMs: number
  thinking: string
  text?: string
  tools?: ScriptedTool[]
  usage: { input: number; output: number; cacheRead: number; cacheWrite: number }
}

export const DEMO_PROMPT =
  'We store 40M embeddings (1536-dim, float32) in an HNSW index. How much RAM does it need, and how much would product quantization save? Check our notes and show the math.'

export const DEMO_RUN_JS_CODE = `const n = 40e6, GiB = 1024 ** 3
const raw = n * 1536 * 4                // float32 vectors
const graph = n * 16 * 2 * 4 * 1.1      // HNSW layer-0 links (M=16) + ~10% upper layers
const pq = n * 96                       // PQ codes, m = 96 sub-vectors x 1 byte
const rows = [
  ['float32 + HNSW', raw + graph],
  ['float16 + HNSW', raw / 2 + graph],
  ['PQ m=96 + HNSW', pq + graph],
]
for (const [name, bytes] of rows) console.log(name.padEnd(16), (bytes / GiB).toFixed(1), 'GiB')
return Object.fromEntries(rows.map(([name, bytes]) => [name, +(bytes / GiB).toFixed(1)]))`

export const DEMO_SCRIPT: readonly ScriptedTurn[] = [
  {
    ttftMs: 950,
    thinking:
      'The user wants a memory estimate for a 40M × 1536 float32 HNSW index and the savings from product quantization. Our internal notes should have sizing rules of thumb, so search them before doing any math. I need: bytes per vector, HNSW graph overhead, and the PQ code size.',
    text: 'I’ll start with our notes on index sizing and quantization, then do the math exactly.',
    tools: [
      {
        id: 'toolu_demo_01',
        name: 'search_docs',
        input: { query: 'memory sizing product quantization HNSW', top_k: 3 },
      },
    ],
    usage: { input: 14, output: 186, cacheRead: 0, cacheWrite: 2_946 },
  },
  {
    ttftMs: 820,
    thinking:
      'vec-memory-sizing: raw float32 costs dims × 4 bytes, HNSW adds ~M × 2 neighbor ids per vector plus ~10%. vec-product-quantization: m = 96 sub-vectors at 1 byte each gives 96 bytes per vector. Compute raw and PQ sizes for 40M vectors in GiB, in parallel.',
    tools: [
      {
        id: 'toolu_demo_02',
        name: 'calculator',
        input: { expression: '40e6 * 1536 * 4 / 1024^3' },
      },
      { id: 'toolu_demo_03', name: 'calculator', input: { expression: '40e6 * 96 / 1024^3' } },
    ],
    usage: { input: 9, output: 164, cacheRead: 2_946, cacheWrite: 612 },
  },
  {
    ttftMs: 780,
    thinking:
      'Raw vectors ≈ 228.9 GiB; PQ codes ≈ 3.6 GiB (64× smaller). The graph is the same in every variant, so a short script gives a fair side-by-side including float16.',
    text: 'Raw vectors alone are ~229 GiB. Let me add the HNSW graph and compare the options side by side:',
    tools: [{ id: 'toolu_demo_04', name: 'run_js', input: { code: DEMO_RUN_JS_CODE } }],
    usage: { input: 11, output: 342, cacheRead: 3_558, cacheWrite: 498 },
  },
  {
    ttftMs: 900,
    thinking:
      'float32 ≈ 234.1 GiB, float16 ≈ 119.7 GiB, PQ ≈ 8.8 GiB with the graph. Recommend PQ in RAM with full-precision re-ranking from SSD, as the notes suggest, and mention the 1.2–1.5× headroom.',
    text: `## Memory for 40M × 1536 embeddings

| Layout | Vectors | HNSW graph (M=16) | **Total RAM** |
|---|---|---|---|
| float32 | 228.9 GiB | 5.2 GiB | **234.1 GiB** |
| float16 (halfvec) | 114.4 GiB | 5.2 GiB | **119.7 GiB** |
| PQ, m = 96 | 3.6 GiB | 5.2 GiB | **8.8 GiB** |

**The math**
- float32: 40M × 1536 dims × 4 B = **228.9 GiB** (calculator)
- PQ codes: 40M × 96 B = **3.6 GiB**, a **64× reduction** for the vectors (calculator)
- Graph: 40M × 16 × 2 links × 4 B, +10% for upper layers ≈ 5.2 GiB (run_js)

**Recommendation.** Keep PQ codes and the graph in RAM (~9 GiB, ~13 GiB with the 1.2–1.5× headroom from \`vec-memory-sizing\`) and re-rank the top few hundred candidates with full-precision vectors read from SSD, as \`vec-product-quantization\` recommends. That cuts RAM by **~96%** versus float32 while keeping recall close to exact. If you cannot re-rank, float16 halves memory with negligible recall loss.`,
    usage: { input: 12, output: 468, cacheRead: 4_056, cacheWrite: 721 },
  },
]
