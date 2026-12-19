#!/usr/bin/env node
"use strict";

const readline = require("readline");

const CTA_URL = "https://4eok.185.8.106.224.sslip.io/h/O112?utm_source=mcp-registry&utm_medium=mcpb";

const TOOLS = [
  {
    name: "score_booking_call",
    description:
      "Score a home-service (HVAC, plumbing, electrical) inbound booking call transcript on a 5-point CSR scorecard with quoted evidence sentences, BOOKED vs LOST status, and lost-call reason.",
    inputSchema: {
      type: "object",
      properties: {
        transcript: { type: "string", description: "Call transcript or CSR/customer dialogue text." },
        csr_name: { type: "string", description: "CSR / dispatcher name (optional)." },
        trade: { type: "string", description: "Trade: hvac, plumbing, electrical, general (optional)." }
      },
      required: ["transcript"]
    }
  },
  {
    name: "generate_csr_coaching_card",
    description:
      "Generate a concise CSR coaching card from a booking call transcript: 2 strengths, 2 misses, and 1 verbatim phrase to practice on the next call.",
    inputSchema: {
      type: "object",
      properties: {
        transcript: { type: "string", description: "Call transcript text." },
        csr_name: { type: "string", description: "CSR name (optional)." }
      },
      required: ["transcript"]
    }
  },
  {
    name: "audit_lost_call_reasons",
    description:
      "Classify a batch of unbooked home-service call summaries into lost-booking drivers (price, availability, decision-maker, callback) and generate recovery callback scripts.",
    inputSchema: {
      type: "object",
      properties: {
        calls_text: { type: "string", description: "One call summary per line." }
      },
      required: ["calls_text"]
    }
  }
];

function splitSentences(text) {
  return String(text || "")
    .split(/(?<=[.!?])\s+|\r?\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 3);
}

function findQuote(sentences, regex) {
  for (const s of sentences) {
    if (regex.test(s)) return s;
  }
  return null;
}

function evaluateCall(transcript) {
  const sents = splitSentences(transcript);
  const checks = [
    {
      name: "1. Warm Branded Greeting",
      re: /(thank you for calling|thanks for calling|this is|my name is|how can i help|how may i help)/i,
      tip: "Thank you for calling [Company], this is [Name] — how can I help get your home comfortable today?"
    },
    {
      name: "2. Issue & Urgency Discovery",
      re: /(what seems to be|tell me what|how long|leaking|not cooling|no heat|emergency|age of|symptom|address|zip)/i,
      tip: "How long has it been acting up, and is there any active leak or safety concern right now?"
    },
    {
      name: "3. Dispatch Fee & Value Framing",
      re: /(dispatch|diagnostic|service call|waived|credited|upfront|flat rate|licensed|estimate|fee)/i,
      tip: "Our licensed tech comes out for a $79 diagnostic, gives you an upfront price before any work, and credits the fee toward the repair."
    },
    {
      name: "4. Direct Appointment Close",
      re: /(book|schedule|window|between \d|tomorrow|today at|slot|send a tech|get someone out|confirm your address)/i,
      tip: "I have a technician open between 1 and 3 PM today or 8 and 10 AM tomorrow — which window works better for you?"
    },
    {
      name: "5. Confirmation & Expectation Setting",
      re: /(call ahead|on the way|confirm|phone number|email|see you|all set|booked|arrival alert)/i,
      tip: "You're all set — we'll call ahead with the technician's ETA 30 minutes before arrival."
    }
  ];

  const results = checks.map((c) => {
    const q = findQuote(sents, c.re);
    return { name: c.name, pass: Boolean(q), quote: q, tip: c.tip };
  });

  const low = transcript.toLowerCase();
  const booked = /(booked|book you|scheduled|see you|all set|confirmed|put you down|window works|tomorrow at|today at|between \d+ and \d+)/i.test(low) &&
    !/(call you back|think about it|too expensive|just shopping|never mind|cancel)/i.test(low);

  let lostReason = "None (Booked)";
  if (!booked) {
    if (/(expensive|too much|price|cheaper|shop around|quote over the phone)/i.test(low)) lostReason = "Price / Dispatch Fee Objection";
    else if (/(too late|next week|no availability|full|today only|sooner)/i.test(low)) lostReason = "No Same-Day / Urgent Slot";
    else if (/(spouse|husband|wife|landlord|ask my|think about it|call you back)/i.test(low)) lostReason = "Unclosed Deferral / Decision-Maker";
    else lostReason = "No Direct Booking Ask";
  }

  const score = results.filter((r) => r.pass).length;
  return { score, total: results.length, booked, lostReason, results };
}

