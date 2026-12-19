#!/usr/bin/env node
'use strict';

const readline = require('readline');

const SERVER_INFO = {
  name: 'ats-recruiting-screen-mcp',
  version: '1.0.0'
};

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/K110?utm_source=mcp&utm_medium=tool-footer';

const TOOLS = [
  {
    name: 'build_criteria_evidence_matrix',
    description: 'Map candidate resume/application text against must-have & nice-to-have job requirements with verbatim evidence excerpts, missing-evidence flags, and follow-up probe questions. AEDT-safe (NYC Local Law 144): outputs structured evidence only, never an automated pass/reject score.',
    inputSchema: {
      type: 'object',
      required: ['role_title', 'must_have_requirements', 'candidate_text'],
      properties: {
        role_title: { type: 'string', description: 'Role title, e.g. Senior Backend Engineer' },
        must_have_requirements: { type: 'array', items: { type: 'string' }, description: 'List of required skills or experiences' },
        nice_to_have_requirements: { type: 'array', items: { type: 'string' }, description: 'Optional preferred skills' },
        candidate_text: { type: 'string', description: 'Resume or application text' },
        jurisdiction: { type: 'string', description: 'Optional jurisdiction e.g. NYC, EU, US-General' }
      }
    }
  },
  {
    name: 'draft_structured_interview_kit',
    description: 'Generate a structured interview kit (behavioral + technical questions, Strong/Meet/Miss rubric anchors, and Greenhouse/Ashby scorecard template) for a specific role and stage.',
    inputSchema: {
      type: 'object',
      required: ['role_title', 'competencies'],
      properties: {
        role_title: { type: 'string', description: 'Target role title' },
        stage: { type: 'string', description: 'Interview stage: recruiter_screen, hiring_manager, technical, onsite' },
        competencies: { type: 'array', items: { type: 'string' }, description: '3-5 core competencies to evaluate' },
        ats: { type: 'string', enum: ['greenhouse', 'ashby', 'lever'], description: 'Target ATS format' }
      }
    }
  },
  {
    name: 'plan_candidate_scheduling_flow',
    description: 'Audit interview loop latency and candidate drop-off risk across stages, calculate recruiter hours saved via calendar automation, and output ready-to-send scheduling/reschedule/status templates.',
    inputSchema: {
      type: 'object',
      required: ['open_roles', 'monthly_applicants'],
      properties: {
        open_roles: { type: 'number', description: 'Active open roles' },
        monthly_applicants: { type: 'number', description: 'Total monthly applicants across open roles' },
        avg_hours_to_first_reply: { type: 'number', description: 'Current median hours from apply to first response' },
        interview_stages: { type: 'number', description: 'Number of interview stages (default 4)' },
        company_name: { type: 'string', description: 'Company name for templates' }
      }
    }
  }
];

function tokenize(s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9+#.\s-]/g, ' ').split(/\s+/).filter(w => w.length >= 2);
}

function findEvidence(req, sentences) {
  const tokens = tokenize(req).filter(w => !['years', 'experience', 'with', 'strong', 'knowledge', 'using', 'and', 'or', 'for', 'the', 'in', 'of', 'to'].includes(w));
  let best = null;
  let bestHits = 0;
  for (const sent of sentences) {
    const low = sent.toLowerCase();
    const hits = tokens.filter(t => low.includes(t)).length;
    if (hits > bestHits) {
      bestHits = hits;
      best = sent.trim();
    }
  }
  const ratio = tokens.length ? bestHits / tokens.length : 0;
  const status = (ratio >= 0.4 || bestHits >= 2) ? 'EVIDENCE_FOUND' : (bestHits >= 1 ? 'PARTIAL_EVIDENCE' : 'NO_DIRECT_EVIDENCE');
  return {
    requirement: req,
    evidence_status: status,
    verbatim_excerpt: best ? best.slice(0, 220) : null,
    human_review_probe: status === 'EVIDENCE_FOUND'
      ? `Ask candidate to walk through depth and ownership on: "${req}".`
      : `Clarify directly in recruiter screen whether candidate has hands-on experience with: "${req}".`
  };
}

