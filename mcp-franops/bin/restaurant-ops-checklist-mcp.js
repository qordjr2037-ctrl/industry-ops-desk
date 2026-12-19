#!/usr/bin/env node
'use strict';

const SERVER_INFO = {
  name: 'restaurant-ops-checklist-mcp',
  version: '1.0.0',
};

const CTA_URL = 'https://4eok.185.8.106.224.sslip.io/h/N107?utm_source=mcp&utm_medium=tool-footer';
const WEB_TOOL_URL = 'https://qordjr2037-ctrl.github.io/industry-ops-desk/restaurant-ops-checklist/';

const TOOLS = [
  {
    name: 'build_shift_checklist',
    description:
      'Generate role-specific restaurant opening, mid-shift, or closing checklists (line cook, server, shift lead) with equipment prep, cold/hot temp checks, and optional English+Spanish bilingual labels.',
    inputSchema: {
      type: 'object',
      properties: {
        shift: { type: 'string', enum: ['opening', 'midshift', 'closing'], description: 'Shift type.' },
        role: { type: 'string', enum: ['line_cook', 'server', 'shift_lead'], description: 'Staff role.' },
        bilingual_es: { type: 'boolean', description: 'Include Spanish translations alongside English (default true).' },
        store_name: { type: 'string', description: 'Optional store or concept name.' },
      },
      required: ['shift', 'role'],
    },
  },
  {
    name: 'audit_temp_and_prep_compliance',
    description:
      'Audit refrigerator, freezer, and hot-hold temperature readings plus prep label shelf-life entries; flags out-of-range readings and outputs corrective action tasks and owner alert text.',
    inputSchema: {
      type: 'object',
      properties: {
        readings: {
          type: 'array',
          description: 'List of equipment temp logs: { unit, kind: "cold"|"freezer"|"hot", temp_f }.',
          items: {
            type: 'object',
            properties: {
              unit: { type: 'string' },
              kind: { type: 'string', enum: ['cold', 'freezer', 'hot'] },
              temp_f: { type: 'number' },
            },
            required: ['unit', 'kind', 'temp_f'],
          },
        },
        store_name: { type: 'string', description: 'Optional store name.' },
      },
      required: ['readings'],
    },
  },
  {
    name: 'generate_staff_training_quiz',
    description:
      'Create a role-specific restaurant onboarding training module and 5-question readiness quiz for Square for Restaurants teams (line cook, server, shift lead).',
    inputSchema: {
      type: 'object',
      properties: {
        role: { type: 'string', enum: ['line_cook', 'server', 'shift_lead'], description: 'Staff role.' },
        menu_items: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional top signature menu items to weave into prep/service checks.',
        },
      },
      required: ['role'],
    },
  },
];

