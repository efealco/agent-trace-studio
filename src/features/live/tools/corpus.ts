/**
 * Small bundled knowledge base for the `search_docs` tool: field notes on
 * vector databases and agent engineering patterns. Written for this project
 * (no third-party content). Numbers are rules of thumb, not benchmarks.
 */
export interface DocEntry {
  id: string
  title: string
  tags: string[]
  body: string
}

export const DOCS: readonly DocEntry[] = [
  {
    id: 'vec-memory-sizing',
    title: 'Sizing memory for a vector index',
    tags: ['vector-db', 'capacity', 'memory'],
    body: 'Raw float32 vectors cost dimensions x 4 bytes each. 1536-dim embeddings are 6,144 bytes per vector, so 10M vectors need about 57 GiB before any index overhead. HNSW adds the graph: roughly M x 2 neighbor ids per vector on layer 0 (4 bytes each) plus a small upper-layer share, about 8-10% extra at M=16. Budget 1.2-1.5x the raw size for headroom, metadata and payload indexes. float16 (halfvec) halves raw storage with negligible recall loss for most text embeddings.',
  },
  {
    id: 'vec-product-quantization',
    title: 'Product quantization (PQ) in practice',
    tags: ['vector-db', 'compression', 'memory'],
    body: 'Product quantization splits each vector into m sub-vectors and replaces each with the id of its nearest centroid from a 256-entry codebook, so every sub-vector costs 1 byte. With m = 96 a 1536-dim float32 vector shrinks from 6,144 bytes to 96 bytes, a 64x reduction. Recall drops, so production systems keep PQ codes in RAM for candidate generation and re-rank the top few hundred candidates with full-precision vectors read from SSD. Train codebooks on a representative sample of at least 100k vectors.',
  },
  {
    id: 'vec-hnsw-tuning',
    title: 'Tuning HNSW: M, efConstruction and efSearch',
    tags: ['vector-db', 'hnsw', 'latency'],
    body: 'HNSW builds a layered proximity graph. M controls neighbors per node (16 is a sane default; 32 for high-recall, high-dimensional data). efConstruction trades build time for graph quality (100-200 typical). efSearch is the query-time beam width: raise it until recall@10 plateaus, then stop, since latency grows roughly linearly. HNSW indexes are memory-resident; deletes leave tombstones, so schedule periodic rebuilds for churn-heavy collections.',
  },
  {
    id: 'vec-filtering',
    title: 'Filtered vector search without losing recall',
    tags: ['vector-db', 'filtering', 'hybrid'],
    body: 'Post-filtering (search, then drop non-matching hits) collapses recall when filters are selective. Prefer engines with filter-aware traversal: payload indexes consulted during HNSW search, or iterative index scans (pgvector 0.8+). For very selective filters (under 1% of rows) a brute-force scan over the filtered subset is often faster and exact. Always benchmark at your real selectivity, not on the unfiltered dataset.',
  },
  {
    id: 'vec-hybrid-search',
    title: 'Hybrid search: BM25 plus dense vectors',
    tags: ['vector-db', 'hybrid', 'retrieval'],
    body: 'Dense embeddings capture meaning; BM25 catches exact identifiers, error codes and rare names. Run both and fuse the ranked lists with reciprocal rank fusion (score = sum of 1 / (60 + rank)), which needs no score calibration. Add a cross-encoder re-ranker on the top 50 when precision matters. Hybrid retrieval usually beats either method alone on enterprise documents full of product names and SKUs.',
  },
  {
    id: 'vec-choosing-engine',
    title: 'Choosing a vector database',
    tags: ['vector-db', 'architecture'],
    body: 'Under ~5M vectors with existing Postgres, pgvector keeps one system to operate and gives transactional consistency with your rows. Dedicated engines (Qdrant, Weaviate, Milvus) win on filtered-search latency and quantization options at tens of millions of vectors. Managed serverless offerings remove operations but price per read and write unit, so model costs from your real query volume. Whatever you pick, keep raw embeddings in object storage so you can re-index.',
  },
  {
    id: 'agent-tool-loop',
    title: 'The agent tool-use loop',
    tags: ['agents', 'tool-use'],
    body: 'An agent is a loop: send the conversation and tool definitions to the model, run any tool calls it returns, append the results as tool_result blocks, and repeat until the model stops asking for tools. Always cap iterations, pass the full assistant content back unchanged (including thinking blocks), and return failures as is_error tool results instead of throwing, so the model can recover. Validate every tool input against its schema before executing it.',
  },
  {
    id: 'agent-react-planning',
    title: 'ReAct, plan-and-execute and reflection',
    tags: ['agents', 'planning'],
    body: 'ReAct interleaves short reasoning with actions and observations; it is the default for tool-using agents. Plan-and-execute drafts a plan first and then works through it, which helps on long tasks with many independent steps. Reflection adds a self-critique pass before the final answer and catches arithmetic and citation mistakes. Modern models with adaptive thinking already plan internally, so keep scaffolding light and measure before adding layers.',
  },
  {
    id: 'agent-prompt-caching',
    title: 'Prompt caching for agents',
    tags: ['agents', 'cost', 'caching'],
    body: 'Agent turns resend the whole conversation, so caching the stable prefix (system prompt, tool definitions, earlier turns) cuts input cost sharply: cache reads are billed at about a tenth of the base input price, cache writes at 1.25x. Keep the prefix byte-identical between turns: no timestamps in the system prompt and a deterministic tool order. Watch cache_read_input_tokens in usage to confirm hits.',
  },
  {
    id: 'agent-evals',
    title: 'Evaluating agents',
    tags: ['agents', 'evals', 'observability'],
    body: 'Grade outcomes, not transcripts: check the final state or answer against a rubric or an exact reference. Track cost, latency, number of tool calls and error rate per task alongside success, because a correct agent that takes 40 tool calls is a regression. Keep full traces of every eval run so failures can be replayed step by step, and promote real production failures into the eval set.',
  },
  {
    id: 'agent-guardrails',
    title: 'Guardrails for tool-using agents',
    tags: ['agents', 'security', 'sandboxing'],
    body: 'Treat tool inputs as untrusted model output. Run code in a sandbox with no network and a hard timeout, confine file paths to a root directory, and require human approval for irreversible actions such as payments or emails. Never place secrets in the context window. Rate-limit tools that touch external systems and log every call with its input and output for auditing.',
  },
  {
    id: 'agent-multi-agent',
    title: 'Orchestrator and subagents',
    tags: ['agents', 'multi-agent', 'architecture'],
    body: 'An orchestrator splits a broad task into independent subtasks and hands each to a subagent with its own context window, then merges the results. This parallelizes research and keeps each context small, at the cost of more total tokens. Give subagents narrow instructions and a strict output format, and use a cheaper, faster model for mechanical subtasks.',
  },
  {
    id: 'agent-context-management',
    title: 'Managing long contexts',
    tags: ['agents', 'context'],
    body: 'Long agent runs accumulate tool output. Trim or summarize bulky tool results before appending them, store large artifacts outside the context and pass references, and use server-side compaction for conversations that approach the context limit. Re-state the goal and current plan when compacting so the agent does not drift.',
  },
]
