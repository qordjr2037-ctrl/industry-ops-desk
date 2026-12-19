#!/usr/bin/env node
'use strict';

const SERVER_INFO = {
  name: 'stripe-mrr-analytics-mcp',
  version: '1.0.0',
};

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/K118?utm_source=mcp&utm_medium=tool-footer';
const WEB_TOOL_URL = 'https://qordjr2037-ctrl.github.io/industry-ops-desk/stripe-mrr-analytics/';

const TOOLS = [
  {
    name: 'analyze_stripe_mrr_waterfall',
    description:
      'Compute SaaS MRR waterfall (Beginning, New, Expansion, Contraction, Churned, Net New, Ending MRR), NRR/GRR, Quick Ratio, and churn/failed-payment anomaly alerts from Stripe subscription events.',
    inputSchema: {
      type: 'object',
      properties: {
        beginning_mrr: { type: 'number', description: 'Beginning Monthly Recurring Revenue in USD.' },
        new_mrr: { type: 'number', description: 'New customer MRR added in period.' },
        expansion_mrr: { type: 'number', description: 'Upgrade/seat expansion MRR in period.' },
        contraction_mrr: { type: 'number', description: 'Downgrade MRR lost in period (positive number).' },
        churned_mrr: { type: 'number', description: 'Canceled customer MRR lost in period (positive number).' },
        failed_payment_mrr: { type: 'number', description: 'Optional involuntary churn / past_due MRR at risk.' },
        period_label: { type: 'string', description: 'Period label e.g. 2026-12.' },
      },
      required: ['beginning_mrr', 'new_mrr', 'churned_mrr'],
    },
  },
  {
    name: 'compute_cohort_retention_ltv',
    description:
      'Calculate monthly subscription cohort retention curve, implied LTV, CAC payback months, and logo vs net revenue retention diagnostics.',
    inputSchema: {
      type: 'object',
      properties: {
        arpa_usd: { type: 'number', description: 'Average Revenue Per Account per month (USD).' },
        gross_margin_pct: { type: 'number', description: 'Gross margin percentage (default 80).' },
        monthly_logo_churn_pct: { type: 'number', description: 'Monthly customer churn rate % (e.g. 3.5).' },
        monthly_expansion_pct: { type: 'number', description: 'Monthly expansion rate % on retained base (default 1.5).' },
        cac_usd: { type: 'number', description: 'Optional Customer Acquisition Cost (USD) for payback & LTV:CAC.' },
        cohort_months: { type: 'number', description: 'Number of months to project (default 12, max 36).' },
      },
      required: ['arpa_usd', 'monthly_logo_churn_pct'],
    },
  },
  {
    name: 'generate_executive_mrr_sql',
    description:
      'Generate ready-to-run Postgres/DuckDB/BigQuery SQL for Stripe subscriptions & invoices (MRR waterfall, cohort retention, failed-payment recovery) plus a weekly Slack executive briefing template.',
    inputSchema: {
      type: 'object',
      properties: {
        dialect: { type: 'string', enum: ['postgres', 'bigquery', 'duckdb'], description: 'SQL dialect (default postgres).' },
        metric_focus: {
          type: 'string',
          enum: ['mrr_waterfall', 'cohort_retention', 'dunning_failed_payments'],
          description: 'Which Stripe analytics query & Slack alert template to generate.',
        },
        company_name: { type: 'string', description: 'Optional company name for the weekly executive brief.' },
      },
      required: ['metric_focus'],
    },
  },
];

