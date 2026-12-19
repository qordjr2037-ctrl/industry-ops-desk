#!/usr/bin/env node
'use strict';

const readline = require('readline');

const SERVER_INFO = {
  name: 'fitness-studio-retention-mcp',
  version: '1.0.0',
};

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/N116?utm_source=mcp-registry&utm_medium=mcpb';

const TOOLS = [
  {
    name: 'score_member_churn_risk',
    description:
      'Score member churn risk and monthly revenue at risk from a Mindbody, Square, or Vagaro member CSV export.',
    inputSchema: {
      type: 'object',
      properties: {
        csv_text: {
          type: 'string',
          description:
            'CSV text with header row: name,email,last_visit_days,visits_30d,plan_usd (optional: visits_prev_30d,cancellations_30d)',
        },
        studio_type: {
          type: 'string',
          description: 'pilates | yoga | salon | gym (default: pilates)',
        },
      },
      required: ['csv_text'],
    },
  },
  {
    name: 'draft_winback_campaign',
    description:
      'Generate a 3-step personalized win-back email & push sequence with Square/Mindbody promo codes for lapsed studio members.',
    inputSchema: {
      type: 'object',
      properties: {
        studio_name: { type: 'string', description: 'Business name (e.g., CoreFlow Pilates)' },
        studio_type: { type: 'string', description: 'pilates | yoga | salon | gym' },
        member_name: { type: 'string', description: 'Member first name' },
        days_since_visit: { type: 'number', description: 'Days since last completed visit' },
        offer_perk: {
          type: 'string',
          description: 'Incentive (e.g., Free buddy pass, $20 off next booking, 1 bonus reformer class)',
        },
      },
      required: ['studio_name', 'member_name', 'days_since_visit'],
    },
  },
  {
    name: 'audit_trial_followup_leakage',
    description:
      'Audit intro-offer/trial conversion leakage and output leaked MRR plus a 14-day automated follow-up schedule.',
    inputSchema: {
      type: 'object',
      properties: {
        monthly_trials: { type: 'number', description: 'New intro-offer or trial buyers per month' },
        second_visit_rate_pct: { type: 'number', description: 'Percent of trials completing a 2nd visit (0-100)' },
        trial_to_member_pct: { type: 'number', description: 'Percent converting to recurring membership (0-100)' },
        avg_membership_usd: { type: 'number', description: 'Average monthly membership price in USD' },
      },
      required: ['monthly_trials', 'trial_to_member_pct', 'avg_membership_usd'],
    },
  },
];

function parseCsv(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map((c) => c.trim());
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = cols[idx] !== undefined ? cols[idx] : '';
    });
    rows.push(obj);
  }
  return rows;
}