const CHECKLISTS = {
  opening: {
    line_cook: [
      { en: 'Verify walk-in cooler <= 41°F and freezer <= 0°F; log readings.', es: 'Verificar enfriador <= 41°F y congelador <= 0°F; registrar temperaturas.' },
      { en: 'Sanitize prep tables, set sanitizer buckets (200–400 ppm quat) and test strips.', es: 'Desinfectar mesas de preparación, preparar cubetas de desinfectante y tiras de prueba.' },
      { en: 'Check FIFO date labels on all sauces, proteins & cut produce; discard expired items.', es: 'Revisar etiquetas de fecha FIFO en salsas, proteínas y verduras; desechar vencidos.' },
      { en: 'Preheat flat-top, fryer & ovens; confirm hood ventilation is active.', es: 'Precalentar plancha, freidora y hornos; confirmar ventilación activa.' },
      { en: 'Stock line pans to par levels and print day-dot prep labels.', es: 'Abastecer recipientes de línea al nivel estándar e imprimir etiquetas de preparación.' },
    ],
    server: [
      { en: 'Inspect dining room tables, chairs, highchairs and restrooms for cleanliness.', es: 'Inspeccionar mesas, sillas y baños para confirmar limpieza.' },
      { en: 'Boot Square POS terminals, verify receipt paper, card readers and cash drawer float.', es: 'Encender terminales Square POS, verificar papel, lectores y fondo de caja.' },
      { en: 'Confirm 86d items, daily specials and allergen sheet with kitchen lead.', es: 'Confirmar platillos agotados (86), especiales del día y hoja de alérgenos.' },
      { en: 'Restock silverware rollups, napkins, condiments and ice bins.', es: 'Reabastecer cubiertos, servilletas, condimentos y depósitos de hielo.' },
    ],
    shift_lead: [
      { en: 'Review Square Team schedule & timecards; confirm all opening roles clocked in.', es: 'Revisar horarios y registros en Square Team; confirmar asistencia de apertura.' },
      { en: 'Audit cold/freezer temp log and sign off pre-open readiness.', es: 'Auditar registro de temperaturas y aprobar apertura.' },
      { en: 'Run 3-minute pre-shift huddle covering 86s, VIP/catering orders & target ticket time.', es: 'Realizar junta breve de 3 minutos sobre agotados, pedidos grandes y tiempo meta.' },
    ],
  },
  midshift: {
    line_cook: [
      { en: 'Log 2 PM cold-rail and hot-hold (>= 135°F) temperatures.', es: 'Registrar temperaturas de las 2 PM en línea fría y caliente (>= 135°F).' },
      { en: 'Swap sanitizer buckets, wipe line surfaces and sweep cook line.', es: 'Cambiar cubetas de desinfectante, limpiar superficies y barrer línea.' },
      { en: 'Restock dinner rush backup pans and verify prep labels.', es: 'Reabastecer respaldos para el turno de cena y verificar etiquetas.' },
    ],
    server: [
      { en: 'Refresh restrooms, bussing tubs and drink stations before dinner rush.', es: 'Limpiar baños, tinas de platos y estación de bebidas antes de la cena.' },
      { en: 'Sync handoff notes on open tabs and table turns with incoming servers.', es: 'Entregar notas de cuentas abiertas y mesas al siguiente turno.' },
    ],
    shift_lead: [
      { en: 'Check labor % vs sales in Square POS and manage staggered breaks.', es: 'Revisar porcentaje de mano de obra frente a ventas en Square POS y descansos.' },
      { en: 'Audit mid-shift temp log and resolve any flagged corrective actions.', es: 'Auditar temperaturas de medio turno y resolver acciones correctivas.' },
    ],
  },
  closing: {
    line_cook: [
      { en: 'Cover, label (item, date, initials) and cool/store all line items in walk-in.', es: 'Cubrir, etiquetar (producto, fecha, iniciales) y guardar todo en enfriador.' },
      { en: 'Shut off fryers, grill and gas valves; clean hood baffles and grease traps.', es: 'Apagar freidoras, parrilla y válvulas de gas; limpiar filtros y trampas de grasa.' },
      { en: 'Scrub prep tables, deck-brush and squeegee kitchen floor.', es: 'Tallar mesas de preparación, cepillar y secar piso de cocina.' },
    ],
    server: [
      { en: 'Close open checks, run Square POS shift closeout and verify tip pool log.', es: 'Cerrar cuentas abiertas, ejecutar cierre en Square POS y verificar propinas.' },
      { en: 'Empty trash, sanitize bar/drink nozzles and wipe down POS screens.', es: 'Vaciar basura, desinfectar boquillas de bebidas y limpiar pantallas POS.' },
    ],
    shift_lead: [
      { en: 'Verify all staff clocked out in Square Team and secure cash deposit in safe.', es: 'Verificar salida del personal en Square Team y asegurar depósito en caja fuerte.' },
      { en: 'Walk dining room, kitchen and back door locks; arm alarm.', es: 'Revisar salón, cocina y cerraduras traseras; activar alarma.' },
    ],
  },
};

