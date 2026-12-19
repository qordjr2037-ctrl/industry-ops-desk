#!/usr/bin/env node
"use strict";

const readline = require("readline");

const CTA_URL = "https://4eok.185.8.106.224.sslip.io/h/K114?utm_source=mcp-registry&utm_medium=mcpb";

const TOOLS = [
  {
    name: "audit_sku_catalog",
    description:
      "Audit Shopify/WooCommerce product SKU lines or CSV rows for missing attributes (GTIN/SKU, title length, price, brand, category, description, image URL) and compute a catalog readiness score.",
    inputSchema: {
      type: "object",
      properties: {
        catalog_text: {
          type: "string",
          description: "CSV or tab-separated product rows (header + rows: sku,title,brand,category,price,description,image_url,gtin)."
        },
        channel: {
          type: "string",
          description: "Target channel: shopify, amazon, google_shopping, woocommerce (optional, default shopify)."
        }
      },
      required: ["catalog_text"]
    }
  },
  {
    name: "check_channel_readiness",
    description:
      "Check a single product listing against Shopify, Amazon, and Google Shopping attribute & policy gates (title length, bullet/description depth, GTIN/MPN, price, category taxonomy).",
    inputSchema: {
      type: "object",
      properties: {
        title: { type: "string", description: "Product title." },
        description: { type: "string", description: "Product description." },
        sku: { type: "string", description: "SKU code." },
        brand: { type: "string", description: "Brand name (optional)." },
        gtin: { type: "string", description: "GTIN/UPC/EAN barcode (optional)." },
        price: { type: "string", description: "Price string or number (optional)." },
        category: { type: "string", description: "Product category/taxonomy (optional)." }
      },
      required: ["title"]
    }
  },
  {
    name: "generate_seo_product_copy",
    description:
      "Normalize raw supplier specs into an SEO-ready e-commerce product title, 5 scannable feature bullets, and a meta description.",
    inputSchema: {
      type: "object",
      properties: {
        raw_spec: { type: "string", description: "Raw supplier product name and specs." },
        brand: { type: "string", description: "Brand name (optional)." },
        category: { type: "string", description: "Category (optional)." }
      },
      required: ["raw_spec"]
    }
  }
];

function parseRows(text) {
  const lines = String(text || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { headers: [], rows: [] };
  const sep = lines[0].includes("\t") ? "\t" : ",";
  const headers = lines[0].split(sep).map((h) => h.trim().toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const vals = lines[i].split(sep).map((v) => v.trim());
    const obj = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] || "";
    });
    rows.push(obj);
  }
  return { headers, rows };
}

function auditSkuCatalog(args) {
  const channel = String(args.channel || "shopify").toLowerCase();
  const { rows } = parseRows(args.catalog_text);
  if (rows.length === 0) {
    return `No product rows found. Provide a CSV header (sku,title,brand,category,price,description,image_url,gtin) and at least one SKU row.\n\nAutomate bulk catalog enrichment & channel readiness with Catalogist: ${CTA_URL}`;
  }

  const requiredFields =
    channel === "google_shopping"
      ? ["sku", "title", "brand", "price", "description", "image_url", "gtin"]
      : channel === "amazon"
      ? ["sku", "title", "brand", "category", "price", "description", "gtin"]
      : ["sku", "title", "category", "price", "description", "image_url"];

  let totalChecks = 0;
  let passedChecks = 0;
  const fieldMisses = {};
  const skuIssues = [];

  for (const row of rows) {
    const sku = row.sku || "(missing-sku)";
    const missing = [];
    for (const f of requiredFields) {
      totalChecks++;
      const val = (row[f] || "").trim();
      if (!val) {
        missing.push(f);
        fieldMisses[f] = (fieldMisses[f] || 0) + 1;
      } else {
        passedChecks++;
      }
    }
    const titleLen = (row.title || "").length;
    if (titleLen > 0 && (titleLen < 20 || titleLen > 150)) {
      missing.push(`title_len(${titleLen})`);
    }
    if (missing.length > 0) {
      skuIssues.push(`- **${sku}**: missing/invalid ${missing.join(", ")}`);
    }
  }

  const scorePct = totalChecks ? Math.round((passedChecks / totalChecks) * 100) : 0;
  const missSummary = Object.entries(fieldMisses)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => `- \`${k}\`: missing in ${v}/${rows.length} SKUs`);

  return [
    `# Catalogist — E-commerce SKU Catalog Audit`,
    `**Channel:** ${channel.toUpperCase()} | **SKUs Audited:** ${rows.length} | **Readiness Score:** ${scorePct}% (${passedChecks}/${totalChecks} fields)`,
    "",
    "## Top Missing Attributes",
    ...(missSummary.length ? missSummary : ["- None — all required attributes populated."]),
    "",
    "## Flagged SKUs",
    ...(skuIssues.length ? skuIssues.slice(0, 15) : ["- All SKUs passed required attribute checks."]),
    "",
    "---",
    `Auto-enrich 5,000+ SKUs, fix missing attributes & sync directly to Shopify with Catalogist: ${CTA_URL}`
  ].join("\n");
}

