import { TraceBuilder } from '../builder'

/** Illustrative sample: a coding agent finds and fixes a failing test. */
export function codingFixTest() {
  const b = new TraceBuilder('coder', 'claude-opus-5-5', { systemTokens: 6_420 })

  b.user(
    'CI is red on `main` — `pnpm test` fails in the billing package. Can you find the cause and fix it?',
  )
  b.wait(700).turn(64, 220)
  b.thinking(
    'Reproduce first. Run the billing package tests to see the actual failure before reading code.',
    1_100,
  )
  const t1 = b.call('bash', {
    command: 'pnpm --filter @acme/billing test --reporter=dot',
    timeout_ms: 120000,
  })
  b.result(
    t1,
    [
      '··········×·····························',
      '',
      ' FAIL  src/invoice/proration.test.ts > prorate > charges partial month on mid-cycle upgrade',
      'AssertionError: expected 1612 to be 1613 // Object.is equality',
      '',
      '- Expected  1613',
      '+ Received  1612',
      '',
      ' ❯ src/invoice/proration.test.ts:48:31',
      '',
      ' Test Files  1 failed | 23 passed (24)',
      '      Tests  1 failed | 311 passed (312)',
    ].join('\n'),
    8_400,
    { isError: true },
  )
  b.wait(300).turn(410, 160)
  b.thinking(
    'Off-by-one cent on proration: smells like rounding (floor vs. banker’s rounding) or a day-count change. Read the test and the implementation.',
    1_000,
  )
  const r1 = b.call('read_file', {
    path: 'packages/billing/src/invoice/proration.test.ts',
    start_line: 30,
    end_line: 60,
  })
  const r2 = b.call('read_file', { path: 'packages/billing/src/invoice/proration.ts' }, 90)
  b.result(
    r1,
    "it('charges partial month on mid-cycle upgrade', () => {\n  const result = prorate({\n    fromPlan: plans.starter, // $20.00\n    toPlan: plans.pro,       // $49.00\n    periodStart: d('2026-11-01'),\n    periodEnd: d('2026-12-01'),\n    changeAt: d('2026-11-14T09:00:00Z'),\n  })\n  // 16.625 days remaining of 30 → (4900-2000) × 16.625/30 = 1607.08…\n  // plus tax-inclusive rounding rule from finance (round half up per line)\n  expect(result.amountCents).toBe(1613)\n})",
    120,
  )
  b.result(
    r2,
    'export function prorate({ fromPlan, toPlan, periodStart, periodEnd, changeAt }: ProrateInput) {\n  const total = differenceInSeconds(periodEnd, periodStart)\n  const remaining = differenceInSeconds(periodEnd, changeAt)\n  const fraction = remaining / total\n  const delta = toPlan.priceCents - fromPlan.priceCents\n  const net = delta * fraction\n  const tax = net * TAX_RATE\n  return { amountCents: Math.floor(net) + Math.floor(tax), fraction }\n}',
    110,
  )
  b.wait(250).turn(690, 240)
  b.thinking(
    'Two `Math.floor` calls: each line loses up to a cent. Finance’s rule in the test says round half up per line. 1607.08 → 1607, tax 1607.08 × 0.0037 ≈ 5.95 → floor 5 = 1612, round → 6 = 1613. Check git log to see whether this regressed recently.',
    2_200,
  )
  const g1 = b.call('bash', {
    command: 'git log -n 5 --oneline -- packages/billing/src/invoice/proration.ts',
  })
  b.result(
    g1,
    'a91c2e4 perf(billing): avoid Decimal allocation in hot proration path\n3f0b7d1 feat(billing): seconds-precision proration\n8e12aa0 fix(billing): round half up per invoice line (FIN-212)',
    300,
  )
  const g2 = b.call('bash', {
    command:
      'git show a91c2e4 --stat --patch -- packages/billing/src/invoice/proration.ts | head -40',
  })
  b.result(
    g2,
    '-  const net = new Decimal(delta).mul(fraction)\n-  const tax = net.mul(TAX_RATE)\n-  return { amountCents: roundHalfUp(net) + roundHalfUp(tax), fraction }\n+  const net = delta * fraction\n+  const tax = net * TAX_RATE\n+  return { amountCents: Math.floor(net) + Math.floor(tax), fraction }',
    280,
  )
  b.wait(250).turn(520, 380)
  b.thinking(
    'Confirmed regression from the perf commit: it replaced `roundHalfUp` with `Math.floor`, breaking FIN-212. Keep the perf win (no Decimal) but restore the rounding with an epsilon-safe integer helper.',
    1_700,
  )
  b.say(
    'Found it: commit `a91c2e4` swapped `roundHalfUp` for `Math.floor` while removing `Decimal`, which reintroduced the per-line rounding bug from FIN-212. I’ll restore half-up rounding without bringing back the allocation.',
    1_400,
  )
  const gr = b.call('grep', {
    pattern: 'export function roundHalfUp',
    path: 'packages/billing/src',
  })
  b.result(
    gr,
    'packages/billing/src/money/round.ts:7:export function roundHalfUp(value: Decimal | number): number {',
    210,
  )
  b.wait(150).turn(140, 310)
  const e1 = b.call('edit_file', {
    path: 'packages/billing/src/invoice/proration.ts',
    old_string: 'return { amountCents: Math.floor(net) + Math.floor(tax), fraction }',
    new_string:
      '// FIN-212: finance rounds half up per invoice line.\n  return { amountCents: roundHalfUp(net) + roundHalfUp(tax), fraction }',
  })
  b.result(e1, 'Applied 1 edit to packages/billing/src/invoice/proration.ts', 60)
  b.wait(150).turn(70, 140)
  const e2 = b.call('edit_file', {
    path: 'packages/billing/src/invoice/proration.ts',
    old_string: "import { differenceInSeconds } from 'date-fns'",
    new_string:
      "import { differenceInSeconds } from 'date-fns'\nimport { roundHalfUp } from '../money/round'",
  })
  b.result(e2, 'Applied 1 edit to packages/billing/src/invoice/proration.ts', 50)
  b.wait(150).turn(60, 120)
  b.thinking(
    '`roundHalfUp` accepts plain numbers too, but floating error like 1606.4999999 could misround. Check its implementation handles epsilon.',
    700,
  )
  const r3 = b.call('read_file', { path: 'packages/billing/src/money/round.ts' })
  b.result(
    r3,
    "export function roundHalfUp(value: Decimal | number): number {\n  if (typeof value === 'number') return Math.floor(value + 0.5 + Number.EPSILON * Math.abs(value))\n  return value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber()\n}",
    90,
  )
  b.wait(200).turn(180, 260)
  b.say(
    'The helper is epsilon-safe for numbers. Adding a regression test for the exact half-cent boundary so this can’t silently regress again.',
    900,
  )
  const e3 = b.call('edit_file', {
    path: 'packages/billing/src/invoice/proration.test.ts',
    old_string: '  expect(result.amountCents).toBe(1613)\n})',
    new_string:
      "  expect(result.amountCents).toBe(1613)\n})\n\nit('rounds each line half up at the .5 boundary (FIN-212)', () => {\n  const r = prorate({ ...halfCentFixture })\n  expect(r.amountCents).toBe(1001)\n})",
  })
  b.result(e3, 'Applied 1 edit to packages/billing/src/invoice/proration.test.ts', 60)
  b.wait(150).turn(70, 120)
  const t2 = b.call('bash', {
    command: 'pnpm --filter @acme/billing test --reporter=dot',
    timeout_ms: 120000,
  })
  b.result(
    t2,
    '·······························································\n\n Test Files  24 passed (24)\n      Tests  313 passed (313)\n   Duration  7.92s',
    8_100,
  )
  b.wait(250).turn(160, 110)
  const t3 = b.call('bash', { command: 'pnpm --filter @acme/billing bench proration -- --run' })
  b.result(
    t3,
    'prorate (number path)   4,812,331 ops/sec ±0.41%\nprorate (Decimal, old)    612,904 ops/sec ±0.88%',
    5_600,
  )
  b.wait(250).turn(190, 140)
  const t4 = b.call('bash', {
    command: 'pnpm lint --filter @acme/billing && pnpm typecheck --filter @acme/billing',
  })
  b.result(t4, '✔ No lint errors\n✔ Types OK (2.1s)', 6_300)
  b.wait(250).turn(60, 520)
  b.say(
    [
      '### Fixed ✅',
      '',
      '**Root cause:** `a91c2e4 perf(billing): avoid Decimal allocation` replaced `roundHalfUp` with `Math.floor` in `prorate()`, so each invoice line truncated instead of rounding half-up (regressing FIN-212). Mid-cycle upgrades were under-charged by 1¢.',
      '',
      '**Change:**',
      '- `proration.ts`: restore `roundHalfUp(net) + roundHalfUp(tax)` (number path, so the 7.8× perf gain is kept).',
      '- `proration.test.ts`: new regression test at the exact half-cent boundary.',
      '',
      '**Verification:** 313/313 tests pass, lint and typecheck clean, benchmark still ~4.8M ops/s.',
    ].join('\n'),
    3_600,
  )

  return b.build({
    id: 'sample-coding-fix-test',
    title: 'Coding: fixing a failing billing test',
    description:
      'A coding agent reproduces a CI failure, bisects it to a perf commit via git, restores the correct rounding, adds a regression test and verifies.',
    createdAt: '2026-11-12T15:40:00.000Z',
    tags: ['coding', 'bash', 'tests', 'sample'],
    meta: { sample: true, scenario: 'coding' },
  })
}
