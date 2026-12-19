# FranOps — Restaurant Opening/Closing Checklists, Temp Audits & Training MCP

Zero-dependency MCP server for independent restaurants and Square for Restaurants operators: bilingual (English + Spanish) opening/mid-shift/closing checklists, equipment temperature log audits with corrective actions, and role-based onboarding quizzes.

- **Free Browser Checklist & Temp Audit Builder (100% client-side + `#r=` share link):** https://qordjr2037-ctrl.github.io/industry-ops-desk/restaurant-ops-checklist/
- **Automated Square POS Checklists, QR Links & Bilingual Training ($149/mo):** https://4eok.185.8.106.224.sslip.io/h/N107?utm_source=github&utm_medium=readme

## Tools
1. `build_shift_checklist` — Opening/mid-shift/closing duties for line cook, server, or shift lead (EN + ES).
2. `audit_temp_and_prep_compliance` — Cooler (<=41°F), freezer (<=0°F), hot-hold (>=135°F) audit + owner alert draft.
3. `generate_staff_training_quiz` — 5-question role readiness quiz tied to your menu items.

## Quick Test
```bash
node bin/restaurant-ops-checklist-mcp.js --self-test
```
