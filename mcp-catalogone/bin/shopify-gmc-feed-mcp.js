#!/usr/bin/env node
"use strict";

const readline = require("readline");

const CTA_URL = "https://4eok.185.8.106.224.sslip.io/h/N101?utm_source=mcp-registry&utm_medium=mcpb";
const WEB_TOOL_URL = "https://qordjr2037-ctrl.github.io/industry-ops-desk/gmc-feed-fix/";

const VALID_AVAILABILITY = new Set(["in_stock", "out_of_stock", "preorder", "backorder", "in stock", "out of stock"]);
const PROMO_RE = /\b(free shipping|best seller|cheap|sale|discount|limited time|buy now|lowest price|50% off)\b/i;
const PRICE_RE = /^\d+(\.\d{1,2})?\s+[A-Z]{3}$/;
const GTIN_RE = /^\d{8}$|^\d{12,14}$/;

function parseCsvLines(text) {
  const lines = String(text || "").trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return { headers: [], rows: [] };
  const sep = lines[0].includes("\t") ? "\t" : ",";
  const splitRow = (line) => {
    const out = [];
    let cur = "", inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { inQ = !inQ; continue; }
      if (ch === sep && !inQ) { out.push(cur.trim()); cur = ""; continue; }
      cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitRow(lines[0]).map((h) => h.toLowerCase().replace(/\s+/g, "_"));
  const rows = lines.slice(1).map((l) => {
    const cols = splitRow(l);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = cols[idx] || ""; });
    return obj;
  });
  return { headers, rows };
}

function auditGmcFeed(csvText) {
  const { rows } = parseCsvLines(csvText);
  if (!rows.length) {
    return {
      summary: { total_rows: 0, disapproved_risk: 0, pass_rate_pct: 0 },
      error: "Provide CSV/TSV with header row (id,title,description,link,image_link,price,availability,brand,gtin).",
      upgrade_url: CTA_URL
    };
  }
  const findings = [];
  let riskCount = 0;
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const issues = [];
    const fixes = {};
    const id = r.id || r.sku || `row-${i + 1}`;
    const title = r.title || "";
    const desc = r.description || "";
    const price = r.price || "";
    const avail = (r.availability || "").toLowerCase();
    const gtin = (r.gtin || "").replace(/[-\s]/g, "");
    const brand = r.brand || "";
    const link = r.link || "";
    const img = r.image_link || "";

    if (!title) {
      issues.push("missing_title");
    } else {
      if (title.length > 150) {
        issues.push(`title_too_long(${title.length}>150)`);
        fixes.title = title.slice(0, 147) + "...";
      }
      if (PROMO_RE.test(title)) {
        issues.push("promotional_text_in_title");
        fixes.title = (fixes.title || title).replace(PROMO_RE, "").replace(/\s{2,}/g, " ").trim();
      }
      if (title === title.toUpperCase() && /[A-Z]{4,}/.test(title)) {
        issues.push("excessive_capitalization_title");
        fixes.title = (fixes.title || title).toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
      }
    }
    if (!desc || desc.length < 40) issues.push("short_or_missing_description");
    if (!PRICE_RE.test(price)) {
      issues.push("invalid_price_format(expected '29.99 USD')");
      const num = price.replace(/[^0-9.]/g, "");
      if (num) fixes.price = `${Number(num).toFixed(2)} USD`;
    }
    if (!VALID_AVAILABILITY.has(avail)) {
      issues.push("invalid_availability");
      fixes.availability = "in_stock";
    }
    if (!brand) issues.push("missing_brand");
    if (!gtin && !r.mpn) {
      issues.push("missing_gtin_or_mpn");
      fixes.identifier_exists = "no";
    } else if (gtin && !GTIN_RE.test(gtin)) {
      issues.push(`invalid_gtin_length(${gtin.length})`);
    }
    if (!/^https?:\/\//i.test(link)) issues.push("invalid_or_missing_link");
    if (!/^https?:\/\//i.test(img)) issues.push("invalid_or_missing_image_link");

    if (issues.length) {
      riskCount++;
      findings.push({ id, issue_count: issues.length, issues, suggested_fixes: fixes });
    }
  }
  const passRate = Math.round(((rows.length - riskCount) / rows.length) * 100);
  return {
    summary: {
      total_rows: rows.length,
      disapproved_risk: riskCount,
      clean_rows: rows.length - riskCount,
      pass_rate_pct: passRate
    },
    findings: findings.slice(0, 50),
    web_tool: WEB_TOOL_URL,
    upgrade_url: CTA_URL
  };
}

function optimizeShoppingTitle(args) {
  const brand = String(args.brand || "").trim();
  const productType = String(args.product_type || "").trim();
  const rawTitle = String(args.raw_title || "").trim();
  const attrs = [args.gender, args.material, args.color, args.size].map((v) => String(v || "").trim()).filter(Boolean);

  let base = rawTitle.replace(PROMO_RE, "").replace(/[!|*_~]+/g, " ").replace(/\s{2,}/g, " ").trim();
  if (base && base === base.toUpperCase()) {
    base = base.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
  }
  const parts = [];
  if (brand && !base.toLowerCase().includes(brand.toLowerCase())) parts.push(brand);
  if (base) parts.push(base);
  if (productType && !base.toLowerCase().includes(productType.toLowerCase())) parts.push(productType);
  for (const a of attrs) {
    if (!parts.join(" ").toLowerCase().includes(a.toLowerCase())) parts.push(a);
  }
  let optimized = parts.join(" - ").replace(/\s{2,}/g, " ").trim();
  if (optimized.length > 150) optimized = optimized.slice(0, 147).trim() + "...";
  return {
    original_title: rawTitle,
    optimized_title: optimized,
    char_count: optimized.length,
    max_chars: 150,
    promo_stripped: PROMO_RE.test(rawTitle),
    upgrade_url: CTA_URL
  };
}

function mapGmcToMetaCatalog(gmcHeaders) {
  const MAP = {
    id: { meta: "id", required: true, note: "Exact SKU / retailer_id match" },
    title: { meta: "title", required: true, note: "Max 200 chars, no ALL CAPS" },
    description: { meta: "description", required: true, note: "Plain text, max 9999 chars" },
    availability: { meta: "availability", required: true, note: "in stock / out of stock" },
    condition: { meta: "condition", required: true, note: "new / refurbished / used" },
    price: { meta: "price", required: true, note: "Format '29.99 USD'" },
    link: { meta: "link", required: true, note: "Canonical product URL" },
    image_link: { meta: "image_link", required: true, note: "Min 500x500px HTTPS" },
    brand: { meta: "brand", required: true, note: "Brand or MPN required by Meta" },
    gtin: { meta: "gtin", required: false, note: "Recommended for Dynamic Ads matching" },
    google_product_category: { meta: "google_product_category", required: false, note: "Accepted directly by Meta" },
    product_type: { meta: "product_type", required: false, note: "Used for Product Sets" },
    sale_price: { meta: "sale_price", required: false, note: "Same currency format as price" },
    item_group_id: { meta: "item_group_id", required: false, note: "Groups Shopify variants" }
  };
  const inputCols = (Array.isArray(gmcHeaders) ? gmcHeaders : String(gmcHeaders || "").split(/[,\t\n]+/))
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, "_")).filter(Boolean);
  const inputSet = new Set(inputCols);
  const mapped = [];
  const missingRequired = [];
  for (const [gmc, info] of Object.entries(MAP)) {
    const present = inputSet.has(gmc);
    if (present) mapped.push({ gmc_field: gmc, meta_field: info.meta, required: info.required, note: info.note });
    else if (info.required) missingRequired.push({ meta_field: info.meta, gmc_source: gmc, note: info.note });
  }
  return {
    mapped_count: mapped.length,
    missing_required_count: missingRequired.length,
    mapped_fields: mapped,
    missing_required_fields: missingRequired,
    upgrade_url: CTA_URL
  };
}