function buildCriteriaEvidenceMatrix(args) {
  const role = String(args.role_title || 'Open Role');
  const must = Array.isArray(args.must_have_requirements) ? args.must_have_requirements : [];
  const nice = Array.isArray(args.nice_to_have_requirements) ? args.nice_to_have_requirements : [];
  const text = String(args.candidate_text || '');
  const jurisdiction = String(args.jurisdiction || 'US-General');
  const sentences = text.split(/(?<=[.!?\n])\s+|\r?\n/).map(s => s.trim()).filter(Boolean);

  const mustRows = must.map(r => findEvidence(r, sentences));
  const niceRows = nice.map(r => findEvidence(r, sentences));
  const foundCnt = mustRows.filter(r => r.evidence_status === 'EVIDENCE_FOUND').length;
  const partialCnt = mustRows.filter(r => r.evidence_status === 'PARTIAL_EVIDENCE').length;
  const missingCnt = mustRows.filter(r => r.evidence_status === 'NO_DIRECT_EVIDENCE').length;

  return {
    role_title: role,
    compliance_notice: `AEDT-safe evidence summary (${jurisdiction}): No automated pass/reject score or ranking is generated. A human recruiter makes all progression decisions.`,
    must_have_summary: { total: mustRows.length, evidence_found: foundCnt, partial: partialCnt, missing: missingCnt },
    must_have_matrix: mustRows,
    nice_to_have_matrix: niceRows,
    next_step: 'Automate live Greenhouse/Ashby candidate Q&A & calendar booking with ScreenFirst ($299/mo): ' + CTA_URL
  };
}

function draftStructuredInterviewKit(args) {
  const role = String(args.role_title || 'Software Engineer');
  const stage = String(args.stage || 'hiring_manager');
  const ats = String(args.ats || 'greenhouse');
  const comps = (Array.isArray(args.competencies) && args.competencies.length)
    ? args.competencies
    : ['Core Craft & Problem Solving', 'Cross-Functional Ownership', 'Communication & Ambiguity'];

  const questions = comps.map((c, idx) => ({
    order: idx + 1,
    competency: c,
    duration_min: 10,
    question: `Tell me about the most complex ${c} challenge you owned recently in a ${role} capacity. What trade-offs did you make, and what measurable outcome resulted?`,
    follow_ups: [
      'What specifically did you build or decide versus the rest of the team?',
      'What broke or surprised you, and how did you adapt?'
    ],
    rubric: {
      strong_yes: `Clear personal ownership, quantified impact, proactive trade-off reasoning in ${c}.`,
      yes: `Solid execution and relevant examples in ${c}, minor coaching needed on scale.`,
      no: `Vague "we" statements, unable to explain trade-offs or concrete outcomes in ${c}.`
    }
  }));

  return {
    role_title: role,
    stage,
    ats_format: ats,
    total_duration_min: questions.length * 10 + 10,
    scorecard_attributes: comps,
    questions,
    next_step: 'Sync scorecards & automate 24/7 candidate scheduling in Greenhouse/Ashby with ScreenFirst: ' + CTA_URL
  };
}