function scoreMemberChurnRisk(args) {
  const rows = parseCsv(args.csv_text);
  const studioType = (args.studio_type || 'pilates').toLowerCase();
  const lapsedThreshold = studioType === 'salon' ? 42 : 18;
  const highRisk = [];
  const mediumRisk = [];
  let totalMrr = 0;
  let mrrAtRisk = 0;

  for (const r of rows) {
    const name = r.name || r.member_name || 'Unknown';
    const email = r.email || '';
    const lastVisit = Number(r.last_visit_days || r.days_since_visit || 0);
    const v30 = Number(r.visits_30d || 0);
    const vPrev = Number(r.visits_prev_30d || v30);
    const cancels = Number(r.cancellations_30d || 0);
    const plan = Number(r.plan_usd || r.mrr || 0);
    totalMrr += plan;

    let score = 0;
    const reasons = [];
    if (lastVisit >= lapsedThreshold * 1.5) {
      score += 50;
      reasons.push(`No visit in ${lastVisit}d`);
    } else if (lastVisit >= lapsedThreshold) {
      score += 30;
      reasons.push(`Cooling off (${lastVisit}d since visit)`);
    }
    if (v30 <= 1) {
      score += 25;
      reasons.push(`Low frequency (${v30} visits/30d)`);
    }
    if (vPrev > 0 && v30 < vPrev * 0.5) {
      score += 20;
      reasons.push(`Attendance drop (${vPrev}->${v30})`);
    }
    if (cancels >= 2) {
      score += 15;
      reasons.push(`${cancels} recent cancellations`);
    }

    const tier = score >= 60 ? 'HIGH' : score >= 35 ? 'MEDIUM' : 'LOW';
    const rec = {
      name,
      email,
      plan_usd: plan,
      last_visit_days: lastVisit,
      visits_30d: v30,
      risk_score: Math.min(100, score),
      tier,
      reasons,
      recommended_action:
        tier === 'HIGH'
          ? 'Send Day-1 personal check-in + VIP return perk immediately'
          : tier === 'MEDIUM'
          ? 'Trigger gentle instructor note + class recommendation'
          : 'Keep on regular weekly digest',
    };
    if (tier === 'HIGH') {
      highRisk.push(rec);
      mrrAtRisk += plan;
    } else if (tier === 'MEDIUM') {
      mediumRisk.push(rec);
      mrrAtRisk += Math.round(plan * 0.45);
    }
  }

  highRisk.sort((a, b) => b.risk_score - a.risk_score || b.plan_usd - a.plan_usd);
  mediumRisk.sort((a, b) => b.risk_score - a.risk_score);

  return {
    studio_type: studioType,
    total_members_audited: rows.length,
    total_mrr_usd: Math.round(totalMrr),
    high_risk_count: highRisk.length,
    medium_risk_count: mediumRisk.length,
    estimated_mrr_at_risk_usd: Math.round(mrrAtRisk),
    annualized_revenue_at_risk_usd: Math.round(mrrAtRisk * 12),
    high_risk_members: highRisk,
    medium_risk_members: mediumRisk.slice(0, 10),
    automation_upgrade: `Connect Square OAuth to auto-trigger predictive win-back & coupon attribution: ${CTA_URL}`,
  };
}

function draftWinbackCampaign(args) {
  const studio = args.studio_name || 'Your Studio';
  const type = (args.studio_type || 'pilates').toLowerCase();
  const member = args.member_name || 'there';
  const days = Number(args.days_since_visit || 21);
  const perk = args.offer_perk || (type === 'salon' ? '$20 off your next appointment' : '1 complimentary guest pass');
  const code = `BACK${String(member).replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4) || 'VIP'}20`;

  return {
    studio_name: studio,
    member_name: member,
    days_since_visit: days,
    suggested_coupon_code: code,
    sequence: [
      {
        step: 1,
        timing: 'Today (Personal check-in email)',
        channel: 'Email',
        subject: `We missed you at ${studio}, ${member}`,
        body: `Hi ${member}! We noticed it has been ${days} days since your last visit to ${studio}. Want us to hold your favorite spot this week? Just reply with a day that works and we will book you in.`,
      },
      {
        step: 2,
        timing: 'Day +3 (Value & perk email)',
        channel: 'Email',
        subject: `${member}, a little perk waiting for you at ${studio}`,
        body: `Hi ${member},\n\nLife gets busy—we'd love to welcome you back to ${studio}. Use code ${code} this week for ${perk}.\n\nNo pressure, just reply with your preferred day/time and our team will handle the rest.\n\nWarmly,\n${studio} Team`,
      },
      {
        step: 3,
        timing: 'Day +7 (Final reminder — scarcity)',
        channel: 'App Push / Email',
        subject: `Final reminder: your ${studio} perk expires Sunday`,
        body: `Quick reminder ${member}: your ${perk} (code ${code}) at ${studio} expires Sunday night. Tap your booking link to grab a slot before the weekend fills up!`,
      },
    ],
    automation_upgrade: `Automate Square customer groups, coupon write-back & payment webhook attribution: ${CTA_URL}`,
  };
}

