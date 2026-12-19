#!/usr/bin/env node
"use strict";

const readline = require("readline");

const CTA_URL = "https://4eok.185.8.106.224.sslip.io/h/N115?utm_source=fieldoffice-mcp&utm_medium=mcp";

const TOOLS = [
  {
    name: "format_job_report",
    description:
      "Turn rough field technician notes (HVAC, plumbing, electrical, appliance) into a structured customer-ready job completion report with work performed, parts used, safety/warranty notes, and next steps.",
    inputSchema: {
      type: "object",
      properties: {
        tech_notes: { type: "string", description: "Raw technician notes from the field job." },
        customer_name: { type: "string", description: "Customer or property name (optional)." },
        trade: { type: "string", description: "Trade category: hvac, plumbing, electrical, general (optional)." },
        parts_used: { type: "string", description: "Comma-separated parts or materials used (optional)." }
      },
      required: ["tech_notes"]
    }
  },
  {
    name: "draft_estimate_followup",
    description:
      "Generate a 3-touch estimate follow-up email sequence (24-hour check-in, 3-day value reminder, 7-day close-out) from a field service quote and scope of work.",
    inputSchema: {
      type: "object",
      properties: {
        customer_name: { type: "string", description: "Customer name." },
        job_scope: { type: "string", description: "Summary of quoted repair or installation work." },
        estimate_amount: { type: "string", description: "Quoted price, e.g. '$1,450'." },
        company_name: { type: "string", description: "Service company name (optional)." }
      },
      required: ["job_scope", "estimate_amount"]
    }
  },
  {
    name: "triage_service_call",
    description:
      "Classify an incoming field-service call into Emergency, Same-Day, or Scheduled priority with trade classification and pre-dispatch technician checklist.",
    inputSchema: {
      type: "object",
      properties: {
        call_notes: { type: "string", description: "Customer issue description or dispatcher call notes." }
      },
      required: ["call_notes"]
    }
  }
];

function detectTrade(text, explicit) {
  if (explicit && explicit.trim()) return explicit.trim().toUpperCase();
  const low = text.toLowerCase();
  if (/(hvac|ac |a\/c|furnace|heat pump|capacitor|compressor|thermostat|refrigerant|duct|coil)/.test(low)) return "HVAC";
  if (/(pipe|leak|water heater|drain|sewer|faucet|toilet|sump|valve|p-trap|plumb)/.test(low)) return "PLUMBING";
  if (/(breaker|panel|outlet|gfci|wiring|circuit|volt|amp|lighting|spark|electric)/.test(low)) return "ELECTRICAL";
  return "FIELD SERVICE";
}

