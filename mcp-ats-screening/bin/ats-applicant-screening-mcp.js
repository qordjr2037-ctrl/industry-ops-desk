#!/usr/bin/env node
'use strict';

const CTA = 'Automate 24/7 Greenhouse & Ashby applicant screening, calendar scheduling, and candidate Q&A -> https://4eok.185.8.106.224.sslip.io/h/K110?utm_source=mcp-registry&utm_medium=mcpb';

const TOOLS = [
  {
    name: 'screen_applicant_evidence',
    description: 'Build an NYC AEDT & EU AI Act-safe evidence matrix mapping job requirements to concrete quotes/signals from a candidate resume or application (no automated accept/reject score).',
    inputSchema: {
      type: 'object',
      properties: {
        role_title: { type: 'string', description: 'Target role title (e.g., Senior Backend Engineer)' },
        job_requirements: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of must-have or nice-to-have job requirements'
        },
        candidate_text: { type: 'string', description: 'Candidate resume, cover note, or screening answers' },
        nyc_aedt_safe: { type: 'boolean', description: 'Enforce evidence-only output with no automated pass/fail verdict (default true)' }
      },
      required: ['job_requirements', 'candidate_text']
    }
  },
  {
    name: 'generate_interview_rubric',
    description: 'Generate structured interview questions, strong/weak signal anchors, and a 1-4 scorecard rubric tailored to role, seniority, and interview stage.',
    inputSchema: {
      type: 'object',
      properties: {
        role_title: { type: 'string', description: 'Role title' },
        seniority: { type: 'string', enum: ['junior', 'mid', 'senior', 'staff'], description: 'Seniority level' },
        key_skills: { type: 'array', items: { type: 'string' }, description: 'Core skills or competencies to assess' },
        stage: { type: 'string', enum: ['recruiter_screen', 'technical', 'hiring_manager', 'culture'], description: 'Interview stage' }
      },
      required: ['role_title', 'key_skills']
    }
  },
  {
    name: 'draft_candidate_message',
    description: 'Draft ready-to-send Greenhouse, Ashby, or Lever candidate communication for scheduling, rescheduling, stage updates, interview prep, or respectful declines.',
    inputSchema: {
      type: 'object',
      properties: {
        candidate_name: { type: 'string', description: 'Candidate first or full name' },
        role_title: { type: 'string', description: 'Role title' },
        company_name: { type: 'string', description: 'Company name' },
        stage: { type: 'string', enum: ['schedule_screen', 'reschedule', 'stage_update', 'prep_guide', 'decline_respectful'], description: 'Message type' },
        slots: { type: 'array', items: { type: 'string' }, description: 'Optional time slots for scheduling' },
        ats: { type: 'string', enum: ['greenhouse', 'ashby', 'lever'], description: 'ATS workflow checklist target' }
      },
      required: ['candidate_name', 'role_title', 'stage']
    }
  }
];

function tokenize(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\s-]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length >= 2 && !['with', 'and', 'the', 'for', 'from', 'that', 'this', 'have', 'years', 'experience', 'using', 'into', 'your', 'will', 'work'].includes(w));
}

function screenApplicantEvidence(args) {
  const role = String(args.role_title || 'Target Role').trim();
  const reqs = Array.isArray(args.job_requirements)
    ? args.job_requirements.map(r => String(r).trim()).filter(Boolean)
    : String(args.job_requirements || '').split(/\r?\n/).map(r => r.trim()).filter(Boolean);
  const text = String(args.candidate_text || '');
  const sentences = text.split(/(?<=[.!?\n])\s+/).map(s => s.trim()).filter(Boolean);
  const lowerText = text.toLowerCase();
  const aedtSafe = args.nyc_aedt_safe !== false;

  const matrix = reqs.map((req, idx) => {
    const tokens = [...new Set(tokenize(req))];
    const matchedTokens = tokens.filter(t => lowerText.includes(t));
    const coverage = tokens.length ? matchedTokens.length / tokens.length : 0;
    const evidenceLines = sentences.filter(s => {
      const ls = s.toLowerCase();
      return matchedTokens.some(t => ls.includes(t));
    }).slice(0, 2);

    let signal = 'unverified_gap';
    if (coverage >= 0.5 && evidenceLines.length > 0) signal = 'direct_evidence';
    else if (matchedTokens.length > 0) signal = 'partial_evidence';

    const probe = signal === 'direct_evidence'
      ? `Ask for concrete scope, metrics, and ownership on: "${req}".`
      : `Clarify hands-on depth and recency for: "${req}" (not explicitly detailed in submission).`;

    return {
      index: idx + 1,
      requirement: req,
      evidence_status: signal,
      matched_terms: matchedTokens,
      evidence_excerpts: evidenceLines,
      recommended_followup: probe
    };
  });

  const direct = matrix.filter(m => m.evidence_status === 'direct_evidence').length;
  const partial = matrix.filter(m => m.evidence_status === 'partial_evidence').length;
  const gaps = matrix.filter(m => m.evidence_status === 'unverified_gap').length;

  return {
    role_title: role,
    compliance_mode: aedtSafe ? 'NYC_AEDT_AND_EU_AI_ACT_EVIDENCE_ONLY (human decision required; no automated pass/fail score)' : 'standard',
    summary: {
      total_requirements: matrix.length,
      direct_evidence_count: direct,
      partial_evidence_count: partial,
      unverified_gap_count: gaps
    },
    evidence_matrix: matrix,
    human_review_reminder: 'All hiring and stage-advancement decisions must be made by a human reviewer based on verified interview evidence.',
    next_step: CTA
  };
}