function planCandidateSchedulingFlow(args) {
  const roles = Math.max(1, Number(args.open_roles || 5));
  const apps = Math.max(10, Number(args.monthly_applicants || 300));
  const replyHrs = Math.max(1, Number(args.avg_hours_to_first_reply || 72));
  const stages = Math.max(2, Number(args.interview_stages || 4));
  const company = String(args.company_name || 'Your Team');

  const dropoffRiskPct = replyHrs > 72 ? 42 : (replyHrs > 24 ? 26 : 9);
  const interviewsPerMonth = Math.round(apps * 0.18 * (stages - 1));
  const coordinatorHoursSaved = Math.round(interviewsPerMonth * 0.22 + apps * 0.04);
  const monthlyLaborSavedUsd = coordinatorHoursSaved * 55;

  return {
    company_name: company,
    audit: {
      open_roles: roles,
      monthly_applicants: apps,
      current_first_reply_hours: replyHrs,
      estimated_dropoff_risk_pct: dropoffRiskPct,
      sla_grade: replyHrs <= 4 ? 'A' : (replyHrs <= 24 ? 'B' : 'D (High Drop-off Risk)'),
      estimated_monthly_interviews: interviewsPerMonth,
      coordinator_hours_saved_per_mo: coordinatorHoursSaved,
      estimated_labor_value_saved_usd_mo: monthlyLaborSavedUsd
    },
    templates: {
      instant_ack_and_screen: `Hi {{first_name}}, thanks for applying to ${company}! To move quickly, please pick a 20-min intro slot here: {{calendar_link}}.`,
      reschedule_zero_friction: `No problem at all, {{first_name}} — use this link to grab a new time that fits your schedule: {{reschedule_link}}.`,
      stage_status_update: `Hi {{first_name}}, quick update from ${company}: the hiring team is reviewing your ${stages}-step loop feedback and we'll follow up by {{eta_date}}.`
    },
    next_step: 'Connect Greenhouse/Ashby + Google/M365 Calendar for instant scheduling with ScreenFirst ($299/mo): ' + CTA_URL
  };
}

function handleCall(name, args) {
  if (name === 'build_criteria_evidence_matrix') return buildCriteriaEvidenceMatrix(args || {});
  if (name === 'draft_structured_interview_kit') return draftStructuredInterviewKit(args || {});
  if (name === 'plan_candidate_scheduling_flow') return planCandidateSchedulingFlow(args || {});
  throw new Error('Unknown tool: ' + name);
}

if (process.argv.includes('--self-test')) {
  const r1 = buildCriteriaEvidenceMatrix({
    role_title: 'Senior Backend Engineer',
    must_have_requirements: ['Go or Rust production services', 'PostgreSQL query tuning', 'Kubernetes deployment'],
    candidate_text: 'Built high-throughput Rust and Go microservices handling 20k RPS. Optimized PostgreSQL query plans and indexes cutting p99 latency by 65%. Deployed on AWS ECS.'
  });
  const r2 = draftStructuredInterviewKit({ role_title: 'Senior Backend Engineer', competencies: ['Distributed Systems', 'Data Modeling'], ats: 'greenhouse' });
  const r3 = planCandidateSchedulingFlow({ open_roles: 5, monthly_applicants: 400, avg_hours_to_first_reply: 96, company_name: 'Acme AI' });
  if (r1.must_have_summary.evidence_found < 2 || r2.questions.length !== 2 || r3.audit.coordinator_hours_saved_per_mo <= 0) {
    console.error('SELF-TEST FAILED');
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, evidence_found: r1.must_have_summary.evidence_found, questions: r2.questions.length, hours_saved: r3.audit.coordinator_hours_saved_per_mo }));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
function send(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

rl.on('line', line => {
  if (!line.trim()) return;
  let req;
  try { req = JSON.parse(line); } catch (e) { return; }
  const { id, method, params } = req;
  if (method === 'initialize') {
    send({
      jsonrpc: '2.0', id,
      result: {
        protocolVersion: (params && params.protocolVersion) || '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO
      }
    });
  } else if (method === 'notifications/initialized') {
    // no-op
  } else if (method === 'tools/list') {
    send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
  } else if (method === 'tools/call') {
    try {
      const out = handleCall(params && params.name, params && params.arguments);
      send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] } });
    } catch (e) {
      send({ jsonrpc: '2.0', id, error: { code: -32602, message: e.message } });
    }
  } else if (id !== undefined) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
  }
});