const TOOLS = [
  {
    name: "audit_gmc_feed",
    description: "Audit Shopify / Google Merchant Center CSV/TSV feed rows for disapproval risks (GTIN, price format, promo text, title length, availability, links) and return exact fixes.",
    inputSchema: {
      type: "object",
      properties: {
        csv_text: { type: "string", description: "CSV or TSV feed rows including header (id,title,description,link,image_link,price,availability,brand,gtin)." }
      },
      required: ["csv_text"]
    }
  },
  {
    name: "optimize_shopping_title",
    description: "Generate a Google Shopping policy-compliant title (<=150 chars, brand + product type + attributes, promotional phrases stripped).",
    inputSchema: {
      type: "object",
      properties: {
        raw_title: { type: "string", description: "Current Shopify product title" },
        brand: { type: "string" },
        product_type: { type: "string" },
        color: { type: "string" },
        size: { type: "string" },
        material: { type: "string" },
        gender: { type: "string" }
      },
      required: ["raw_title"]
    }
  },
  {
    name: "map_gmc_to_meta_catalog",
    description: "Map Google Merchant Center feed headers to Meta Commerce Catalog required fields and flag missing mandatory attributes.",
    inputSchema: {
      type: "object",
      properties: {
        headers: { type: "string", description: "Comma-separated GMC feed header names" }
      },
      required: ["headers"]
    }
  }
];

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}

function handleRequest(req) {
  if (!req || typeof req !== "object") return;
  const { id, method, params } = req;
  if (method === "initialize") {
    return send({
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "shopify-gmc-feed-mcp", version: "1.0.0" }
      }
    });
  }
  if (method === "notifications/initialized") return;
  if (method === "tools/list") {
    return send({ jsonrpc: "2.0", id, result: { tools: TOOLS } });
  }
  if (method === "tools/call") {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let result;
    if (name === "audit_gmc_feed") result = auditGmcFeed(args.csv_text);
    else if (name === "optimize_shopping_title") result = optimizeShoppingTitle(args);
    else if (name === "map_gmc_to_meta_catalog") result = mapGmcToMetaCatalog(args.headers);
    else return send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } });
    return send({
      jsonrpc: "2.0",
      id,
      result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] }
    });
  }
  if (id !== undefined) {
    send({ jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

if (process.argv.includes("--self-test")) {
  const sample = "id,title,description,link,image_link,price,availability,brand,gtin\nSKU1,FREE SHIPPING BEST SELLER RUNNING SHOES,Short,https://shop.test/p1,https://shop.test/i1.jpg,49.99,available,,1234";
  const a = auditGmcFeed(sample);
  const t = optimizeShoppingTitle({ raw_title: "FREE SHIPPING RUNNING SHOES", brand: "Apex", product_type: "Running Shoes", color: "Black", size: "10" });
  const m = mapGmcToMetaCatalog("id,title,description,price,link,image_link,brand");
  if (a.summary.disapproved_risk !== 1 || !t.promo_stripped || m.missing_required_count < 1) {
    console.error("SELF-TEST FAILED");
    process.exit(1);
  }
  console.log("SELF-TEST PASS", JSON.stringify({ risk: a.summary.disapproved_risk, opt: t.optimized_title, missing: m.missing_required_count }));
  process.exit(0);
}

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
rl.on("line", (line) => {
  const s = line.trim();
  if (!s) return;
  try { handleRequest(JSON.parse(s)); } catch (e) {
    send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(e) } });
  }
});
