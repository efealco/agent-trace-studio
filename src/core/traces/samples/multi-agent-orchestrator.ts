import { TraceBuilder } from '../builder'

/** Illustrative sample: an orchestrator delegating to three parallel subagents. */
export function multiAgentOrchestrator() {
  const o = new TraceBuilder('orchestrator', 'claude-opus-5-5', { systemTokens: 5_300 })

  o.user(
    'We ship the **v3 public API** on Friday. Run a launch-readiness review: security, docs coverage, and load. Parallelize and give me a go/no-go.',
  )
  o.wait(800).turn(72, 540)
  o.thinking(
    'Three independent workstreams → spawn three subagents in parallel on a fast model, each with a narrow brief and tool set. I will merge their findings and decide go/no-go against explicit criteria: no high-severity vulns, ≥ 95% endpoint docs coverage, p99 < 300 ms at 2× expected peak.',
    2_300,
  )
  o.say(
    'Spinning up three reviewers in parallel: **security**, **docs**, and **load**. Criteria: no high-sev findings, ≥ 95% docs coverage, p99 < 300 ms at 2× peak.',
    900,
  )

  const briefs = {
    security:
      'Audit v3 for auth/authz gaps and vulnerable dependencies. Report findings with severity.',
    docs: 'Compare the OpenAPI spec against the docs site; list undocumented endpoints and stale examples.',
    load: 'Run a k6 load test at 2× forecast peak (1,200 RPS) against staging; report p50/p95/p99 and errors.',
  }
  const cSec = o.call(
    'spawn_subagent',
    { agent: 'security-reviewer', model: 'claude-haiku-5-5', brief: briefs.security },
    180,
  )
  const cDocs = o.call(
    'spawn_subagent',
    { agent: 'docs-auditor', model: 'claude-haiku-5-5', brief: briefs.docs },
    160,
  )
  const cLoad = o.call(
    'spawn_subagent',
    { agent: 'load-tester', model: 'claude-haiku-5-5', brief: briefs.load },
    160,
  )
  const forkAt = o.t

  /* ------------------------------------------------ security reviewer */
  const sec = o.fork('security-reviewer', {
    model: 'claude-haiku-5-5',
    startMs: forkAt - 300,
    systemTokens: 2_400,
  })
  const secStart = sec.subagentStart(briefs.security, { parentId: cSec.stepId })
  sec.setParent(secStart.id)
  sec.wait(400).turn(180, 140)
  sec.thinking(
    'Start with dependency audit, then grep route handlers for missing auth middleware.',
    600,
  )
  const sa = sec.call('bash', {
    command: 'npm audit --omit=dev --json | jq ".metadata.vulnerabilities"',
  })
  sec.result(sa, { info: 0, low: 2, moderate: 1, high: 0, critical: 0 }, 4_200)
  sec.wait(150).turn(120, 110)
  const sg = sec.call('grep', {
    pattern: "router\\.(get|post|put|delete)\\('/v3",
    path: 'services/api/src/routes',
    output: 'files_with_matches',
  })
  sec.result(
    sg,
    'routes/v3/accounts.ts\nroutes/v3/invoices.ts\nroutes/v3/webhooks.ts\nroutes/v3/exports.ts',
    300,
  )
  sec.wait(150).turn(160, 120)
  const sr = sec.call('read_file', {
    path: 'services/api/src/routes/v3/exports.ts',
    start_line: 1,
    end_line: 40,
  })
  sec.result(
    sr,
    "router.get('/v3/exports/:id/download', async (req, res) => {\n  const exp = await exports.find(req.params.id)\n  // TODO: scope check\n  return res.redirect(await signedUrl(exp.objectKey))\n})",
    180,
  )
  sec.wait(200).turn(260, 320)
  sec.thinking(
    '`/v3/exports/:id/download` lacks `requireScope` and tenant check → IDOR: any authenticated user can download another tenant’s export by guessing IDs. Severity: HIGH.',
    1_300,
  )
  sec.say(
    '**HIGH** — IDOR on `GET /v3/exports/:id/download`: no tenant/scope check before issuing a signed URL.\n**Low ×2, Moderate ×1** — transitive deps, no exploitable path.\nAll other v3 routes use `requireScope`.',
    1_600,
  )
  sec.subagentEnd('security-reviewer finished: 1 high, 1 moderate, 2 low')

  /* ------------------------------------------------ docs auditor */
  const docs = o.fork('docs-auditor', {
    model: 'claude-haiku-5-5',
    startMs: forkAt - 160,
    systemTokens: 2_100,
  })
  const docsStart = docs.subagentStart(briefs.docs, { parentId: cDocs.stepId })
  docs.setParent(docsStart.id)
  docs.wait(350).turn(150, 120)
  const dr = docs.call('read_file', { path: 'openapi/v3.yaml', summarize: true })
  docs.result(
    dr,
    { paths: 64, operations: 118, tags: ['accounts', 'invoices', 'webhooks', 'exports', 'usage'] },
    600,
  )
  docs.wait(150).turn(240, 110)
  const df = docs.call('web_fetch', { url: 'https://docs.example.com/api/v3/sitemap.json' })
  docs.result(df, { pages: 109, generatedAt: '2026-11-25T18:00:00Z' }, 1_400)
  docs.wait(150).turn(190, 160)
  const dc = docs.call('code_execution', {
    language: 'python',
    code: 'missing = [op for op in spec_ops if op.id not in documented]\nprint(len(missing), missing[:6])\nprint(round(100*(1-len(missing)/len(spec_ops)),1))',
  })
  docs.result(
    dc,
    "9 ['usage.listDaily', 'usage.export', 'webhooks.rotateSecret', 'webhooks.replay', 'exports.cancel', 'accounts.mergeDryRun']\n92.4",
    2_100,
  )
  docs.wait(150).turn(160, 140)
  const dx = docs.call('bash', {
    command: 'npx @redocly/cli lint openapi/v3.yaml --format=summary',
  })
  docs.result(
    dx,
    'Woohoo! Your API description is valid. 🎉\n3 warnings: operation-4xx-response (3)',
    3_300,
  )
  docs.wait(200).turn(170, 260)
  docs.say(
    'Docs coverage **92.4%** (109/118 operations). 9 undocumented, mostly `usage.*` and `webhooks.*`. Spec lints clean (3 warnings). Two code samples still show the v2 `Authorization: Token` header.',
    1_500,
  )
  docs.subagentEnd('docs-auditor finished: 92.4% coverage, 9 missing')

  /* ------------------------------------------------ load tester */
  const load = o.fork('load-tester', {
    model: 'claude-haiku-5-5',
    startMs: forkAt,
    systemTokens: 2_250,
  })
  const loadStart = load.subagentStart(briefs.load, { parentId: cLoad.stepId })
  load.setParent(loadStart.id)
  load.wait(380).turn(160, 180)
  const lw = load.call('write_file', {
    path: 'load/v3-launch.js',
    content:
      "export const options = { scenarios: { peak2x: { executor: 'constant-arrival-rate', rate: 1200, duration: '3m', preAllocatedVUs: 400 } } }",
  })
  load.result(lw, 'Wrote load/v3-launch.js (38 lines)', 80)
  load.wait(150).turn(70, 90)
  const lk = load.call('bash', {
    command: 'k6 run --summary-export=summary.json load/v3-launch.js',
    timeout_ms: 300000,
  })
  load.result(
    lk,
    '     http_req_duration..: avg=96ms  p(50)=71ms  p(95)=212ms  p(99)=268ms\n     http_req_failed....: 0.08%  ✓ 172 ✗ 215828\n     iterations.........: 216000  1199.6/s',
    14_500,
  )
  load.wait(200).turn(260, 140)
  const lq = load.call('bash', {
    command: 'jq \'.metrics["http_req_duration{endpoint:exports}"]\' summary.json',
  })
  load.result(lq, { 'p(95)': 388, 'p(99)': 611, avg: 174 }, 220)
  load.wait(200).turn(150, 240)
  load.say(
    'Overall p99 **268 ms** at 1,200 RPS (passes), error rate 0.08%. But `/exports` p99 is **611 ms** — over budget; likely the synchronous signed-URL generation.',
    1_400,
  )
  load.subagentEnd('load-tester finished: p99 268ms overall, /exports 611ms')

  /* ------------------------------------------------ merge */
  const ends = [sec.t, docs.t, load.t]
  o.t = sec.t + 120
  o.result(
    cSec,
    'HIGH: IDOR on GET /v3/exports/:id/download (no tenant/scope check). 1 moderate + 2 low transitive deps.',
    0,
  )
  o.t = docs.t + 120
  o.result(
    cDocs,
    'Coverage 92.4% (109/118). Missing: usage.*, webhooks.rotateSecret/replay, exports.cancel… Two examples use v2 auth header.',
    0,
  )
  o.t = load.t + 120
  o.result(
    cLoad,
    'p50 71ms / p95 212ms / p99 268ms @1200 RPS; errors 0.08%. /exports p99 611ms (over budget).',
    0,
  )
  o.t = Math.max(...ends) + 400
  o.turn(620, 1_540)
  o.thinking(
    'Criteria check: security FAIL (high-sev IDOR), docs FAIL (92.4% < 95%), load PASS overall but /exports is an outlier. All three issues cluster around exports. The IDOR is a hard blocker; docs gap is fixable in a day; exports latency can be addressed by moving URL signing to a cached presign.',
    2_600,
  )
  o.say(
    [
      '## Launch readiness: **NO-GO** for Friday as-is → **GO** for Monday with 3 fixes',
      '',
      '| Workstream | Result | Status |',
      '|---|---|---|',
      '| Security | 1 **high** (IDOR on exports download) | ❌ blocker |',
      '| Docs | 92.4% coverage (target 95%) | ⚠️ fixable |',
      '| Load | p99 268 ms @ 2× peak; `/exports` p99 611 ms | ⚠️ outlier |',
      '',
      '**Fix list (all in the exports area):**',
      '1. Add `requireScope("exports:read")` + tenant check to `GET /v3/exports/:id/download` and a regression test. *(~2h)*',
      '2. Document the 9 missing operations; update two v2-style auth examples. *(~1 day)*',
      '3. Cache presigned URLs for 60s to cut `/exports` p99. *(~3h)*',
      '',
      'Re-run the three reviewers after fixes; I can do that automatically on the PR.',
    ].join('\n'),
    5_200,
  )

  return o.build({
    id: 'sample-multi-agent-orchestrator',
    title: 'Multi-agent: launch readiness review',
    description:
      'An orchestrator on Opus delegates security, docs and load reviews to three parallel Haiku subagents, then merges their findings into a go/no-go decision.',
    createdAt: '2026-11-26T13:30:00.000Z',
    tags: ['multi-agent', 'subagents', 'parallel', 'sample'],
    meta: { sample: true, scenario: 'multi-agent' },
  })
}
