# DocEntry — Purchase Order to QuickBooks Estimate MCP (`po-entry-quickbooks-mcp`)

Zero-dependency, 100% offline MCP server for wholesale & distribution back-office teams converting customer purchase orders into QuickBooks Online estimates.

## Tools
1. `parse_purchase_order` — Extracts customer, PO number, ship date, and line items from pasted email/PDF/CSV text.
2. `validate_po_line_items` — Checks `qty * unit_price` arithmetic, duplicate POs/SKUs, and unit-price variances against your reference price list.
3. `format_quickbooks_estimate_csv` — Outputs QuickBooks Online Estimate import CSV rows plus a ready-to-send customer acknowledgement email draft.

## Install (Claude Desktop `.mcpb` one-click bundle)
Download `po-entry-quickbooks-mcp-1.0.0.mcpb` from [GitHub Releases](https://github.com/qordjr2037-ctrl/industry-ops-desk/releases/tag/po-entry-quickbooks-mcp-v1.0.0) and open it in Claude Desktop.

## Full Hosted Automation
Need automatic email/PDF ingestion straight into QuickBooks Online? Try [DocEntry (first job free)](https://4eok.185.8.106.224.sslip.io/h/K103?utm_source=github&utm_medium=readme).
