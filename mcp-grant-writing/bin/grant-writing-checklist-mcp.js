#!/usr/bin/env node
'use strict';

const readline = require('readline');

const SERVER_INFO = {
  name: 'grant-writing-checklist-mcp',
  version: '1.0.0',
};

const CTA_URL =
  'https://4eok.185.8.106.224.sslip.io/h/N109?utm_source=mcp-registry&utm_medium=mcpb';
const CTA_FOOTER = `\n---\nFull nonprofit grant workflow (RFP compliance matrix, section-by-section proposal drafts & Bloomerang donor follow-ups): ${CTA_URL}`;

const TOOLS = [
  {
    name: 'extract_rfp_checklist',
    description:
      'Parse a foundation RFP/NOFO notice into a structured compliance checklist (deadlines, eligibility, word/page caps, required attachments, budget rules, and missing items).',
    inputSchema: {
      type: 'object',
      properties: {
        rfp_text: {
          type: 'string',
          description: 'Raw RFP, NOFO, or funder guideline text to analyze.',
        },
        org_type: {
          type: 'string',
          description: 'Applicant organization type (e.g., 501(c)(3), fiscal sponsor, municipality).',
        },
      },
      required: ['rfp_text'],
    },
  },
  {
    name: 'draft_letter_of_inquiry',
    description:
      'Generate a structured 1-page nonprofit Letter of Inquiry (LOI) scaffold using only user-supplied facts and figures (zero fabricated metrics).',
    inputSchema: {
      type: 'object',
      properties: {
        org_name: { type: 'string', description: 'Nonprofit organization name.' },
        funder_name: { type: 'string', description: 'Target foundation or funder name.' },
        program_name: { type: 'string', description: 'Program or project title.' },
        ask_amount_usd: { type: 'number', description: 'Requested grant amount in USD.' },
        target_population: { type: 'string', description: 'Who the program serves and geography.' },
        problem_statement: { type: 'string', description: 'Core community need in 1-3 sentences.' },
        measurable_outcomes: {
          type: 'array',
          items: { type: 'string' },
          description: 'List of user-supplied measurable outcomes.',
        },
      },
      required: ['org_name', 'funder_name', 'program_name', 'ask_amount_usd'],
    },
  },
  {
    name: 'check_grant_budget_narrative',
    description:
      'Validate nonprofit grant line-item totals, compute indirect/overhead rate against a funder cap (default 10% de minimis), and generate a budget narrative draft.',
    inputSchema: {
      type: 'object',
      properties: {
        program_name: { type: 'string', description: 'Program title.' },
        indirect_cap_pct: {
          type: 'number',
          description: 'Maximum allowed indirect/overhead percentage (default 10).',
        },
        line_items: {
          type: 'array',
          description: 'List of budget items.',
          items: {
            type: 'object',
            properties: {
              category: { type: 'string' },
              description: { type: 'string' },
              amount_usd: { type: 'number' },
              is_indirect: { type: 'boolean' },
            },
            required: ['category', 'amount_usd'],
          },
        },
      },
      required: ['line_items'],
    },
  },
];

