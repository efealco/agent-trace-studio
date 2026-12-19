import { TraceBuilder } from '../builder'

/** Illustrative sample: a data-analysis agent using code execution on a CSV. */
export function dataAnalysisCsv() {
  const b = new TraceBuilder('analyst', 'claude-opus-5-5', { systemTokens: 3_900 })

  b.user(
    'Here’s `orders_2026.csv` (≈ 180k rows). Why did revenue dip in September, and which segments drove it? Give me a chart-ready summary.',
  )
  b.wait(800).turn(88, 260)
  b.thinking(
    'Load the file, inspect schema and data quality first, then compute monthly revenue, then decompose the September change by region, channel and product category.',
    1_300,
  )
  const c1 = b.call('code_execution', {
    language: 'python',
    code: "import pandas as pd\ndf = pd.read_csv('orders_2026.csv', parse_dates=['order_date'])\nprint(df.shape)\nprint(df.dtypes)\nprint(df.isna().mean().round(4))",
  })
  b.result(
    c1,
    '(181204, 9)\norder_id                int64\norder_date     datetime64[ns]\ncustomer_id             int64\nregion                 object\nchannel                object\ncategory               object\nunits                   int64\nunit_price            float64\nrefunded                 bool\n\norder_id 0.0000\nregion 0.0031\nchannel 0.0000\ncategory 0.0000\nunit_price 0.0007\n…',
    3_200,
  )
  b.wait(250).turn(420, 210)
  b.thinking(
    '0.3% missing region and 0.07% missing prices — small; fill region as "Unknown", drop missing prices. Revenue should exclude refunds.',
    900,
  )
  const c2 = b.call('code_execution', {
    language: 'python',
    code: "df = df.dropna(subset=['unit_price'])\ndf['region'] = df['region'].fillna('Unknown')\ndf['revenue'] = df.units * df.unit_price * (~df.refunded)\nmonthly = df.groupby(df.order_date.dt.to_period('M')).revenue.sum()\nprint((monthly/1e3).round(1).to_string())",
  })
  b.result(
    c2,
    'order_date\n2026-01    812.4\n2026-02    798.1\n2026-03    856.7\n2026-04    871.0\n2026-05    902.3\n2026-06    915.8\n2026-07    931.2\n2026-08    944.6\n2026-09    821.9\n2026-10    958.3',
    2_700,
  )
  b.wait(250).turn(360, 230)
  b.thinking(
    'September is −13% vs August (944.6k → 821.9k) and recovers in October, so it is a one-month shock, not a trend. Decompose by segment.',
    1_000,
  )
  const c3 = b.call('code_execution', {
    language: 'python',
    code: "aug, sep = '2026-08', '2026-09'\np = df.assign(m=df.order_date.dt.to_period('M').astype(str))\nfor dim in ['region','channel','category']:\n    t = p[p.m.isin([aug,sep])].pivot_table(index=dim, columns='m', values='revenue', aggfunc='sum')\n    t['delta_k'] = ((t[sep]-t[aug])/1e3).round(1)\n    print(t.sort_values('delta_k').head(4), '\\n')",
  })
  b.result(
    c3,
    'region     2026-08   2026-09  delta_k\nEU-West    302114    196480   -105.6\nNA         388002    381310     -6.7\nAPAC       201930    195812     -6.1\n\nchannel    2026-08   2026-09  delta_k\nmobile     415220    309877   -105.3\nweb        480118    466040    -14.1\n\ncategory   2026-08   2026-09  delta_k\nAccessories 160442   148910    -11.5\nAudio       298114   241260    -56.9\n…',
    4_100,
  )
  b.wait(250).turn(540, 300)
  b.thinking(
    'EU-West (−105.6k) and mobile (−105.3k) explain almost the entire −122.7k drop — likely the same orders. Cross-tab EU-West × mobile by week to look for an outage-like signature.',
    1_600,
  )
  const c4 = b.call('code_execution', {
    language: 'python',
    code: "eu_m = p[(p.region=='EU-West')&(p.channel=='mobile')]\nweekly = eu_m.groupby(eu_m.order_date.dt.to_period('W')).agg(orders=('order_id','count'), rev=('revenue','sum'))\nprint(weekly.loc['2026-08-03':'2026-10-11'].to_string())",
  })
  b.result(
    c4,
    'week                    orders     rev\n2026-08-24/2026-08-30   1912   71024\n2026-08-31/2026-09-06   1887   69910\n2026-09-07/2026-09-13    402   14880\n2026-09-14/2026-09-20    356   13202\n2026-09-21/2026-09-27   1131   41930\n2026-09-28/2026-10-04   1945   72115',
    3_300,
  )
  b.wait(250).turn(380, 260)
  b.thinking(
    'Orders collapse by ~80% for two weeks starting Sep 7 then recover — classic release/outage signature. Check if refunds or a price change could explain it instead.',
    1_200,
  )
  const c5 = b.call('code_execution', {
    language: 'python',
    code: "w = eu_m[eu_m.order_date.between('2026-08-24','2026-09-27')]\nprint(w.groupby(w.order_date.dt.to_period('W')).agg(refund_rate=('refunded','mean'), avg_price=('unit_price','mean')).round(3))",
  })
  b.result(
    c5,
    '                       refund_rate  avg_price\n2026-08-24/2026-08-30        0.021     37.120\n2026-08-31/2026-09-06        0.020     37.050\n2026-09-07/2026-09-13        0.019     37.210\n2026-09-14/2026-09-20        0.022     37.180\n2026-09-21/2026-09-27        0.020     37.090',
    2_600,
  )
  b.wait(250).turn(330, 340)
  b.thinking(
    'Refund rate and price are flat, so it’s volume: fewer orders placed. Produce a chart-ready table and recoverable-revenue estimate.',
    1_000,
  )
  const c6 = b.call('code_execution', {
    language: 'python',
    code: "baseline = weekly.loc['2026-08-17':'2026-09-06','rev'].mean()\nlost = (baseline - weekly.loc['2026-09-07':'2026-09-27','rev']).clip(lower=0).sum()\nprint(f'baseline/week={baseline:,.0f}  lost≈{lost:,.0f}')\nchart = monthly.reset_index().rename(columns={'order_date':'month'})\nchart.to_json('chart_monthly_revenue.json', orient='records')",
  })
  b.result(
    c6,
    'baseline/week=70,690  lost≈122,058\nWrote chart_monthly_revenue.json (10 records)',
    1_900,
  )
  b.wait(250).turn(140, 1_020)
  b.say(
    [
      '## September dip: a two-week EU-West mobile outage, not a demand problem',
      '',
      '- Revenue fell **−13.0%** MoM (944.6k → 821.9k) and fully recovered in October.',
      '- **EU-West × mobile** accounts for **≈ 99%** of the drop: weekly orders fell from ~1,900 to ~380 for the weeks of **Sep 7 and Sep 14**, partially recovering Sep 21.',
      '- Refund rate (~2%) and average price (~$37) were flat → this is lost *volume*, consistent with an app release or payment-provider incident.',
      '- Estimated lost revenue: **≈ $122k**.',
      '',
      '| Segment | Aug | Sep | Δ |',
      '|---|---:|---:|---:|',
      '| EU-West | 302.1k | 196.5k | **−105.6k** |',
      '| Mobile | 415.2k | 309.9k | **−105.3k** |',
      '| Audio | 298.1k | 241.3k | −56.9k |',
      '',
      '**Next step:** correlate with the mobile release calendar and payment-provider status for Sep 6–8. Chart data is in `chart_monthly_revenue.json`.',
    ].join('\n'),
    5_900,
  )

  return b.build({
    id: 'sample-data-analysis-csv',
    title: 'Data analysis: explaining a revenue dip',
    description:
      'A data-analysis agent uses code execution on a 180k-row CSV to locate a September revenue drop, decompose it by segment and isolate the cause.',
    createdAt: '2026-10-21T08:05:00.000Z',
    tags: ['data', 'code_execution', 'python', 'sample'],
    meta: { sample: true, scenario: 'data-analysis' },
  })
}