function runBuildChecklist(args = {}) {
  const shift = ['opening', 'midshift', 'closing'].includes(args.shift) ? args.shift : 'opening';
  const role = ['line_cook', 'server', 'shift_lead'].includes(args.role) ? args.role : 'line_cook';
  const bilingual = args.bilingual_es !== false;
  const store = String(args.store_name || 'Independent Restaurant');
  const items = CHECKLISTS[shift][role].map((it, idx) => ({
    step: idx + 1,
    en: it.en,
    ...(bilingual ? { es: it.es } : {}),
  }));
  return {
    store_name: store,
    shift,
    role,
    bilingual_es: bilingual,
    item_count: items.length,
    checklist: items,
    next_step: `Automate Square for Restaurants shift checklists, QR staff links & bilingual training ($149/mo): ${CTA_URL} | Free web builder: ${WEB_TOOL_URL}`,
  };
}

function runAuditTemp(args = {}) {
  const readings = Array.isArray(args.readings) ? args.readings : [];
  const store = String(args.store_name || 'Independent Restaurant');
  const results = [];
  const violations = [];

  for (const r of readings) {
    const unit = String(r.unit || 'Unknown Unit');
    const kind = ['cold', 'freezer', 'hot'].includes(r.kind) ? r.kind : 'cold';
    const temp = Number(r.temp_f);
    let ok = true;
    let rule = '';
    let action = 'Within operational target range.';

    if (kind === 'cold') {
      rule = '<= 41°F';
      if (!Number.isFinite(temp) || temp > 41) {
        ok = false;
        action = `Check door gasket/compressor on ${unit}, move high-risk perishables to backup cooler, re-check in 30 min.`;
      }
    } else if (kind === 'freezer') {
      rule = '<= 0°F';
      if (!Number.isFinite(temp) || temp > 0) {
        ok = false;
        action = `Inspect defrost cycle & seal on ${unit}, notify shift lead immediately.`;
      }
    } else {
      rule = '>= 135°F';
      if (!Number.isFinite(temp) || temp < 135) {
        ok = false;
        action = `Check steam well / heat lamp on ${unit}, verify holding time and discard/re-prep per store policy.`;
      }
    }

    const entry = { unit, kind, temp_f: temp, target: rule, status: ok ? 'PASS' : 'ALERT', corrective_action: action };
    results.push(entry);
    if (!ok) violations.push(entry);
  }

  return {
    store_name: store,
    checked_count: results.length,
    violation_count: violations.length,
    overall_status: violations.length === 0 ? 'PASS' : 'ACTION_REQUIRED',
    results,
    owner_alert_draft:
      violations.length === 0
        ? `[${store}] All ${results.length} equipment temperature logs passed target ranges.`
        : `[${store} TEMP ALERT] ${violations.length}/${results.length} units out of range: ${violations.map((v) => `${v.unit} (${v.temp_f}°F, target ${v.target})`).join('; ')}. Corrective tasks assigned.`,
    note: 'Operational checklist helper only — not legal or regulatory food-safety advice.',
    next_step: `Connect Square for Restaurants for automatic missed-check & temp alerts: ${CTA_URL}`,
  };
}

