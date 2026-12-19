# CatalogOne — Shopify Google Merchant Center Feed Fix MCP (`shopify-gmc-feed-mcp`)

Zero-dependency local MCP server for Shopify merchants and e-commerce agencies to catch Google Merchant Center (GMC) disapprovals before upload, rewrite Shopping titles, and map feeds to Meta Commerce Catalog.

- **Free Web Tool (browser-offline, shareable `#r=` link):** https://qordjr2037-ctrl.github.io/industry-ops-desk/gmc-feed-fix/
- **Full Managed Feed Fixes (CatalogOne):** https://4eok.185.8.106.224.sslip.io/h/N101?utm_source=github&utm_medium=readme

## Tools
1. `audit_gmc_feed` — Flags missing GTIN/MPN, invalid price currency format, promotional text in titles, over-150-char titles, non-standard availability, and missing URLs with corrected values.
2. `optimize_shopping_title` — Builds Google Shopping compliant titles (`Brand - Product - Type - Attributes`, `<=150` chars, promo stripped).
3. `map_gmc_to_meta_catalog` — Maps GMC headers to Meta Commerce Catalog fields and reports missing mandatory fields.

## Quick Run
```bash
node bin/shopify-gmc-feed-mcp.js --self-test
```