function scoreBookingCall(args) {
  const transcript = String(args.transcript || "").trim();
  const csr = String(args.csr_name || "CSR").trim();
  const trade = String(args.trade || "Home Service").trim().toUpperCase();
  const ev = evaluateCall(transcript);

  const lines = [
    `# CallScore QA — Booking Call Scorecard`,
    `**CSR:** ${csr} | **Trade:** ${trade} | **Score:** ${ev.score}/${ev.total} | **Outcome:** ${ev.booked ? "BOOKED" : "LOST"}`,
    ...(!ev.booked ? [`**Lost Reason:** ${ev.lostReason}`] : []),
    "",
    "## Criteria & Evidence",
    ...ev.results.map((r) =>
      r.pass
        ? `- [PASS] **${r.name}** — Evidence: "${r.quote.slice(0, 140)}"`
        : `- [MISS] **${r.name}** — No evidence found in transcript`
    ),
    "",
    "---",
    `Score 100% of HVAC/plumbing booking calls & coach CSRs automatically with CallScore QA: ${CTA_URL}`
  ];
  return lines.join("\n");
}

function generateCsrCoachingCard(args) {
  const transcript = String(args.transcript || "").trim();
  const csr = String(args.csr_name || "CSR").trim();
  const ev = evaluateCall(transcript);
  const strengths = ev.results.filter((r) => r.pass).slice(0, 2);
  const misses = ev.results.filter((r) => !r.pass).slice(0, 2);
  const practiceLine = (misses[0] && misses[0].tip) || "I have an opening today between 2 and 4 PM — shall I lock that in for you?";

  return [
    `# CSR Coaching Card — ${csr}`,
    `**Score:** ${ev.score}/${ev.total} | **Outcome:** ${ev.booked ? "BOOKED" : "LOST (" + ev.lostReason + ")"}`,
    "",
    "## Two Strengths",
    ...(strengths.length
      ? strengths.map((s) => `- **${s.name}**: "${s.quote.slice(0, 120)}"`)
      : ["- Engaged the caller; build momentum with a branded greeting and structured discovery."]),
    "",
    "## Two Misses to Fix",
    ...(misses.length
      ? misses.map((m) => `- **${m.name}**: Missed during call — adds friction before booking.`)
      : ["- All 5 core booking steps hit; keep confirming arrival alerts."]),
    "",
    "## One Line to Practice Next Call",
    `> "${practiceLine}"`,
    "",
    "---",
    `Automate daily CSR coaching cards & call-center booking QA with CallScore QA: ${CTA_URL}`
  ].join("\n");
}

function auditLostCallReasons(args) {
  const rows = String(args.calls_text || "")
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);

  const buckets = {
    "Price / Dispatch Fee": [],
    "Availability / Same-Day Slot": [],
    "Deferral / Check with Spouse": [],
    "Other / Unclosed": []
  };

  for (const row of rows) {
    const low = row.toLowerCase();
    if (/(price|fee|expensive|cost|quote|cheap)/.test(low)) buckets["Price / Dispatch Fee"].push(row);
    else if (/(slot|avail|today|tomorrow|wait|booked out|schedule)/.test(low)) buckets["Availability / Same-Day Slot"].push(row);
    else if (/(spouse|husband|wife|think|call back|landlord|manager)/.test(low)) buckets["Deferral / Check with Spouse"].push(row);
    else buckets["Other / Unclosed"].push(row);
  }

  const lines = [
    `# Lost Booking Call Audit (${rows.length} calls)`,
    "",
    ...Object.entries(buckets).map(([k, v]) => `- **${k}:** ${v.length} call(s)`),
    "",
    "## Immediate Recovery Callback Script",
    `- Price objection: "Hi [Name], we can apply our diagnostic fee directly toward the repair and give you an upfront written option before starting."`,
    `- Availability miss: "Hi [Name], a tech just wrapped early nearby — we can squeeze you into a 2-hour window today if you still need help."`,
    "",
    "---",
    `Recover lost home-service bookings automatically with CallScore QA: ${CTA_URL}`
  ];
  return lines.join("\n");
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
        serverInfo: { name: "call-center-qa-mcp", version: "1.0.0" }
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
    if (name === "score_booking_call") text = scoreBookingCall(args);
    else if (name === "generate_csr_coaching_card") text = generateCsrCoachingCard(args);
    else if (name === "audit_lost_call_reasons") text = auditLostCallReasons(args);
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
  const r1 = scoreBookingCall({
    csr_name: "Maya",
    trade: "hvac",
    transcript: "Thank you for calling Summit Air, this is Maya. Customer: My AC is not cooling. Maya: Our diagnostic fee is $79 and waived with repair. Let's book you between 2 and 4 PM today. We will call ahead when the tech is on the way."
  });
  const r2 = generateCsrCoachingCard({
    csr_name: "Derek",
    transcript: "Hello? Customer: How much to fix a leaking pipe? Derek: $99 service call. Customer: Too expensive, I will call you back."
  });
  const r3 = auditLostCallReasons({
    calls_text: "Caller said $89 dispatch fee too expensive\nNeeded same-day slot before 5pm\nWants to check with husband"
  });
  if (!r1.includes("5/5") || !r1.includes("BOOKED") || !r2.includes("LOST") || !r3.includes("3 calls")) {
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