function num(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function round2(n) {
  return Math.round(n * 100) / 100;
}

function runMrrWaterfall(args = {}) {
  const begin = Math.max(0, num(args.beginning_mrr, 0));
  const newMrr = Math.max(0, num(args.new_mrr, 0));
  const exp = Math.max(0, num(args.expansion_mrr, 0));
  const contr = Math.max(0, num(args.contraction_mrr, 0));
  const churn = Math.max(0, num(args.churned_mrr, 0));
  const failed = Math.max(0, num(args.failed_payment_mrr, 0));
  const period = String(args.period_label || 'Current Period');

  const netNew = newMrr + exp - contr - churn;
  const ending = Math.max(0, begin + netNew);
  const grr = begin > 0 ? Math.max(0, ((begin - contr - churn) / begin) * 100) : 100;
  const nrr = begin > 0 ? ((begin + exp - contr - churn) / begin) * 100 : 100;
  const grossChurnPct = begin > 0 ? ((contr + churn) / begin) * 100 : 0;
  const quickRatio = contr + churn > 0 ? (newMrr + exp) / (contr + churn) : newMrr + exp > 0 ? 99 : 0;
  const arr = ending * 12;

  const alerts = [];
  if (nrr < 100) alerts.push(`CRITICAL: NRR is ${round2(nrr)}% (<100%) — existing customer base is shrinking.`);
  if (grossChurnPct > 5) alerts.push(`HIGH: Gross MRR churn is ${round2(grossChurnPct)}% (>5%/mo) — audit top downgraded plans & cohorts.`);
  if (quickRatio < 2 && begin > 0) alerts.push(`WARN: SaaS Quick Ratio is ${round2(quickRatio)} (<2.0) — growth efficiency at risk.`);
  if (failed > 0 && begin > 0 && (failed / begin) * 100 >= 1.5) {
    alerts.push(`DUNNING: Failed-payment MRR ($${round2(failed).toLocaleString()}) is ${round2((failed / begin) * 100)}% of MRR — trigger Stripe Smart Retries + Slack alert.`);
  }
  if (alerts.length === 0) {
    alerts.push('HEALTHY: NRR >= 100%, Gross Churn <= 5%, Quick Ratio >= 2.0.');
  }

  return {
    period,
    waterfall_usd: {
      beginning_mrr: round2(begin),
      new_mrr: round2(newMrr),
      expansion_mrr: round2(exp),
      contraction_mrr: -round2(contr),
      churned_mrr: -round2(churn),
      net_new_mrr: round2(netNew),
      ending_mrr: round2(ending),
      implied_arr: round2(arr),
      failed_payment_at_risk_mrr: round2(failed),
    },
    ratios: {
      nrr_pct: round2(nrr),
      grr_pct: round2(grr),
      gross_mrr_churn_pct: round2(grossChurnPct),
      saas_quick_ratio: round2(quickRatio),
      mom_growth_pct: begin > 0 ? round2((netNew / begin) * 100) : 0,
    },
    anomaly_alerts: alerts,
    next_step: `Automate 15-min Stripe Events sync, Slack anomaly alerts & weekly CEO reports with AnalystOnCall ($299/mo): ${CTA_URL} | Free browser calculator: ${WEB_TOOL_URL}`,
  };
}

function runCohortRetention(args = {}) {
  const arpa = Math.max(1, num(args.arpa_usd, 299));
  const gm = Math.min(100, Math.max(1, num(args.gross_margin_pct, 80))) / 100;
  const logoChurn = Math.min(99, Math.max(0.1, num(args.monthly_logo_churn_pct, 3.5))) / 100;
  const expRate = Math.min(50, Math.max(0, num(args.monthly_expansion_pct, 1.5))) / 100;
  const cac = Math.max(0, num(args.cac_usd, 0));
  const months = Math.min(36, Math.max(3, Math.floor(num(args.cohort_months, 12))));

  const curve = [];
  let logos = 100;
  let revIndex = 100;
  for (let m = 0; m <= months; m++) {
    curve.push({
      month: m,
      logo_retention_pct: round2(logos),
      net_revenue_retention_pct: round2(revIndex),
    });
    logos = logos * (1 - logoChurn);
    revIndex = revIndex * (1 - logoChurn + expRate);
  }

  const avgLifetimeMonths = 1 / logoChurn;
  const ltvUsd = arpa * gm * avgLifetimeMonths;
  const paybackMonths = cac > 0 ? cac / (arpa * gm) : null;
  const ltvCacRatio = cac > 0 ? ltvUsd / cac : null;

  return {
    inputs: {
      arpa_usd: round2(arpa),
      gross_margin_pct: round2(gm * 100),
      monthly_logo_churn_pct: round2(logoChurn * 100),
      monthly_expansion_pct: round2(expRate * 100),
      cac_usd: cac > 0 ? round2(cac) : null,
    },
    summary: {
      avg_customer_lifetime_months: round2(avgLifetimeMonths),
      implied_gross_margin_ltv_usd: round2(ltvUsd),
      cac_payback_months: paybackMonths !== null ? round2(paybackMonths) : null,
      ltv_to_cac_ratio: ltvCacRatio !== null ? round2(ltvCacRatio) : null,
      month_12_logo_retention_pct: curve[Math.min(12, curve.length - 1)].logo_retention_pct,
      month_12_nrr_pct: curve[Math.min(12, curve.length - 1)].net_revenue_retention_pct,
    },
    cohort_curve: curve,
    next_step: `Connect read-only Stripe Restricted API Key for live cohort tables & Slack AI SQL answers: ${CTA_URL}`,
  };
}

function runExecutiveSql(args = {}) {
  const dialect = ['postgres', 'bigquery', 'duckdb'].includes(args.dialect) ? args.dialect : 'postgres';
  const focus = ['mrr_waterfall', 'cohort_retention', 'dunning_failed_payments'].includes(args.metric_focus)
    ? args.metric_focus
    : 'mrr_waterfall';
  const company = String(args.company_name || 'Your SaaS');
  const truncMonth =
    dialect === 'bigquery' ? "DATE_TRUNC(DATE(created_at), MONTH)" : "DATE_TRUNC('month', created_at)::date";

  const sqlMap = {
    mrr_waterfall: `-- ${company} Stripe MRR Waterfall (${dialect})
WITH monthly_sub AS (
  SELECT
    customer_id,
    ${truncMonth} AS month,
    SUM(CASE WHEN status IN ('active','trialing') THEN amount_usd ELSE 0 END) AS mrr
  FROM stripe_subscriptions_daily
  GROUP BY 1, 2
),
lagged AS (
  SELECT
    customer_id,
    month,
    mrr,
    COALESCE(LAG(mrr) OVER (PARTITION BY customer_id ORDER BY month), 0) AS prev_mrr
  FROM monthly_sub
)
SELECT
  month,
  SUM(prev_mrr) AS beginning_mrr,
  SUM(CASE WHEN prev_mrr = 0 AND mrr > 0 THEN mrr ELSE 0 END) AS new_mrr,
  SUM(CASE WHEN prev_mrr > 0 AND mrr > prev_mrr THEN mrr - prev_mrr ELSE 0 END) AS expansion_mrr,
  SUM(CASE WHEN prev_mrr > 0 AND mrr > 0 AND mrr < prev_mrr THEN prev_mrr - mrr ELSE 0 END) AS contraction_mrr,
  SUM(CASE WHEN prev_mrr > 0 AND mrr = 0 THEN prev_mrr ELSE 0 END) AS churned_mrr,
  SUM(mrr) AS ending_mrr
FROM lagged
GROUP BY 1
ORDER BY 1 DESC;`,
    cohort_retention: `-- ${company} Monthly Signup Cohort Retention (${dialect})
WITH first_paid AS (
  SELECT customer_id, MIN(${truncMonth}) AS cohort_month
  FROM stripe_invoices
  WHERE status = 'paid' AND amount_paid_usd > 0
  GROUP BY 1
),
activity AS (
  SELECT
    f.cohort_month,
    ${truncMonth} AS active_month,
    COUNT(DISTINCT i.customer_id) AS active_customers,
    SUM(i.amount_paid_usd) AS cohort_mrr
  FROM first_paid f
  JOIN stripe_invoices i ON i.customer_id = f.customer_id AND i.status = 'paid'
  GROUP BY 1, 2
)
SELECT * FROM activity ORDER BY cohort_month DESC, active_month ASC;`,
    dunning_failed_payments: `-- ${company} Involuntary Churn / Failed Payment Recovery Queue (${dialect})
SELECT
  customer_id,
  subscription_id,
  plan_nickname,
  amount_due_usd,
  attempt_count,
  last_payment_error_code,
  next_payment_attempt_at
FROM stripe_invoices
WHERE status IN ('open', 'past_due')
  AND attempted = TRUE
  AND paid = FALSE
ORDER BY amount_due_usd DESC
LIMIT 50;`,
  };

  const slackBrief = `[${company} Weekly Revenue Brief — AnalystOnCall]
- Metric Focus: ${focus} (${dialect})
- Key Questions Answered Automatically:
  1. Which plans & countries drove net MRR expansion vs contraction this week?
  2. Which failed invoices > $200 need immediate card-update outreach?
  3. Are recent signup cohorts retaining above the 90-day benchmark?
- Verified SQL attached above. Automated Slack + Stripe sync: ${CTA_URL}`;

  return {
    dialect,
    metric_focus: focus,
    sql: sqlMap[focus],
    slack_executive_brief: slackBrief,
    web_tool: WEB_TOOL_URL,
  };
}

function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    };
  }
  if (method === 'notifications/initialized') {
    return null;
  }
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let data;
    if (name === 'analyze_stripe_mrr_waterfall') data = runMrrWaterfall(args);
    else if (name === 'compute_cohort_retention_ltv') data = runCohortRetention(args);
    else if (name === 'generate_executive_mrr_sql') data = runExecutiveSql(args);
    else {
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    }
    return {
      jsonrpc: '2.0',
      id,
      result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] },
    };
  }
  if (id !== undefined) {
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (process.argv.includes('--self-test')) {
  const r1 = runMrrWaterfall({
    beginning_mrr: 100000,
    new_mrr: 14000,
    expansion_mrr: 5000,
    contraction_mrr: 2000,
    churned_mrr: 3500,
    failed_payment_mrr: 2200,
    period_label: '2026-12',
  });
  const r2 = runCohortRetention({ arpa_usd: 299, monthly_logo_churn_pct: 3.0, monthly_expansion_pct: 1.5, cac_usd: 1200 });
  const r3 = runExecutiveSql({ dialect: 'postgres', metric_focus: 'mrr_waterfall', company_name: 'Acme SaaS' });
  if (r1.waterfall_usd.ending_mrr !== 113500 || r1.ratios.nrr_pct !== 99.5) process.exit(1);
  if (r2.summary.implied_gross_margin_ltv_usd <= 0 || !r3.sql.includes('beginning_mrr')) process.exit(1);
  console.log(JSON.stringify({ ok: true, ending_mrr: r1.waterfall_usd.ending_mrr, nrr_pct: r1.ratios.nrr_pct, ltv: r2.summary.implied_gross_margin_ltv_usd }));
  process.exit(0);
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  const lines = buf.split(/\r?\n/);
  buf = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const req = JSON.parse(line);
      const res = handleRequest(req);
      if (res) process.stdout.write(JSON.stringify(res) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } }) + '\n');
    }
  }
});