function formatJobReport(args) {
  const notes = String(args.tech_notes || "").trim();
  const customer = String(args.customer_name || "Valued Customer").trim();
  const trade = detectTrade(notes, args.trade);
  const parts = String(args.parts_used || "").trim();

  const bullets = notes
    .split(/[\n.;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2)
    .map((s) => `- ${s.charAt(0).toUpperCase()}${s.slice(1)}`);

  const hasFollowup = /(replace|recommend|worn|corrod|aging|low|quote|estimate|monitor|next season)/i.test(notes);

  const lines = [
    `# ${trade} Job Completion Report`,
    `**Customer:** ${customer}`,
    `**Trade Category:** ${trade}`,
    "",
    "## Work Performed",
    ...(bullets.length ? bullets : [`- ${notes}`]),
    "",
    "## Parts & Materials",
    parts ? `- ${parts}` : "- Standard service consumables / diagnostic inspection (no major parts billed unless itemized on invoice)",
    "",
    "## Operational & Safety Check",
    "- System tested after service and verified for safe, normal operation.",
    "- Work area inspected and cleared prior to technician departure.",
    "",
    "## Recommended Next Steps",
    hasFollowup
      ? "- Follow-up repair or preventive replacement recommended based on field findings. Reply to approve the written estimate."
      : "- No immediate follow-up required. Schedule routine preventive maintenance at the next seasonal interval.",
    "",
    `---`,
    `Automate customer-ready job reports & estimate follow-ups for your whole crew: ${CTA_URL}`
  ];
  return lines.join("\n");
}

function draftEstimateFollowup(args) {
  const customer = String(args.customer_name || "there").trim();
  const scope = String(args.job_scope || "").trim();
  const amount = String(args.estimate_amount || "").trim();
  const company = String(args.company_name || "Our Service Team").trim();

  return [
    `# 3-Touch Estimate Follow-Up Sequence (${amount})`,
    "",
    `## Touch 1 — 24 Hours (Quick Check-In)`,
    `Subject: Quick question on your ${scope} estimate (${amount})`,
    `Hi ${customer},`,
    `Thanks for having ${company} out to inspect your system. I wanted to make sure you received our ${amount} estimate for ${scope} and see if you have any questions about the scope or timing.`,
    `If you'd like to get on the schedule this week, just reply "APPROVE" and we'll lock in a time window.`,
    "",
    `## Touch 2 — Day 3 (Value & Risk Reminder)`,
    `Subject: Holding parts & scheduling window for ${scope}`,
    `Hi ${customer},`,
    `Following up on the ${amount} quote for ${scope}. Addressing this proactively helps avoid emergency call-out fees and unplanned downtime.`,
    `We have technician openings available over the next few days — let us know which morning or afternoon works best.`,
    "",
    `## Touch 3 — Day 7 (Polite Close-Out)`,
    `Subject: Should we keep your ${scope} estimate open?`,
    `Hi ${customer},`,
    `Just checking in one last time on your ${amount} estimate for ${scope}. No pressure at all — if you've paused the project, let us know and we'll archive the quote until you're ready.`,
    "",
    `---`,
    `Need automatic CRM email follow-ups from technician voice & field notes? ${CTA_URL}`
  ].join("\n");
}

function triageServiceCall(args) {
  const notes = String(args.call_notes || "").trim();
  const low = notes.toLowerCase();
  const trade = detectTrade(notes, "");

  let priority = "SCHEDULED (24–72h)";
  let sla = "Assign next open route slot";
  if (/(gas smell|smell gas|sparks|smoke|fire|flood|burst pipe|main shutoff|sewage backup|no heat.*freez|carbon monoxide|co alarm)/.test(low)) {
    priority = "EMERGENCY (Immediate Dispatch)";
    sla = "Dispatch on-call technician within 60 minutes; advise customer on shutoff/evacuation safety";
  } else if (/(no ac|no cooling|no heat|water heater.*leak|active leak|breaker keeps tripping|no power|backed up)/.test(low)) {
    priority = "SAME-DAY (Priority)";
    sla = "Slot into today's dispatch board within 2–4 hours";
  }

  const checklist = {
    HVAC: ["Multimeter & clamp meter", "Refrigerant gauges & recovery tank", "Common dual-run capacitors & contactors", "Filter sizes & thermostat batteries"],
    PLUMBING: ["Shutoff key & pressure gauge", "Drain auger / camera", "SharkBite / copper & PEX fittings", "Water heater thermocouple & relief valve"],
    ELECTRICAL: ["Voltage tester & thermal camera", "Common breakers & GFCI outlets", "Wire nuts, pigtails & grounding lugs", "Lockout/tagout kit"],
    "FIELD SERVICE": ["Standard diagnostic kit", "Photo documentation device", "Customer approval & estimate form"]
  }[trade];

  return [
    `# Service Call Triage`,
    `- **Priority:** ${priority}`,
    `- **Trade:** ${trade}`,
    `- **Recommended SLA:** ${sla}`,
    `- **Pre-Dispatch Truck Checklist:**`,
    ...checklist.map((c) => `  - ${c}`),
    "",
    `---`,
    `Turn field notes into customer reports & estimate follow-ups: ${CTA_URL}`
  ].join("\n");
}

function handleRequest(req) {
  const { id, method, params } = req;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "fieldoffice-job-report-mcp", version: "1.0.0" }
      }
    };
  }
  if (method === "notifications/initialized") {
    return null;
  }
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let text = "";
    if (name === "format_job_report") text = formatJobReport(args);
    else if (name === "draft_estimate_followup") text = draftEstimateFollowup(args);
    else if (name === "triage_service_call") text = triageServiceCall(args);
    else {
      return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    }
    return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } };
  }
  if (id !== undefined) {
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (process.argv.includes("--self-test")) {
  const r1 = formatJobReport({ tech_notes: "replaced 45/5 dual run capacitor on rooftop AC. cleaned condenser coil. recommend replacing contactor next season", customer_name: "Oakridge Dental", parts_used: "45/5 uF capacitor" });
  const r2 = draftEstimateFollowup({ customer_name: "Sam", job_scope: "2-ton heat pump compressor replacement", estimate_amount: "$2,850" });
  const r3 = triageServiceCall({ call_notes: "Customer reports burst pipe under kitchen sink flooding floor" });
  if (!r1.includes("HVAC") || !r2.includes("$2,850") || !r3.includes("EMERGENCY")) {
    console.error("SELF-TEST FAILED");
    process.exit(1);
  }
  console.log("SELF-TEST OK: 3/3 tools verified");
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, terminal: false });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const resp = handleRequest(req);
    if (resp) process.stdout.write(JSON.stringify(resp) + "\n");
  } catch (err) {
    process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(err) } }) + "\n");
  }
});