function extractRfpChecklist(args) {
  const text = String(args.rfp_text || '');
  const orgType = String(args.org_type || '501(c)(3) nonprofit');

  const dates = text.match(
    /\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+\d{1,2}(?:,\s*\d{4})?|\b\d{4}-\d{2}-\d{2}\b/gi
  ) || [];
  const amounts = text.match(/\$[\d,]+(?:\.\d+)?(?:\s*(?:million|thousand|k|M))?/gi) || [];
  const limits = text.match(/\b\d[\d,]*\s*(?:words?|pages?|characters?)\b/gi) || [];
  const pcts = text.match(/\b\d{1,2}(?:\.\d+)?%/g) || [];

  const attachmentKeywords = [
    ['IRS 501(c)(3) determination letter', /501\(c\)\(3\)|tax[- ]exempt|determination letter/i],
    ['Form 990 / Financial statements / Audit', /990|audit|financial statement|balance sheet/i],
    ['Board of Directors list', /board of directors|board list/i],
    ['Project budget & budget narrative', /budget/i],
    ['Letters of support / MOU', /letter[s]? of support|mou|memorandum/i],
    ['Logic model / Evaluation plan', /logic model|evaluation|outcome/i],
  ];

  const detectedAttachments = [];
  const verifyAttachments = [];
  for (const [label, re] of attachmentKeywords) {
    if (re.test(text)) detectedAttachments.push(`[REQUIRED] ${label}`);
    else verifyAttachments.push(`[VERIFY] ${label}`);
  }

  const lines = [
    `# RFP Compliance Checklist (${orgType})`,
    '',
    `## 1. Key Dates Detected`,
    dates.length ? dates.slice(0, 6).map((d) => `- ${d}`).join('\n') : '- [MISSING] No explicit deadline found in pasted text — verify portal close date & timezone.',
    '',
    `## 2. Award Size / Budget Signals`,
    amounts.length ? `- Amounts mentioned: ${[...new Set(amounts)].slice(0, 8).join(', ')}` : '- [VERIFY] Confirm min/max grant request range.',
    pcts.length ? `- Percentages mentioned (indirect/match): ${[...new Set(pcts)].slice(0, 6).join(', ')}` : '- [VERIFY] Confirm indirect/overhead cap (standard federal de minimis is 10-15%) and matching-fund rules.',
    '',
    `## 3. Length & Formatting Limits`,
    limits.length ? limits.slice(0, 6).map((l) => `- ${l}`).join('\n') : '- [VERIFY] No word/page limit detected — check portal character caps before drafting.',
    '',
    `## 4. Attachments & Compliance Items`,
    ...detectedAttachments.map((a) => `- ${a}`),
    ...verifyAttachments.map((a) => `- ${a}`),
    '',
    `## 5. Pre-Submission Risk Flags`,
    `- Eligibility: confirm ${orgType} status and geographic restriction match funder guidelines.`,
    `- Formatting: ensure all metrics come from verified org records (never estimate unverified beneficiary counts).`,
    CTA_FOOTER,
  ];
  return lines.join('\n');
}

function draftLetterOfInquiry(args) {
  const org = String(args.org_name || '[Organization Name]');
  const funder = String(args.funder_name || '[Foundation Name]');
  const program = String(args.program_name || '[Program Name]');
  const ask = Number(args.ask_amount_usd || 0);
  const pop = String(args.target_population || '[Target population & service area]');
  const problem = String(args.problem_statement || '[Insert 2-3 verified sentences describing the documented local need]');
  const outcomes = Array.isArray(args.measurable_outcomes) && args.measurable_outcomes.length
    ? args.measurable_outcomes.map((o) => `- ${o}`).join('\n')
    : '- [Insert 2-3 measurable outcomes with baseline and 12-month target]';

  const askFmt = ask > 0 ? `$${ask.toLocaleString('en-US')}` : '$[Amount]';
  const today = new Date().toISOString().slice(0, 10);

  return [
    `# Letter of Inquiry (LOI) Draft`,
    `Date: ${today}`,
    `To: Grants Committee, ${funder}`,
    `From: ${org}`,
    `Subject: Letter of Inquiry — ${program} (${askFmt})`,
    '',
    `## 1. Executive Summary & Request`,
    `${org} respectfully submits this Letter of Inquiry requesting ${askFmt} from ${funder} to support ${program}, serving ${pop}.`,
    '',
    `## 2. Statement of Need`,
    problem,
    '',
    `## 3. Program Approach & Measurable Outcomes`,
    `Through ${program}, ${org} will deliver structured support to ${pop}. Planned measurable outcomes:`,
    outcomes,
    '',
    `## 4. Organizational Capacity & Sustainability`,
    `[Insert 2-3 sentences on ${org}'s track record, key staff lead, and how ${program} will be sustained beyond the grant period.]`,
    '',
    `## 5. Budget Overview`,
    `Total request to ${funder}: ${askFmt}. [Attach 1-page project budget summary showing direct program costs, indirect/overhead rate, and confirmed co-funding.]`,
    '',
    `Thank you for considering this inquiry. We welcome the opportunity to submit a full proposal.`,
    CTA_FOOTER,
  ].join('\n');
}

