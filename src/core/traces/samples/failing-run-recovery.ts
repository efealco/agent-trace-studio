import { TraceBuilder } from '../builder'

/** Illustrative sample: a run with tool errors, retries with backoff, a rate limit and partial recovery. */
export function failingRunRecovery() {
  const b = new TraceBuilder('ops-agent', 'claude-opus-5-5', { systemTokens: 4_650 })

  b.user(
    'Sync last week’s Stripe payouts into the finance warehouse and post a reconciliation summary to #finance-ops.',
  )
  b.wait(700).turn(70, 230)
  b.thinking(
    'Steps: fetch payouts for 2026-11-30..12-06 from Stripe, upsert into `finance.payouts`, compare totals with bank statement table, post summary to Slack.',
    1_200,
  )
  const p1 = b.call('stripe_list_payouts', {
    arrival_date: { gte: '2026-11-30', lte: '2026-12-06' },
    limit: 100,
  })
  b.result(
    p1,
    { error: 'ETIMEDOUT', message: 'connect ETIMEDOUT api.stripe.example:443 after 10000ms' },
    10_000,
    { isError: true },
  )
  b.wait(300).turn(120, 140)
  b.thinking(
    'Network timeout — transient. Retry with exponential backoff (1s, 2s, 4s) and a lower page size to reduce payload.',
    800,
  )
  b.say('Stripe timed out; retrying with backoff.', 400)
  b.wait(1_000)
  const p2 = b.call('stripe_list_payouts', {
    arrival_date: { gte: '2026-11-30', lte: '2026-12-06' },
    limit: 50,
  })
  b.result(
    p2,
    { error: 'ETIMEDOUT', message: 'connect ETIMEDOUT api.stripe.example:443 after 10000ms' },
    10_000,
    { isError: true },
  )
  b.wait(2_000).turn(110, 90)
  const p3 = b.call('stripe_list_payouts', {
    arrival_date: { gte: '2026-11-30', lte: '2026-12-06' },
    limit: 50,
  })
  b.result(
    p3,
    {
      object: 'list',
      has_more: true,
      data: [
        {
          id: 'po_1Q8xA',
          amount: 1843210,
          currency: 'usd',
          arrival_date: '2026-11-30',
          status: 'paid',
        },
        {
          id: 'po_1Q8xB',
          amount: 902455,
          currency: 'usd',
          arrival_date: '2026-12-01',
          status: 'paid',
        },
        {
          id: 'po_1Q8xC',
          amount: 1277004,
          currency: 'usd',
          arrival_date: '2026-12-02',
          status: 'paid',
        },
        { note: '… 47 more' },
      ],
    },
    2_300,
  )
  b.wait(250).turn(1_640, 120)
  const p4 = b.call('stripe_list_payouts', {
    arrival_date: { gte: '2026-11-30', lte: '2026-12-06' },
    limit: 50,
    starting_after: 'po_1Q9zz',
  })
  b.result(p4, { object: 'list', has_more: false, data: [{ note: '12 payouts' }] }, 1_700)
  b.wait(250).turn(420, 200)
  b.thinking('62 payouts fetched. Upsert into the warehouse in one transaction.', 600)
  const w1 = b.call('sql_execute', {
    warehouse: 'finance',
    sql: 'INSERT INTO finance.payouts (id, amount_cents, currency, arrival_date, status) VALUES … (62 rows) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status',
  })
  b.result(
    w1,
    {
      error: 'permission denied for table payouts',
      code: '42501',
      hint: 'role "agent_ro" lacks INSERT',
    },
    900,
    { isError: true },
  )
  b.wait(300).turn(160, 260)
  b.thinking(
    'The warehouse credential is read-only. I must not escalate privileges myself. Options: write to the staging schema that `agent_ro` can write to (`finance_staging`), and flag the permission gap for a human.',
    1_700,
  )
  const w2 = b.call('sql_execute', {
    warehouse: 'finance',
    sql: 'INSERT INTO finance_staging.payouts_incoming SELECT … (62 rows)',
  })
  b.result(w2, { rowsAffected: 62, durationMs: 412 }, 600)
  b.wait(250).turn(120, 140)
  const w3 = b.call('sql_execute', {
    warehouse: 'finance',
    sql: "SELECT SUM(amount_cents) AS stripe, (SELECT SUM(credit_cents) FROM finance.bank_statements WHERE posted_on BETWEEN '2026-11-30' AND '2026-12-08' AND counterparty = 'STRIPE') AS bank FROM finance_staging.payouts_incoming",
  })
  b.result(w3, { stripe: 61022871, bank: 60611416 }, 1_100)
  b.wait(250).turn(90, 300)
  b.thinking(
    'Difference = 411,455 cents ($4,114.55). Likely one payout still in transit (arrival Dec 6, bank posting Dec 9). Find the payout matching that amount.',
    1_200,
  )
  const w4 = b.call('sql_execute', {
    warehouse: 'finance',
    sql: 'SELECT id, amount_cents, arrival_date FROM finance_staging.payouts_incoming WHERE amount_cents = 411455',
  })
  b.result(w4, [{ id: 'po_1QAc9', amount_cents: 411455, arrival_date: '2026-12-06' }], 700)
  b.wait(250).turn(110, 240)
  const sl1 = b.call('slack_post_message', {
    channel: '#finance-ops',
    text: 'Weekly payout reconciliation (draft)…',
  })
  b.result(sl1, { ok: false, error: 'ratelimited', retry_after: 30 }, 300, { isError: true })
  b.wait(200)
  b.error(
    '**rate_limit_error** (429): Number of request tokens has exceeded your per-minute rate limit. `retry-after: 18s`',
    600,
    { model: 'claude-opus-5-5' },
  )
  b.wait(18_000).turn(260, 180)
  b.thinking(
    'Both Slack (30s) and the model API (18s) rate-limited me. Slack’s retry_after has now mostly elapsed; wait the remainder then retry once.',
    900,
  )
  b.wait(12_000)
  const sl2 = b.call('slack_post_message', {
    channel: '#finance-ops',
    text: ':warning: Payout sync *partially* complete — 62 payouts staged, $4,114.55 in transit (po_1QAc9). Prod upsert blocked: `agent_ro` lacks INSERT on finance.payouts.',
  })
  b.result(sl2, { ok: true, ts: '1733740211.004900', channel: 'C04FINOPS' }, 500)
  b.wait(250).turn(140, 620)
  b.say(
    [
      '### Partially completed ⚠️',
      '',
      '| Step | Result |',
      '|---|---|',
      '| Fetch Stripe payouts | ✅ 62 payouts (after 2 timeouts, backoff 1s → 2s) |',
      '| Upsert to `finance.payouts` | ❌ `permission denied` — `agent_ro` is read-only |',
      '| Fallback: stage to `finance_staging` | ✅ 62 rows |',
      '| Reconcile vs. bank | ✅ Δ $4,114.55 = payout `po_1QAc9` in transit (arrived Dec 6) |',
      '| Post to #finance-ops | ✅ after Slack 429 + model 429, retried |',
      '',
      '**Needs a human:** grant `INSERT, UPDATE` on `finance.payouts` to the agent role (or run the staged merge: `CALL finance.merge_payouts_incoming()`). I did not attempt to escalate permissions.',
    ].join('\n'),
    4_200,
  )

  return b.build({
    id: 'sample-failing-run-recovery',
    title: 'Failing run: retries, rate limits, partial recovery',
    description:
      'An ops agent hits network timeouts (retried with exponential backoff), a permission error, a Slack rate limit and a model 429, and degrades gracefully to a partial result.',
    createdAt: '2026-12-08T07:15:00.000Z',
    tags: ['errors', 'retries', 'rate-limit', 'sample'],
    meta: { sample: true, scenario: 'failure' },
  })
}