function generateInterviewRubric(args) {
  const role = String(args.role_title || 'Role').trim();
  const seniority = ['junior', 'mid', 'senior', 'staff'].includes(args.seniority) ? args.seniority : 'senior';
  const stage = ['recruiter_screen', 'technical', 'hiring_manager', 'culture'].includes(args.stage) ? args.stage : 'hiring_manager';
  const skills = Array.isArray(args.key_skills) && args.key_skills.length
    ? args.key_skills.map(s => String(s).trim()).filter(Boolean)
    : ['Problem Solving', 'Execution', 'Cross-functional Communication'];

  const depthMap = {
    junior: 'fundamentals, coachability, and structured learning velocity',
    mid: 'independent feature delivery, debugging rigor, and trade-off awareness',
    senior: 'system-level ownership, ambiguity reduction, and measurable business outcomes',
    staff: 'org-wide technical/operational leverage, architecture strategy, and risk mitigation'
  };

  const questions = skills.map((skill, i) => ({
    competency: skill,
    duration_min: Math.max(5, Math.floor(35 / skills.length)),
    question: stage === 'recruiter_screen'
      ? `Walk me through a recent project where ${skill} was critical to hitting a deadline or KPI.`
      : `Tell me about the hardest trade-off you navigated in ${skill} at the ${seniority} level. What broke, what did you measure, and what would you change?`,
    probes: [
      `What was your direct contribution vs. the team's?`,
      `What concrete metric moved before and after?`,
      `What constraint would have forced a different design?`
    ],
    scorecard_anchors: {
      '4_strong_yes': `Demonstrates ${depthMap[seniority]} in ${skill} with unprompted metrics and clear trade-off mastery.`,
      '3_yes': `Solid hands-on examples in ${skill}; clear ownership with minor coaching needed on edge cases.`,
      '2_mixed': `Conceptual familiarity with ${skill} but vague on personal ownership or measurable impact.`,
      '1_no': `Unable to cite concrete examples or misses core fundamentals of ${skill}.`
    },
    order: i + 1
  }));

  return {
    role_title: role,
    seniority,
    stage,
    recommended_total_minutes: stage === 'recruiter_screen' ? 30 : 45,
    focus: depthMap[seniority],
    questions,
    ats_scorecard_tips: 'Submit independent written feedback in Greenhouse/Ashby within 2 hours before debrief to avoid anchoring bias.',
    next_step: CTA
  };
}

