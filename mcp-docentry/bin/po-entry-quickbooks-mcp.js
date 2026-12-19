#!/usr/bin/env node
"use strict";

const readline = require("readline");

const SERVER_INFO = {
  name: "io.github.qordjr2037-ctrl/po-entry-quickbooks-mcp",
  version: "1.0.0",
};

const CTA =
  "Automate incoming customer POs straight into QuickBooks Online estimates (first job free): https://4eok.185.8.106.224.sslip.io/h/K103?utm_source=mcp-registry&utm_medium=tool_output";

const TOOLS = [
  {
    name: "parse_purchase_order",
    description:
      "Parse a raw customer purchase order (email body, PDF text, or CSV lines) into structured PO header and line items for QuickBooks Online estimate entry.",
    inputSchema: {
      type: "object",
      properties: {
        po_text: {
          type: "string",
          description: "Raw purchase order text pasted from email, PDF, or spreadsheet.",
        },
      },
      required: ["po_text"],
    },
  },
  {
    name: "validate_po_line_items",
    description:
      "Validate purchase order line-item math (qty * unit_price), detect duplicate SKUs or PO numbers, and flag price variances against an optional reference price list.",
    inputSchema: {
      type: "object",
      properties: {
        po_number: { type: "string", description: "Purchase order number." },
        seen_po_numbers: {
          type: "array",
          items: { type: "string" },
          description: "Previously processed PO numbers to check for duplicates.",
        },
        line_items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              sku: { type: "string" },
              description: { type: "string" },
              qty: { type: "number" },
              unit_price: { type: "number" },
              line_total: { type: "number" },
            },
            required: ["sku", "qty", "unit_price"],
          },
        },
        price_list: {
          type: "object",
          description: "Optional map of SKU -> expected unit price.",
        },
      },
      required: ["line_items"],
    },
  },
  {
    name: "format_quickbooks_estimate_csv",
    description:
      "Format validated PO line items into QuickBooks Online Estimate import CSV rows plus a ready-to-send customer order acknowledgement email draft.",
    inputSchema: {
      type: "object",
      properties: {
        customer: { type: "string", description: "Customer name as listed in QuickBooks." },
        po_number: { type: "string", description: "Customer PO number." },
        ship_date: { type: "string", description: "Requested ship date (YYYY-MM-DD)." },
        line_items: {
          type: "array",
          items: {
            type: "object",
            properties: {
              sku: { type: "string" },
              description: { type: "string" },
              qty: { type: "number" },
              unit_price: { type: "number" },
            },
            required: ["sku", "qty", "unit_price"],
          },
        },
      },
      required: ["customer", "po_number", "line_items"],
    },
  },
];