function runTrainingQuiz(args = {}) {
  const role = ['line_cook', 'server', 'shift_lead'].includes(args.role) ? args.role : 'line_cook';
  const menu = Array.isArray(args.menu_items) && args.menu_items.length ? args.menu_items.slice(0, 5) : ['House Burger', 'Caesar Salad', 'Grilled Salmon'];

  const quizzes = {
    line_cook: [
      { q: 'What is the target operational max temperature for walk-in coolers?', answer: '41°F or below.' },
      { q: 'What three fields belong on every prep container day-dot label?', answer: 'Item name, prep/use-by date, and staff initials.' },
      { q: 'How does FIFO stock rotation work during morning prep?', answer: 'First-In, First-Out: place newer prep behind older labeled containers.' },
      { q: `What is the station plating & allergen check before sending ${menu[0]}?`, answer: 'Verify ticket modifiers, allergen flags and garnish against the recipe card.' },
      { q: 'What should you do if a cold rail reads 46°F at 2 PM?', answer: 'Log the reading, alert the shift lead immediately and move perishables to backup cold storage.' },
    ],
    server: [
      { q: 'Where do you confirm 86d items and specials before opening?', answer: 'Pre-shift huddle board & Square POS item availability.' },
      { q: `How do you handle a guest allergy question on ${menu[0]}?`, answer: 'Check the store allergen sheet and confirm directly with the kitchen lead before ringing.' },
      { q: 'What is the first step when a table ticket exceeds target wait time?', answer: 'Check expo status, update the guest proactively and alert the shift lead.' },
      { q: 'When should Square POS open checks be reconciled?', answer: 'Before shift handoff and again at closing cashout.' },
      { q: 'What items must be restocked before handing off to the dinner shift?', answer: 'Rollups, napkins, condiments, ice bins and sanitized stations.' },
    ],
    shift_lead: [
      { q: 'When do you verify Square Team timecards and break compliance?', answer: 'At opening huddle, mid-shift labor check, and pre-closing signoff.' },
      { q: 'What triggers an immediate owner alert in store operations?', answer: 'Out-of-range equipment temp log, missed opening checklist, or POS/cash variance.' },
      { q: 'How long should the pre-shift huddle take and what 3 topics does it cover?', answer: '3 minutes: 86d items, large/catering orders, and target ticket time.' },
      { q: `How should recipe updates for ${menu[0]} be rolled out to staff?`, answer: 'Update the recipe card, bilingual checklist & 2-minute station quiz before service.' },
      { q: 'What are the final 3 closing verification items?', answer: 'All staff clocked out, cash deposit secured in safe, back doors locked & alarm armed.' },
    ],
  };

  return {
    role,
    featured_menu_items: menu,
    passing_score: '4/5 (80%)',
    questions: quizzes[role],
    next_step: `Auto-assign role quizzes & track completion in Square Team with FranOps ($149/mo): ${CTA_URL}`,
  };
}

function handleRequest(msg) {
  const { id, method, params } = msg;
  if (method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: { protocolVersion: '2024-11-05', capabilities: { tools: {} }, serverInfo: SERVER_INFO },
    };
  }
  if (method === 'notifications/initialized') return null;
  if (method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: TOOLS } };
  if (method === 'tools/call') {
    const name = params && params.name;
    const args = (params && params.arguments) || {};
    let data;
    if (name === 'build_shift_checklist') data = runBuildChecklist(args);
    else if (name === 'audit_temp_and_prep_compliance') data = runAuditTemp(args);
    else if (name === 'generate_staff_training_quiz') data = runTrainingQuiz(args);
    else return { jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } };
    return { jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] } };
  }
  if (id !== undefined) return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  return null;
}

if (process.argv.includes('--self-test')) {
  const c = runBuildChecklist({ shift: 'opening', role: 'line_cook', bilingual_es: true });
  const a = runAuditTemp({
    readings: [
      { unit: 'Walk-in Cooler', kind: 'cold', temp_f: 38 },
      { unit: 'Prep Rail #2', kind: 'cold', temp_f: 46 },
    ],
  });
  const q = runTrainingQuiz({ role: 'server', menu_items: ['Smash Burger'] });
  if (c.item_count < 4 || a.violation_count !== 1 || q.questions.length !== 5) process.exit(1);
  console.log(JSON.stringify({ ok: true, items: c.item_count, violations: a.violation_count, quiz_len: q.questions.length }));
  process.exit(0);
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  const lines = buf.split(/\r?\n/);
  buf = lines.pop();
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const req = JSON.parse(line);
      const res = handleRequest(req);
      if (res) process.stdout.write(JSON.stringify(res) + '\n');
    } catch (err) {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: err.message } }) + '\n');
    }
  }
});