function auditTrialFollowupLeakage(args) {
  const trials = Math.max(0, Number(args.monthly_trials || 0));
  const secondVisitPct = Math.min(100, Math.max(0, Number(args.second_visit_rate_pct ?? 55)));
  const convPct = Math.min(100, Math.max(0, Number(args.trial_to_member_pct || 0)));
  const avgPrice = Math.max(0, Number(args.avg_membership_usd || 0));

  const benchmarkConv = 35;
  const currentConverts = Math.round((trials * convPct) / 100);
  const targetConverts = Math.round((trials * Math.max(convPct, benchmarkConv)) / 100);
  const missedMembers = Math.max(0, targetConverts - currentConverts);
  const leakedMrr = Math.round(missedMembers * avgPrice);
  const leakedAnnual = leakedMrr * 12;

  let bottleneck = 'Post-2nd-visit membership offer timing';
  if (secondVisitPct < 60) {
    bottleneck = 'First-to-second visit drop-off (below 60% benchmark)';
  } else if (convPct < 25) {
    bottleneck = 'Missing Day-7 & Day-12 recurring upgrade nudge';
  }

  return {
    monthly_trials: trials,
    current_conversion_pct: convPct,
    benchmark_conversion_pct: benchmarkConv,
    second_visit_rate_pct: secondVisitPct,
    missed_members_per_month: missedMembers,
    leaked_mrr_usd: leakedMrr,
    leaked_annual_revenue_usd: leakedAnnual,
    primary_bottleneck: bottleneck,
    recommended_14d_playbook: [
      'Hour +2 after Visit 1: Automated warm check-in email + 1-tap link to book Visit 2',
      'Day +4 (if no Visit 2 booked): Instructor note + off-peak slot suggestions',
      'Day +9: Founding/intro-to-recurring bridge offer (waived setup fee if upgraded before Day 14)',
      'Day +13: Final 24-hour intro expiration reminder with one-click checkout',
    ],
    automation_upgrade: `Run automated trial follow-up & Square payment attribution with StudioDesk: ${CTA_URL}`,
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
    if (name === 'score_member_churn_risk') data = scoreMemberChurnRisk(args);
    else if (name === 'draft_winback_campaign') data = draftWinbackCampaign(args);
    else if (name === 'audit_trial_followup_leakage') data = auditTrialFollowupLeakage(args);
    else {
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Unknown tool: ${name}` },
      };
    }
    return {
      jsonrpc: '2.0',
      id,
      result: {
        content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
      },
    };
  }
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

if (process.argv.includes('--self-test')) {
  const sampleCsv = [
    'name,email,last_visit_days,visits_30d,plan_usd,visits_prev_30d,cancellations_30d',
    'Maya Chen,maya@example.com,34,0,189,6,2',
    'Liam Brooks,liam@example.com,19,2,149,5,0',
    'Sofia Patel,sofia@example.com,3,8,189,7,0',
  ].join('\n');
  const r1 = scoreMemberChurnRisk({ csv_text: sampleCsv, studio_type: 'pilates' });
  const r2 = draftWinbackCampaign({ studio_name: 'CoreFlow Pilates', member_name: 'Maya', days_since_visit: 34 });
  const r3 = auditTrialFollowupLeakage({ monthly_trials: 40, second_visit_rate_pct: 48, trial_to_member_pct: 18, avg_membership_usd: 169 });
  if (r1.high_risk_count !== 1 || r1.estimated_mrr_at_risk_usd < 189) process.exit(1);
  if (r2.sequence.length !== 3) process.exit(1);
  if (r3.leaked_mrr_usd <= 0) process.exit(1);
  console.log(JSON.stringify({ ok: true, high_risk: r1.high_risk_count, mrr_at_risk: r1.estimated_mrr_at_risk_usd, leaked_mrr: r3.leaked_mrr_usd }));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const res = handleRequest(req);
    if (res) process.stdout.write(JSON.stringify(res) + '\n');
  } catch (e) {
    process.stdout.write(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: String(e) } }) + '\n'
    );
  }
});
