# GrantWrite — Nonprofit Grant Writing & RFP Checklist MCP

Zero-dependency, 100% offline **Model Context Protocol (MCP)** server for nonprofit development teams and grant writers.

## Tools

1. **`extract_rfp_checklist`** — Parses foundation RFP / NOFO guidelines into deadlines, award ranges, word/page limits, and required attachments (501(c)(3) letter, Form 990, board list, budget, logic model).
2. **`draft_letter_of_inquiry`** — Builds a structured 1-page Letter of Inquiry (LOI) scaffold using only your verified organization facts and outcomes (no fabricated metrics).
3. **`check_grant_budget_narrative`** — Validates direct vs. indirect/overhead totals against a funder's indirect cap (default 10% de minimis) and outputs a budget narrative draft.

## Install

- **Claude Desktop (`.mcpb` one-click bundle):** Download `grant-writing-checklist-mcp-1.0.0.mcpb` from [GitHub Releases](https://github.com/qordjr2037-ctrl/industry-ops-desk/releases/tag/grant-writing-checklist-mcp-v1.0.0) and double-click to install.
- **Claude Code / Cursor / Windsurf:**
  ```bash
  node bin/grant-writing-checklist-mcp.js
  ```

## Full Grant Workflow

Need full section-by-section proposal drafts, reusable org fact banks, and Bloomerang donor follow-ups? Try [GrantWrite](https://4eok.185.8.106.224.sslip.io/h/N109?utm_source=mcp-registry&utm_medium=readme) (first job free).