function checkGrantBudgetNarrative(args) {
  const program = String(args.program_name || 'Grant Program');
  const cap = typeof args.indirect_cap_pct === 'number' ? args.indirect_cap_pct : 10;
  const items = Array.isArray(args.line_items) ? args.line_items : [];

  let directTotal = 0;
  let indirectTotal = 0;
  const rows = [];

  for (const it of items) {
    const amt = Number(it.amount_usd || 0);
    const isInd = Boolean(it.is_indirect) || /indirect|overhead|admin/i.test(String(it.category || ''));
    if (isInd) indirectTotal += amt;
    else directTotal += amt;
    rows.push({
      category: String(it.category || 'Uncategorized'),
      description: String(it.description || ''),
      amount: amt,
      type: isInd ? 'Indirect' : 'Direct',
    });
  }

  const grandTotal = directTotal + indirectTotal;
  const indirectPctOfDirect = directTotal > 0 ? (indirectTotal / directTotal) * 100 : 0;
  const indirectPctOfTotal = grandTotal > 0 ? (indirectTotal / grandTotal) * 100 : 0;
  const capViolation = indirectPctOfDirect > cap;

  const lines = [
    `# Grant Budget Validation & Narrative — ${program}`,
    '',
    `## 1. Totals & Indirect Cap Check (Cap: ${cap}%)`,
    `- Direct Costs: $${directTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `- Indirect / Overhead Costs: $${indirectTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
    `- **Total Request: $${grandTotal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}**`,
    `- Indirect Rate (% of Direct): ${indirectPctOfDirect.toFixed(2)}% | (% of Total): ${indirectPctOfTotal.toFixed(2)}%`,
    `- Compliance Status: ${capViolation ? `WARNING — Exceeds ${cap}% cap by ${(indirectPctOfDirect - cap).toFixed(2)} percentage points. Reduce indirect or reclassify allocable direct costs.` : `PASS — Within ${cap}% indirect cap.`}`,
    '',
    `## 2. Budget Narrative Draft`,
    ...rows.map(
      (r) =>
        `- **${r.category}** (${r.type}, $${r.amount.toLocaleString('en-US')}): ${r.description || 'Allocated directly to program delivery and compliance milestones.'}`
    ),
    CTA_FOOTER,
  ];
  return lines.join('\n');
}

function handleRequest(req) {
  const { id, method, params } = req;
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
  if (method === 'notifications/initialized') return null;
  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let text;
    if (name === 'extract_rfp_checklist') text = extractRfpChecklist(args);
    else if (name === 'draft_letter_of_inquiry') text = draftLetterOfInquiry(args);
    else if (name === 'check_grant_budget_narrative') text = checkGrantBudgetNarrative(args);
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
      result: { content: [{ type: 'text', text }] },
    };
  }
  if (id === undefined || id === null) return null;
  return {
    jsonrpc: '2.0',
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

if (process.argv.includes('--self-test')) {
  const r1 = handleRequest({ jsonrpc: '2.0', id: 1, method: 'initialize', params: {} });
  const r2 = handleRequest({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} });
  const r3 = handleRequest({
    jsonrpc: '2.0',
    id: 3,
    method: 'tools/call',
    params: {
      name: 'extract_rfp_checklist',
      arguments: {
        rfp_text: 'Deadline: March 15, 2027. Grants up to $50,000. Indirect costs capped at 10%. Max 1,500 words. Attach 501(c)(3) letter and Form 990.',
      },
    },
  });
  const ok =
    r1.result.serverInfo.name === SERVER_INFO.name &&
    r2.result.tools.length === 3 &&
    r3.result.content[0].text.includes('March 15, 2027') &&
    r3.result.content[0].text.includes('/h/N109');
  console.log(JSON.stringify({ ok, tools: r2.result.tools.length }));
  process.exit(ok ? 0 : 1);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on('line', (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const res = handleRequest(req);
    if (res) process.stdout.write(JSON.stringify(res) + '\n');
  } catch (e) {
    process.stdout.write(
      JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: e.message } }) + '\n'
    );
  }
});