function checkChannelReadiness(args) {
  const title = String(args.title || "").trim();
  const desc = String(args.description || "").trim();
  const sku = String(args.sku || "").trim();
  const brand = String(args.brand || "").trim();
  const gtin = String(args.gtin || "").trim();
  const price = String(args.price || "").trim();
  const category = String(args.category || "").trim();

  const checks = [
    { name: "Title Length (25-120 chars)", pass: title.length >= 25 && title.length <= 120, note: `${title.length} chars` },
    { name: "Description Depth (>=80 chars)", pass: desc.length >= 80, note: `${desc.length} chars` },
    { name: "SKU Present", pass: sku.length >= 2, note: sku || "missing" },
    { name: "Brand Attribute", pass: brand.length >= 2, note: brand || "missing" },
    { name: "GTIN / UPC / EAN (8-14 digits)", pass: /^\d{8,14}$/.test(gtin), note: gtin || "missing" },
    { name: "Valid Price", pass: /^\$?\d+(\.\d{1,2})?$/.test(price), note: price || "missing" },
    { name: "Category Taxonomy", pass: category.length >= 3, note: category || "missing" }
  ];

  const passCount = checks.filter((c) => c.pass).length;
  const shopifyReady = checks[0].pass && checks[1].pass && checks[2].pass && checks[5].pass;
  const googleReady = shopifyReady && checks[3].pass && checks[4].pass;

  return [
    `# Product Channel Readiness Report`,
    `**Title:** ${title || "(empty)"} | **Score:** ${passCount}/${checks.length}`,
    `**Shopify:** ${shopifyReady ? "READY" : "NEEDS FIX"} | **Google Shopping / Amazon:** ${googleReady ? "READY" : "NEEDS FIX"}`,
    "",
    "## Gate Checks",
    ...checks.map((c) => `- [${c.pass ? "PASS" : "MISS"}] **${c.name}** (${c.note})`),
    "",
    "---",
    `Run automated PIM attribute validation & bulk AI enrichment with Catalogist: ${CTA_URL}`
  ].join("\n");
}

function generateSeoProductCopy(args) {
  const raw = String(args.raw_spec || "").trim();
  const brand = String(args.brand || "").trim();
  const category = String(args.category || "E-commerce Product").trim();
  const tokens = raw
    .split(/[,;|/\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const core = tokens[0] || raw.slice(0, 60);
  const seoTitle = [brand, core, category !== "E-commerce Product" ? category : ""]
    .filter(Boolean)
    .join(" — ")
    .slice(0, 110);
  const bullets = (tokens.length > 1 ? tokens.slice(1, 6) : [core, "Verified SKU attribute structure", "Ready for Shopify & Google Shopping feeds"]).map(
    (t) => `- ${t.charAt(0).toUpperCase() + t.slice(1)}`
  );
  const meta = `Shop ${seoTitle}. Clean specs, fast shipping, and verified product details for ${category}.`.slice(0, 155);

  return [
    `# SEO Product Copy Draft`,
    `**Recommended Title (${seoTitle.length} chars):** ${seoTitle}`,
    "",
    "## Feature Bullets",
    ...bullets,
    "",
    `## Meta Description (${meta.length} chars)`,
    meta,
    "",
    "---",
    `Generate & sync SEO product copy across thousands of SKUs with Catalogist: ${CTA_URL}`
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
        serverInfo: { name: "ecommerce-sku-audit-mcp", version: "1.0.0" }
      }
    };
  }
  if (method === "notifications/initialized") return null;
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: TOOLS } };
  }
  if (method === "tools/call") {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let text = "";
    if (name === "audit_sku_catalog") text = auditSkuCatalog(args);
    else if (name === "check_channel_readiness") text = checkChannelReadiness(args);
    else if (name === "generate_seo_product_copy") text = generateSeoProductCopy(args);
    else return { jsonrpc: "2.0", id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text }] } };
  }
  if (id !== undefined) {
    return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
  return null;
}

if (process.argv.includes("--self-test")) {
  const r1 = auditSkuCatalog({
    channel: "google_shopping",
    catalog_text: "sku,title,brand,category,price,description,image_url,gtin\nSKU-01,Merino Wool Crewneck Sweater Navy,NorthLoom,Apparel,89.00,Soft breathable merino wool crewneck sweater for year-round wear in navy blue.,https://img.example/1.jpg,012345678905\nSKU-02,Short,,Apparel,49.00,,,\n"
  });
  const r2 = checkChannelReadiness({
    title: "Merino Wool Crewneck Sweater - Navy",
    description: "Breathable 100% Australian merino wool sweater with reinforced seams and machine-washable finish.",
    sku: "SKU-01",
    brand: "NorthLoom",
    gtin: "012345678905",
    price: "89.00",
    category: "Apparel > Sweaters"
  });
  const r3 = generateSeoProductCopy({
    raw_spec: "Merino Wool Crewneck Sweater, 100% Merino, Machine Washable, Navy Blue, Sizes S-XXL",
    brand: "NorthLoom",
    category: "Men's Knitwear"
  });
  if (!r1.includes("SKUs Audited:** 2") || !r2.includes("7/7") || !r3.includes("NorthLoom")) {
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