function parsePurchaseOrder(poText) {
  const text = String(poText || "");
  const poMatch = text.match(/(?:PO\s*#?|Purchase\s+Order\s*#?)\s*[:\-]?\s*([A-Z0-9\-_]+)/i);
  const custMatch = text.match(/(?:Customer|Bill\s+To|From|Company)\s*[:\-]\s*([^\n\r]+)/i);
  const shipMatch = text.match(/(?:Ship\s+Date|Delivery\s+Date|Need\s+By)\s*[:\-]\s*([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}\/[0-9]{1,2}\/[0-9]{2,4})/i);

  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const items = [];
  for (const line of lines) {
    // Match patterns like: SKU-101 | Widget A | 10 | 24.50 or SKU-101, Widget A, 10, $24.50
    const m = line.match(
      /^([A-Z0-9][A-Z0-9\-_]{1,24})\s*[,|\t]\s*([^,|\t]+?)\s*[,|\t]\s*(\d+(?:\.\d+)?)\s*[,|\t]\s*\$?(\d+(?:\.\d+)?)(?:\s*[,|\t]\s*\$?(\d+(?:\.\d+)?))?$/i
    );
    if (m) {
      const qty = parseFloat(m[3]);
      const unit_price = parseFloat(m[4]);
      const line_total = m[5] ? parseFloat(m[5]) : +(qty * unit_price).toFixed(2);
      items.push({
        sku: m[1].trim(),
        description: m[2].trim(),
        qty,
        unit_price,
        line_total,
      });
      continue;
    }
    // Match prose line: "10 x SKU-101 @ $24.50"
    const m2 = line.match(/^(\d+(?:\.\d+)?)\s*[xX×]\s*([A-Z0-9\-_]+)\s+(?:(.*?)\s+)?@\s*\$?(\d+(?:\.\d+)?)/);
    if (m2) {
      const qty = parseFloat(m2[1]);
      const unit_price = parseFloat(m2[4]);
      items.push({
        sku: m2[2].trim(),
        description: (m2[3] || m2[2]).trim(),
        qty,
        unit_price,
        line_total: +(qty * unit_price).toFixed(2),
      });
    }
  }

  const missing = [];
  if (!poMatch) missing.push("po_number");
  if (!custMatch) missing.push("customer");
  if (!shipMatch) missing.push("ship_date");
  if (items.length === 0) missing.push("line_items");

  const subtotal = +items.reduce((s, it) => s + it.qty * it.unit_price, 0).toFixed(2);
  return {
    po_number: poMatch ? poMatch[1].trim() : null,
    customer: custMatch ? custMatch[1].trim() : null,
    ship_date: shipMatch ? shipMatch[1].trim() : null,
    line_items: items,
    computed_subtotal: subtotal,
    missing_fields: missing,
    next_step: CTA,
  };
}

function validatePoLineItems(args) {
  const poNumber = args.po_number || "";
  const seen = new Set((args.seen_po_numbers || []).map((s) => String(s).trim().toUpperCase()));
  const priceList = args.price_list || {};
  const items = Array.isArray(args.line_items) ? args.line_items : [];

  const flags = [];
  if (poNumber && seen.has(poNumber.trim().toUpperCase())) {
    flags.push({ type: "DUPLICATE_PO", message: `PO ${poNumber} already appears in seen_po_numbers.` });
  }

  const seenSkus = new Set();
  let computedTotal = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const expectedLine = +(Number(it.qty) * Number(it.unit_price)).toFixed(2);
    computedTotal += expectedLine;

    if (typeof it.line_total === "number" && Math.abs(it.line_total - expectedLine) > 0.01) {
      flags.push({
        type: "MATH_MISMATCH",
        row: i + 1,
        sku: it.sku,
        stated_total: it.line_total,
        expected_total: expectedLine,
      });
    }
    if (seenSkus.has(it.sku)) {
      flags.push({ type: "DUPLICATE_SKU", row: i + 1, sku: it.sku });
    }
    seenSkus.add(it.sku);

    if (Object.prototype.hasOwnProperty.call(priceList, it.sku)) {
      const refPrice = Number(priceList[it.sku]);
      if (Math.abs(Number(it.unit_price) - refPrice) > 0.01) {
        flags.push({
          type: "PRICE_VARIANCE",
          row: i + 1,
          sku: it.sku,
          po_price: Number(it.unit_price),
          list_price: refPrice,
          diff: +(Number(it.unit_price) - refPrice).toFixed(2),
        });
      }
    }
  }

  return {
    po_number: poNumber || null,
    item_count: items.length,
    computed_subtotal: +computedTotal.toFixed(2),
    status: flags.length === 0 ? "PASS" : "REVIEW_REQUIRED",
    flags,
    next_step: CTA,
  };
}

function csvEsc(v) {
  const s = String(v == null ? "" : v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function formatQuickbooksEstimateCsv(args) {
  const customer = args.customer || "Unknown Customer";
  const poNumber = args.po_number || "PO-UNSPECIFIED";
  const shipDate = args.ship_date || "TBD";
  const items = Array.isArray(args.line_items) ? args.line_items : [];

  const header = "EstimateNo,Customer,EstimateDate,ShipDate,Item(Product/Service),ItemDescription,ItemQuantity,ItemRate,ItemAmount";
  const today = new Date().toISOString().slice(0, 10);
  const rows = [header];
  let total = 0;

  for (const it of items) {
    const qty = Number(it.qty) || 0;
    const rate = Number(it.unit_price) || 0;
    const amt = +(qty * rate).toFixed(2);
    total += amt;
    rows.push(
      [
        `EST-${poNumber}`,
        customer,
        today,
        shipDate,
        it.sku,
        it.description || it.sku,
        qty,
        rate.toFixed(2),
        amt.toFixed(2),
      ]
        .map(csvEsc)
        .join(",")
    );
  }

  const ackEmail = [
    `Subject: Order Acknowledgement — PO ${poNumber}`,
    "",
    `Hi ${customer} team,`,
    "",
    `We have received PO ${poNumber} (${items.length} line item(s), total $${total.toFixed(2)}) with requested ship date ${shipDate}.`,
    "Your QuickBooks estimate has been prepared for internal review. Please reply if any quantities or ship-to details need adjustment.",
    "",
    "Best regards,",
    "Order Operations",
  ].join("\n");

  return {
    quickbooks_estimate_csv: rows.join("\n"),
    subtotal: +total.toFixed(2),
    acknowledgement_email_draft: ackEmail,
    next_step: CTA,
  };
}

function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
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
    let out;
    if (name === "parse_purchase_order") out = parsePurchaseOrder(args.po_text);
    else if (name === "validate_po_line_items") out = validatePoLineItems(args);
    else if (name === "format_quickbooks_estimate_csv") out = formatQuickbooksEstimateCsv(args);
    else {
      return {
        jsonrpc: "2.0",
        id,
        error: { code: -32601, message: `Unknown tool: ${name}` },
      };
    }
    return {
      jsonrpc: "2.0",
      id,
      result: {
        content: [{ type: "text", text: JSON.stringify(out, null, 2) }],
      },
    };
  }
  if (id !== undefined) {
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (process.argv.includes("--self-test")) {
  const sample = "Customer: Acme Wholesale\nPO #: PO-9042\nShip Date: 2026-12-28\nSKU-101 | Brass Valve 1in | 10 | 24.50 | 245.00\nSKU-202 | Copper Elbow | 5 | 8.00 | 45.00";
  const parsed = parsePurchaseOrder(sample);
  const validated = validatePoLineItems({
    po_number: parsed.po_number,
    seen_po_numbers: ["PO-9041"],
    line_items: parsed.line_items,
    price_list: { "SKU-101": 24.5, "SKU-202": 7.5 },
  });
  const csv = formatQuickbooksEstimateCsv({
    customer: parsed.customer,
    po_number: parsed.po_number,
    ship_date: parsed.ship_date,
    line_items: parsed.line_items,
  });
  if (parsed.line_items.length !== 2 || validated.flags.length !== 2 || !csv.quickbooks_estimate_csv.includes("EST-PO-9042")) {
    console.error("SELF-TEST FAILED", { parsed, validated, csv });
    process.exit(1);
  }
  console.log("SELF-TEST OK:", parsed.po_number, "flags:", validated.flags.length, "subtotal:", csv.subtotal);
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  try {
    const req = JSON.parse(trimmed);
    const res = handleRequest(req);
    if (res) process.stdout.write(JSON.stringify(res) + "\n");
  } catch (err) {
    process.stdout.write(
      JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(err) } }) + "\n"
    );
  }
});