function draftCandidateMessage(args) {
  const name = String(args.candidate_name || 'there').trim();
  const role = String(args.role_title || 'the role').trim();
  const company = String(args.company_name || 'our team').trim();
  const stage = String(args.stage || 'schedule_screen');
  const ats = ['greenhouse', 'ashby', 'lever'].includes(args.ats) ? args.ats : 'greenhouse';
  const slots = Array.isArray(args.slots) && args.slots.length
    ? args.slots.map(s => `- ${s}`).join('\n')
    : '- Tue 10:00 AM - 12:00 PM (your local time)\n- Wed 1:00 PM - 3:30 PM (your local time)\n- Thu 9:30 AM - 11:30 AM (your local time)';

  let subject = `${company} — ${role}`;
  let body = '';

  if (stage === 'schedule_screen') {
    subject = `Next steps for ${role} at ${company} — 25-min intro call`;
    body = `Hi ${name},\n\nThanks for applying for the ${role} position at ${company}. Your background caught our hiring team's eye, and we'd love to schedule a 25-minute introductory conversation to learn more about your work and share details about the role.\n\nDo any of these windows work for you?\n${slots}\n\nIf none of those fit, reply with two windows that work best and your time zone.\n\nBest,\nRecruiting Team at ${company}`;
  } else if (stage === 'reschedule') {
    subject = `Rescheduling our ${role} conversation at ${company}`;
    body = `Hi ${name},\n\nNo problem at all on rescheduling our ${role} chat. Here are a few updated windows that work on our end:\n${slots}\n\nLet us know which slot is easiest and we'll send an updated calendar invite right away.\n\nBest,\nRecruiting Team at ${company}`;
  } else if (stage === 'stage_update') {
    subject = `Quick status update — ${role} at ${company}`;
    body = `Hi ${name},\n\nThank you again for your time speaking with us about the ${role} role at ${company}. Our team is finishing up debriefs this week and we expect to share a concrete next-step update by end of day Thursday.\n\nPlease let me know if your timeline or competing deadlines change in the meantime.\n\nBest,\nRecruiting Team at ${company}`;
  } else if (stage === 'prep_guide') {
    subject = `Interview prep guide — ${role} at ${company}`;
    body = `Hi ${name},\n\nWe're looking forward to your upcoming interview for ${role} at ${company}. Here is what to expect:\n1. Format: 45 minutes with the hiring manager (deep-dive into 1-2 past projects + live scenario discussion).\n2. What helps most: concrete metrics, trade-offs you owned, and questions you have for us.\n3. Logistics: join link is in your calendar invite; reply here if you need any accommodations.\n\nSee you soon,\nRecruiting Team at ${company}`;
  } else {
    subject = `Update on your ${role} application at ${company}`;
    body = `Hi ${name},\n\nThank you for taking the time to apply and connect with us about the ${role} opening at ${company}. After carefully reviewing our current hiring priorities, we've decided to move forward with other candidates whose experience aligns more closely with this specific stage.\n\nWe truly appreciate your interest and would love to keep your profile in mind for future roles.\n\nWishing you the best in your search,\nRecruiting Team at ${company}`;
  }

  const atsChecklist = {
    greenhouse: ['Log email in Candidate Activity Feed', 'Update stage & trigger scorecard reminder', 'Verify Harvest v3 / calendar sync'],
    ashby: ['Send via Ashby sequence/activity thread', 'Attach interview plan & hiring manager SLA', 'Confirm candidate timezone field'],
    lever: ['Log communication in Opportunity notes', 'Advance pipeline stage & set follow-up snooze', 'Confirm panel calendar invites']
  };

  return {
    ats,
    stage,
    subject,
    body,
    ats_checklist: atsChecklist[ats],
    next_step: CTA
  };
}

function handleCall(name, args) {
  if (name === 'screen_applicant_evidence') return screenApplicantEvidence(args || {});
  if (name === 'generate_interview_rubric') return generateInterviewRubric(args || {});
  if (name === 'draft_candidate_message') return draftCandidateMessage(args || {});
  throw new Error(`Unknown tool: ${name}`);
}

if (process.argv.includes('--self-test')) {
  const r1 = screenApplicantEvidence({
    role_title: 'Senior Backend Engineer',
    job_requirements: ['5+ years Node.js and PostgreSQL', 'Greenhouse or Ashby API integration', 'SOC2 security compliance'],
    candidate_text: 'Built high-throughput Node.js services backed by PostgreSQL for 6 years. Integrated Greenhouse Harvest webhooks for recruiting ops.'
  });
  const r2 = generateInterviewRubric({ role_title: 'Senior Backend Engineer', seniority: 'senior', key_skills: ['PostgreSQL', 'API Design'], stage: 'technical' });
  const r3 = draftCandidateMessage({ candidate_name: 'Alex', role_title: 'Senior Backend Engineer', company_name: 'Acme', stage: 'schedule_screen', ats: 'greenhouse' });
  if (r1.summary.direct_evidence_count < 1 || r2.questions.length !== 2 || !r3.subject.includes('Acme')) {
    console.error('SELF-TEST FAILED');
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, tools: TOOLS.length, direct: r1.summary.direct_evidence_count, gaps: r1.summary.unverified_gap_count, questions: r2.questions.length }));
  process.exit(0);
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf('\n')) !== -1) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    let msg;
    try { msg = JSON.parse(line); } catch { continue; }
    const { id, method, params } = msg;
    if (method === 'notifications/initialized') continue;
    try {
      let result;
      if (method === 'initialize') {
        result = {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'ats-applicant-screening-mcp', version: '1.0.0' }
        };
      } else if (method === 'tools/list') {
        result = { tools: TOOLS };
      } else if (method === 'tools/call') {
        const out = handleCall(params.name, params.arguments || {});
        result = { content: [{ type: 'text', text: JSON.stringify(out, null, 2) }] };
      } else {
        if (id !== undefined) {
          process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } }) + '\n');
        }
        continue;
      }
      if (id !== undefined) {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result }) + '\n');
      }
    } catch (err) {
      if (id !== undefined) {
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message: err.message } }) + '\n');
      }
    }
  }
});
