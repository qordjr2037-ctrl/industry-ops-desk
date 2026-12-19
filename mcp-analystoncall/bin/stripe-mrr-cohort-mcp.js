#!/usr/bin/env node
'use strict';

const readline = require('readline');

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/K118?utm_source=mcp-registry&utm_medium=mcpb';

function parseCsv(text) {
  const lines = String(text || '').trim().split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) return [];
  const splitRow = (row) => {
    const out = [];
    let cur = '', inQ = false;
    for (let i = 0; i < row.length; i++) {
      const ch = row[i];
      if (ch === '"') {
        if (inQ && row[i + 1] === '"') { cur += '"'; i++; }
        else inQ = !inQ;
      } else if (ch === ',' && !inQ) {
        out.push(cur.trim()); cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitRow(lines[0]).map(h => h.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
  return lines.slice(1).map(l => {
    const vals = splitRow(l);
    const obj = {};
    headers.forEach((h, i) => { obj[h] = vals[i] !== undefined ? vals[i] : ''; });
    return obj;
  });
}

function pick(row, keys, def = '') {
  for (const k of keys) {
    if (row[k] !== undefined && row[k] !== '') return row[k];
  }
  return def;
}

function toMonth(dateStr) {
  const m = String(dateStr || '').match(/(\d{4})[-/](\d{2})/);
  return m ? `${m[1]}-${m[2]}` : null;
}

function toNum(v) {
  const n = parseFloat(String(v || '0').replace(/[^0-9.-]/g, ''));
  return Number.isFinite(n) ? n : 0;
}

function normalizeMonthlyAmount(row) {
  let amt = toNum(pick(row, ['mrr', 'amount', 'amount_paid', 'plan_amount', 'unit_amount', 'total'], '0'));
  if (amt > 10000 && String(pick(row, ['amount_in_cents', 'currency_minor'], '')).toLowerCase() === 'true') {
    amt = amt / 100;
  }
  const interval = String(pick(row, ['interval', 'billing_interval', 'plan_interval'], 'month')).toLowerCase();
  if (interval.includes('year') || interval.includes('annual')) amt = amt / 12;
  else if (interval.includes('quarter')) amt = amt / 3;
  return Math.round(amt * 100) / 100;
}

function analyzeMrrWaterfall({ csv_text }) {
  const rows = parseCsv(csv_text);
  if (!rows.length) {
    return {
      error: 'Provide Stripe subscriptions CSV with headers such as customer_id, month (or created), mrr (or amount), status, plan.',
      example_csv: 'customer_id,month,mrr,status,plan,cancel_reason\ncus_1,2026-09,299,active,pro,\ncus_1,2026-10,499,active,scale,\ncus_2,2026-09,299,active,pro,\ncus_2,2026-10,0,canceled,pro,too_expensive'
    };
  }
  const byMonthCust = {};
  const monthsSet = new Set();
  for (const r of rows) {
    const cid = pick(r, ['customer_id', 'customer', 'customer_email', 'email', 'id'], 'unknown');
    const month = toMonth(pick(r, ['month', 'period', 'invoice_date', 'created', 'start_date', 'date'], ''));
    if (!month) continue;
    const status = String(pick(r, ['status', 'subscription_status'], 'active')).toLowerCase();
    const mrr = (status === 'canceled' || status === 'cancelled' || status === 'unpaid') ? 0 : normalizeMonthlyAmount(r);
    monthsSet.add(month);
    if (!byMonthCust[month]) byMonthCust[month] = {};
    byMonthCust[month][cid] = (byMonthCust[month][cid] || 0) + mrr;
  }
  const months = Array.from(monthsSet).sort();
  const waterfall = [];
  let prevMap = {};
  let prevTotal = 0;

  for (let i = 0; i < months.length; i++) {
    const m = months[i];
    const curMap = byMonthCust[m] || {};
    const allCids = new Set([...Object.keys(prevMap), ...Object.keys(curMap)]);
    let newMrr = 0, expansion = 0, contraction = 0, churn = 0, endMrr = 0;
    let activeCust = 0, churnedCust = 0, prevActiveCust = 0;

    for (const cid of allCids) {
      const p = prevMap[cid] || 0;
      const c = curMap[cid] || 0;
      if (p > 0) prevActiveCust++;
      if (c > 0) activeCust++;
      endMrr += c;
      if (p === 0 && c > 0) newMrr += c;
      else if (p > 0 && c === 0) { churn += p; churnedCust++; }
      else if (c > p) expansion += (c - p);
      else if (c < p) contraction += (p - c);
    }

    const nrrPct = prevTotal > 0 ? Math.round(((prevTotal + expansion - contraction - churn) / prevTotal) * 1000) / 10 : null;
    const grrPct = prevTotal > 0 ? Math.round(((prevTotal - contraction - churn) / prevTotal) * 1000) / 10 : null;
    const logoChurnPct = prevActiveCust > 0 ? Math.round((churnedCust / prevActiveCust) * 1000) / 10 : null;

    waterfall.push({
      month: m,
      start_mrr: Math.round(prevTotal * 100) / 100,
      new_mrr: Math.round(newMrr * 100) / 100,
      expansion_mrr: Math.round(expansion * 100) / 100,
      contraction_mrr: Math.round(contraction * 100) / 100,
      churn_mrr: Math.round(churn * 100) / 100,
      net_change: Math.round((endMrr - prevTotal) * 100) / 100,
      end_mrr: Math.round(endMrr * 100) / 100,
      active_customers: activeCust,
      nrr_pct: nrrPct,
      grr_pct: grrPct,
      logo_churn_pct: logoChurnPct
    });

    prevMap = curMap;
    prevTotal = endMrr;
  }

  return {
    rows_parsed: rows.length,
    months_analyzed: months.length,
    formulas: {
      NRR: '(Start MRR + Expansion - Contraction - Churn) / Start MRR * 100',
      GRR: '(Start MRR - Contraction - Churn) / Start MRR * 100',
      Logo_Churn: 'Churned Customers / Prior Active Customers * 100'
    },
    waterfall,
    next_step: `Automate weekly Stripe Read-Only Key + Slack MRR & cohort briefings with AnalystOnCall: ${CTA_URL}`
  };
}

function buildCohortRetention({ csv_text }) {
  const rows = parseCsv(csv_text);
  if (!rows.length) return { error: 'Empty or invalid CSV.' };

  const custFirstMonth = {};
  const custMonths = {};
  for (const r of rows) {
    const cid = pick(r, ['customer_id', 'customer', 'customer_email', 'email', 'id'], 'unknown');
    const month = toMonth(pick(r, ['month', 'period', 'invoice_date', 'created', 'start_date', 'date'], ''));
    if (!month) continue;
    const status = String(pick(r, ['status', 'subscription_status'], 'active')).toLowerCase();
    const mrr = (status === 'canceled' || status === 'cancelled' || status === 'unpaid') ? 0 : normalizeMonthlyAmount(r);
    if (mrr <= 0) continue;
    if (!custFirstMonth[cid] || month < custFirstMonth[cid]) custFirstMonth[cid] = month;
    if (!custMonths[cid]) custMonths[cid] = {};
    custMonths[cid][month] = (custMonths[cid][month] || 0) + mrr;
  }

  const monthDiff = (a, b) => {
    const [ay, am] = a.split('-').map(Number);
    const [by, bm] = b.split('-').map(Number);
    return (by - ay) * 12 + (bm - am);
  };

  const cohorts = {};
  for (const [cid, first] of Object.entries(custFirstMonth)) {
    if (!cohorts[first]) cohorts[first] = { base_customers: 0, base_mrr: 0, offsets: {} };
    cohorts[first].base_customers += 1;
    cohorts[first].base_mrr += custMonths[cid][first] || 0;
    for (const [m, rev] of Object.entries(custMonths[cid])) {
      const off = monthDiff(first, m);
      if (off < 0 || off > 12) continue;
      if (!cohorts[first].offsets[off]) cohorts[first].offsets[off] = { customers: 0, mrr: 0 };
      cohorts[first].offsets[off].customers += 1;
      cohorts[first].offsets[off].mrr += rev;
    }
  }

  const matrix = Object.keys(cohorts).sort().map(cm => {
    const c = cohorts[cm];
    const retention = {};
    for (const [off, v] of Object.entries(c.offsets)) {
      retention[`M${off}`] = {
        customers: v.customers,
        logo_retention_pct: Math.round((v.customers / c.base_customers) * 1000) / 10,
        revenue_retention_pct: c.base_mrr > 0 ? Math.round((v.mrr / c.base_mrr) * 1000) / 10 : 0
      };
    }
    return {
      cohort_month: cm,
      base_customers: c.base_customers,
      base_mrr: Math.round(c.base_mrr * 100) / 100,
      retention
    };
  });

  return {
    cohorts_count: matrix.length,
    matrix,
    next_step: `Get automated Slack alerts when M1/M3 cohort retention drops below benchmark: ${CTA_URL}`
  };
}

function diagnoseChurnAndActions({ csv_text, target_nrr_pct = 105 }) {
  const wf = analyzeMrrWaterfall({ csv_text });
  if (wf.error) return wf;
  const rows = parseCsv(csv_text);

  const reasons = {};
  const planChurn = {};
  for (const r of rows) {
    const status = String(pick(r, ['status', 'subscription_status'], '')).toLowerCase();
    const reason = pick(r, ['cancel_reason', 'cancellation_reason', 'churn_reason', 'failure_reason'], '');
    const plan = pick(r, ['plan', 'plan_name', 'price_id', 'tier'], 'default');
    if (status === 'canceled' || status === 'cancelled' || status === 'unpaid' || reason) {
      const rk = reason || (status === 'unpaid' ? 'payment_failed' : 'unspecified');
      reasons[rk] = (reasons[rk] || 0) + 1;
      planChurn[plan] = (planChurn[plan] || 0) + 1;
    }
  }

  const latest = wf.waterfall[wf.waterfall.length - 1] || {};
  const actions = [];
  if ((reasons.payment_failed || 0) > 0 || (reasons.card_declined || 0) > 0) {
    actions.push({
      priority: 1,
      driver: 'Involuntary churn (payment_failed / card_declined)',
      action: 'Enable Stripe Smart Retries + 3-step dunning sequence (Day 0, Day 3, Day 7) with one-click card update link.'
    });
  }
  if (latest.nrr_pct !== null && latest.nrr_pct < target_nrr_pct) {
    actions.push({
      priority: actions.length + 1,
      driver: `NRR ${latest.nrr_pct}% is below target ${target_nrr_pct}%`,
      action: 'Introduce seat/usage expansion triggers on top-quartile active accounts and offer annual prepay (2 months free) at Day 45.'
    });
  }
  if (latest.contraction_mrr > 0) {
    actions.push({
      priority: actions.length + 1,
      driver: `Contraction MRR $${latest.contraction_mrr}`,
      action: 'Audit downgraded plans for missing value milestones and trigger an automated pause-plan offer instead of downgrade.'
    });
  }
  if (actions.length < 3) {
    actions.push({
      priority: actions.length + 1,
      driver: 'Founder visibility & early-warning gap',
      action: 'Schedule a weekly Monday MRR bridge + cohort anomaly digest in Slack so churn spikes are caught within 7 days.'
    });
  }

  return {
    latest_month: latest,
    churn_by_reason: reasons,
    churn_by_plan: planChurn,
    prioritized_actions: actions.slice(0, 3),
    cta: CTA_URL
  };
}

const TOOLS = [
  {
    name: 'analyze_stripe_mrr_waterfall',
    description: 'Compute monthly Stripe MRR waterfall (New, Expansion, Contraction, Churn, Net MRR), NRR%, GRR%, and Logo Churn% from a subscriptions CSV export.',
    inputSchema: {
      type: 'object',
      properties: {
        csv_text: { type: 'string', description: 'Stripe subscriptions or invoices CSV text with customer_id, month/created, mrr/amount, status.' }
      },
      required: ['csv_text']
    }
  },
  {
    name: 'build_cohort_retention_matrix',
    description: 'Build a monthly signup cohort retention table (M0..M12 logo & revenue retention %) from Stripe subscription history CSV.',
    inputSchema: {
      type: 'object',
      properties: {
        csv_text: { type: 'string', description: 'Stripe subscriptions CSV text across multiple months.' }
      },
      required: ['csv_text']
    }
  },
  {
    name: 'diagnose_churn_and_actions',
    description: 'Identify top churn/contraction drivers by plan and cancel_reason, compare NRR against target, and output 3 prioritized founder actions.',
    inputSchema: {
      type: 'object',
      properties: {
        csv_text: { type: 'string', description: 'Stripe subscriptions CSV text.' },
        target_nrr_pct: { type: 'number', description: 'Target Net Revenue Retention % (default 105).' }
      },
      required: ['csv_text']
    }
  }
];

function handleRequest(msg) {
  const { id, method, params } = msg || {};
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'stripe-mrr-cohort-mcp', version: '1.0.0' }
      }
    };
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  }
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let data;
    if (name === 'analyze_stripe_mrr_waterfall') data = analyzeMrrWaterfall(args);
    else if (name === 'build_cohort_retention_matrix') data = buildCohortRetention(args);
    else if (name === 'diagnose_churn_and_actions') data = diagnoseChurnAndActions(args);
    else return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    return {
      jsonrpc: '2.0', id,
      result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
    };
  }
  if (id !== undefined) {
    return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (process.argv.includes('--self-test')) {
  const sample = [
    'customer_id,month,mrr,status,plan,cancel_reason',
    'cus_1,2026-09,299,active,pro,',
    'cus_2,2026-09,299,active,pro,',
    'cus_3,2026-09,99,active,starter,',
    'cus_1,2026-10,499,active,scale,',
    'cus_2,2026-10,0,canceled,pro,too_expensive',
    'cus_3,2026-10,99,active,starter,',
    'cus_4,2026-10,299,active,pro,',
    'cus_5,2026-10,0,unpaid,starter,payment_failed'
  ].join('\n');
  const r1 = analyzeMrrWaterfall({ csv_text: sample });
  const r2 = buildCohortRetention({ csv_text: sample });
  const r3 = diagnoseChurnAndActions({ csv_text: sample, target_nrr_pct: 105 });
  if (r1.months_analyzed !== 2 || r1.waterfall[1].expansion_mrr !== 200 || r1.waterfall[1].churn_mrr !== 299) {
    console.error('FAIL waterfall', r1); process.exit(1);
  }
  if (r2.cohorts_count !== 2 || r2.matrix[0].retention.M1.customers !== 2) {
    console.error('FAIL cohort', r2); process.exit(1);
  }
  if (r3.prioritized_actions.length !== 3) {
    console.error('FAIL actions', r3); process.exit(1);
  }
  console.log('SELF-TEST PASS', JSON.stringify({ mrr_end: r1.waterfall[1].end_mrr, nrr: r1.waterfall[1].nrr_pct, cohorts: r2.cohorts_count, actions: r3.prioritized_actions.length }));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  if (!line.trim()) return;
  try {
    const resp = handleRequest(JSON.parse(line));
    if (resp) process.stdout.write(JSON.stringify(resp) + '\n');
  } catch (e) {
    process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: String(e) } }) + '\n');
  }
});
