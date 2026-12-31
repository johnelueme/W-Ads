// Reads WADs data from Notion (read only) with the NOTION_TOKEN integration.
// One page (up to 100 rows) per call, so the browser can show progress and no call runs long.
const { access, body } = require('./_auth');

const DS = {
  tasks: '29130c7c-b759-810c-b761-000bf1799f7a',
  brands: '29130c7c-b759-806d-a019-000bf34e2f7c',
  creators: '57d053a8-b0d2-4f27-828c-24d8f26df13b',
  logins: '3d730c7c-b759-8011-a2c7-000b625b10c6'
};

// Notion's API returns at most 25 properties per page, so ask only for the ones the app uses.
const WANT = {
  tasks: ['Concept', 'Status', 'Brands', 'CS', 'Editor', 'ASSIGNED', 'Edit Started Date', 'Edit Due Date', 'Date Delivered', 'Date Paid',
    'Script Link ', 'Frame Link ', 'Raw Footage', 'Creator Profile', 'Creator Price', 'Creator Paid?', 'Invoiced?', 'Editor Price',
    'Editor Paid', 'Payment Batch', 'Month', 'Times Delivered', 'Script Due Date'],
  brands: ['Brand Name', 'Status'],
  creators: ['Creator', 'Email', 'Stage', 'Rate', 'Country', 'Platform', 'Portfolio', 'Good fit for'],
  logins: ['App Name', 'Email', 'Passwords', 'Notes']
};

const norm = n => String(n || '').replace(/[\s\u00a0\u200b]+/g, ' ').trim().toLowerCase();

// Finds the wanted columns in the database by name (ignoring spacing and capitals).
// Returns the query string and a map from Notion's own name to the name the app expects.
async function propsFor(part) {
  const ds = await notion('/data_sources/' + DS[part]);
  const props = ds.properties || {};
  const byNorm = {};
  for (const [name, p] of Object.entries(props)) byNorm[norm(name)] = { name, id: p.id, type: p.type };
  const rename = {}, ids = [], extra = [];
  for (const want of WANT[part] || []) {
    // Some columns are only visible to the integration through a copy formula named 'Prop <column>'.
    const hit = byNorm[norm(want)] || byNorm[norm('Prop ' + want)] || byNorm[norm('App ' + want)];
    if (hit) { ids.push(hit.id); rename[hit.name] = want; }
    else extra.push(encodeURIComponent(want)); // not in Notion's column list for the integration: ask for it by name
  }
  const qs = list => list.length ? '?' + list.map(id => 'filter_properties=' + id).join('&') : '';
  return { qs: qs(ids.concat(extra)), safeQs: qs(ids), extra, rename, all: Object.values(byNorm) };
}

let VER = '2025-09-03';
async function notion(path, method, payload) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch('https://api.notion.com/v1' + path, {
      method: method || 'GET',
      headers: {
        authorization: 'Bearer ' + process.env.NOTION_TOKEN,
        'notion-version': VER,
        'content-type': 'application/json'
      },
      body: payload ? JSON.stringify(payload) : undefined
    });
    if (r.status === 429 || r.status >= 500) {
      await new Promise(s => setTimeout(s, (Number(r.headers.get('retry-after')) || 1) * 1000));
      continue;
    }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const e = new Error(j.message || 'Notion error ' + r.status);
      e.status = r.status; e.code = j.code; throw e;
    }
    return j;
  }
  throw new Error('Notion is busy. Try again in a minute.');
}

const txt = a => (a || []).map(x => x.plain_text || '').join('');

function val(p, out, name, people) {
  if (!p) return;
  switch (p.type) {
    case 'title': case 'rich_text': out[name] = txt(p[p.type]); break;
    case 'select': case 'status': out[name] = p[p.type] ? p[p.type].name : null; break;
    case 'multi_select': out[name] = (p.multi_select || []).map(o => o.name); break;
    case 'date':
      out[name] = p.date ? p.date.start : null;
      out['date:' + name + ':start'] = p.date && p.date.start ? p.date.start.slice(0, 10) : null; break;
    case 'people':
      out[name] = (p.people || []).map(u => { if (u.name) people[u.id] = u.name; return 'user://' + u.id; }); break;
    case 'relation': out[name] = (p.relation || []).map(r => 'https://www.notion.so/' + r.id.replace(/-/g, '')); break;
    case 'checkbox': out[name] = p.checkbox ? '__YES__' : '__NO__'; break;
    case 'number': out[name] = p.number; break;
    case 'url': out[name] = p.url; break;
    case 'email': out[name] = p.email; break;
    case 'phone_number': out[name] = p.phone_number; break;
    case 'formula': {
      const f = p.formula || {};
      if (f.type === 'boolean') out[name] = f.boolean ? '__YES__' : '__NO__';
      else if (f.type === 'date') {
        out[name] = f.date ? f.date.start : null;
        out['date:' + name + ':start'] = f.date && f.date.start ? f.date.start.slice(0, 10) : null;
      } else out[name] = f[f.type] ?? null;
      break;
    }
    case 'rollup': {
      const r = p.rollup || {};
      if (r.type === 'array') out[name] = (r.array || []).map(x => { const o = {}; val(x, o, 'v', people); return o.v; });
      else if (r.type === 'date') out[name] = r.date ? r.date.start : null;
      else out[name] = r[r.type] ?? null;
      break;
    }
    case 'unique_id': out[name] = p.unique_id ? (p.unique_id.prefix ? p.unique_id.prefix + '-' : '') + p.unique_id.number : null; break;
    case 'created_time': out[name] = p.created_time; break;
    case 'last_edited_time': out[name] = p.last_edited_time; break;
    case 'created_by': case 'last_edited_by': { const u = p[p.type]; if (u && u.name) people[u.id] = u.name; out[name] = u ? 'user://' + u.id : null; break; }
    default: out[name] = null;
  }
}

function rowOf(page, people, rename) {
  const o = { url: page.url, createdTime: page.created_time, lastEdited: page.last_edited_time };
  for (const [k, p] of Object.entries(page.properties || {})) val(p, o, (rename && rename[k]) || k, people);
  return o;
}

async function taskFilter(cutoff) {
  const ds = await notion('/data_sources/' + DS.tasks);
  const props = ds.properties || {};
  const st = props.Status && props.Status.type;
  if (!['status', 'select'].includes(st) || !/^\d{4}-\d{2}-\d{2}$/.test(cutoff || '')) return undefined;
  const or = [
    { property: 'Status', [st]: { is_empty: true } },
    { property: 'Status', [st]: { does_not_equal: 'Delivered' } }
  ];
  if (props['Date Delivered'] && props['Date Delivered'].type === 'date')
    or.push({ property: 'Date Delivered', date: { on_or_after: cutoff } });
  return { or };
}

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
    if (!process.env.NOTION_TOKEN) return res.status(500).json({ code: 'server_not_connected', error: 'NOTION_TOKEN is missing in Vercel settings.' });
    const who = await access(req);
    if (!who) return res.status(401).json({ code: 'unauthorized', error: 'Sign in with an email that is on the team.' });
    const b = body(req);
    VER = (b.ver && who.admin && /^\d{4}-\d{2}-\d{2}$/.test(b.ver)) ? b.ver : '2025-09-03';
    const part = b.part, cursor = b.cursor || undefined;

    if (b.action === 'create') {
      // The only write: the CS planner creates new concepts in All Tasks.
      if (!who.fulltime) return res.status(403).json({ code: 'forbidden', error: 'Only full-time team members can create concepts.' });
      const items = Array.isArray(b.items) ? b.items.slice(0, 40) : [];
      const ds = await notion('/data_sources/' + DS.tasks);
      const props = ds.properties || {};
      const byNorm = {}; for (const [n, p] of Object.entries(props)) byNorm[norm(n)] = { name: n, type: p.type };
      const P = n => byNorm[norm(n)];
      const sd = P('Script Due Date') || P('Script Due');
      const idOk = v => /^[0-9a-f]{32}$/i.test(String(v || '').replace(/-/g, ''));
      const out = [];
      for (const it of items) {
        const title = String(it.title || '').trim().slice(0, 200);
        if (!title) { out.push({ ok: false, error: 'No name' }); continue; }
        const pr = {};
        pr[(P('Concept') || { name: 'Concept' }).name] = { title: [{ text: { content: title } }] };
        const st = P('Status');
        if (st) pr[st.name] = st.type === 'select' ? { select: { name: 'Scripting' } } : { status: { name: 'Scripting' } };
        if (P('CS') && idOk(it.cs)) pr[P('CS').name] = { people: [{ id: it.cs }] };
        if (P('Brands') && idOk(it.brand)) pr[P('Brands').name] = { relation: [{ id: it.brand }] };
        if (P('ASSIGNED')) pr[P('ASSIGNED').name] = { date: { start: new Date().toISOString().slice(0, 10) } };
        if (sd && /^\d{4}-\d{2}-\d{2}$/.test(it.scriptDue || '')) pr[sd.name] = { date: { start: it.scriptDue } };
        if (P('Edit Due Date') && /^\d{4}-\d{2}-\d{2}$/.test(it.editDue || '')) pr[P('Edit Due Date').name] = { date: { start: it.editDue } };
        if (P('Month') && /^Month \d{1,2}$/.test(it.month || '')) pr[P('Month').name] = { select: { name: it.month } };
        const parent = { type: 'data_source_id', data_source_id: DS.tasks };
        try {
          const pg = await notion('/pages', 'POST', { parent, properties: pr });
          out.push({ ok: true, id: pg.id, url: pg.url });
        } catch (e) {
          if (!/permission/i.test(e.message || '')) { out.push({ ok: false, error: String(e.message || e) }); continue; }
          // Find which field Notion won't let the integration fill: create with the name only, then add the rest one by one.
          const titleKey = Object.keys(pr)[0];
          let pg;
          try { pg = await notion('/pages', 'POST', { parent, properties: { [titleKey]: pr[titleKey] } }); }
          catch (e2) { out.push({ ok: false, error: 'Notion won\'t let the integration create pages. In Notion: Settings, Integrations, WADs Workspace, Capabilities, tick Insert content and Update content. (' + e2.message + ')' }); continue; }
          const skipped = [];
          for (const [k, v] of Object.entries(pr)) {
            if (k === titleKey) continue;
            try { await notion('/pages/' + pg.id, 'PATCH', { properties: { [k]: v } }); } catch (e3) { skipped.push(k); }
          }
          out.push({ ok: true, id: pg.id, url: pg.url, skipped });
        }
      }
      return res.json({ results: out, scriptDueColumn: !!sd });
    }
    if (b.action === 'dates') {
      // Script Due Date / Edit Due Date edited in the app: write them to Notion so Notion stays the master copy.
      if (!who.fulltime) return res.status(403).json({ code: 'forbidden', error: 'Only full-time team members can change dates.' });
      if (!/^[0-9a-f]{32}$/i.test(String(b.page || '').replace(/-/g, ''))) return res.status(400).json({ error: 'Missing concept' });
      const ds = await notion('/data_sources/' + DS.tasks);
      const byNorm = {}; for (const [n, p] of Object.entries(ds.properties || {})) byNorm[norm(n)] = { name: n, type: p.type };
      const pr = {}, missing = [];
      for (const [key, col] of [['scriptDue', 'Script Due Date'], ['editDue', 'Edit Due Date']]) {
        if (!(key in b)) continue;
        const v = String(b[key] || '');
        if (v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return res.status(400).json({ error: 'Bad date' });
        const hit = byNorm[norm(col)];
        if (!hit) { missing.push(col); continue; }
        pr[hit.name] = { date: v ? { start: v } : null };
      }
      if (!Object.keys(pr).length) return res.status(400).json({ code: 'tool_error', error: missing.length ? 'Notion has no "' + missing.join('", "') + '" column.' : 'Nothing to save' });
      const pg = await notion('/pages/' + String(b.page).replace(/-/g, ''), 'PATCH', { properties: pr });
      return res.json({ ok: true, lastEdited: pg.last_edited_time, missing });
    }
    if (b.action === 'assign') {
      // Assign queue: set the Editor on one concept, and optionally its edit due date and status.
      if (!who.fulltime) return res.status(403).json({ code: 'forbidden', error: 'Only full-time team members can assign work.' });
      const idOk = v => /^[0-9a-f]{32}$/i.test(String(v || '').replace(/-/g, ''));
      if (!idOk(b.page) || !idOk(b.editor)) return res.status(400).json({ error: 'Missing concept or editor' });
      const ds = await notion('/data_sources/' + DS.tasks);
      const byNorm = {}; for (const [n, p] of Object.entries(ds.properties || {})) byNorm[norm(n)] = { name: n, type: p.type };
      const P = n => byNorm[norm(n)];
      const pr = {};
      pr[(P('Editor') || { name: 'Editor' }).name] = { people: [{ id: b.editor }] };
      if (P('Edit Due Date') && /^\d{4}-\d{2}-\d{2}$/.test(b.editDue || '')) pr[P('Edit Due Date').name] = { date: { start: b.editDue } };
      const ALLOWED = ['Ready to edit', 'Editing'];
      const st = P('Status');
      if (st && ALLOWED.includes(b.status)) pr[st.name] = st.type === 'select' ? { select: { name: b.status } } : { status: { name: b.status } };
      const pg = await notion('/pages/' + String(b.page).replace(/-/g, ''), 'PATCH', { properties: pr });
      return res.json({ ok: true, lastEdited: pg.last_edited_time });
    }
    if (b.action === 'paid') {
      // Editor payouts: tick Editor Paid on the concepts an admin just paid. Only ever sets it to ticked; nothing else changes.
      if (!who.admin) return res.status(403).json({ code: 'forbidden', error: 'Only admins can mark editor pay as paid.' });
      const ids = (Array.isArray(b.pages) ? b.pages : []).map(v => String(v || '').replace(/-/g, '')).filter(v => /^[0-9a-f]{32}$/i.test(v)).slice(0, 50);
      if (!ids.length) return res.status(400).json({ error: 'No concepts to mark' });
      const ds = await notion('/data_sources/' + DS.tasks);
      const col = Object.entries(ds.properties || {}).find(([n, p]) => norm(n) === 'editor paid' && p.type === 'checkbox');
      if (!col) return res.status(409).json({ code: 'restricted', error: "The app can't see the Editor Paid checkbox. In Notion, remove the access restriction on that column for the integration, then try again." });
      const done = [], failed = [];
      for (const id of ids) {
        try { await notion('/pages/' + id, 'PATCH', { properties: { [col[0]]: { checkbox: true } } }); done.push(id); }
        catch (e) { failed.push({ id, error: e.code === 'restricted_resource' || e.status === 403 ? 'No permission to edit this concept' : (e.message || 'Failed') }); }
      }
      return res.json({ ok: !failed.length, done, failed });
    }
    if (part === 'users') {
      const q = new URLSearchParams({ page_size: '100' });
      if (cursor) q.set('start_cursor', cursor);
      const j = await notion('/users?' + q);
      return res.json({
        rows: (j.results || []).filter(u => u.type !== 'bot').map(u => ({ id: u.id, name: u.name || '' })),
        next: j.has_more ? j.next_cursor : null
      });
    }
    if (part === 'user') {
      try { const u = await notion('/users/' + encodeURIComponent(b.id || '')); return res.json({ name: u.name || '' }); }
      catch { return res.json({ name: '' }); }
    }
    if (!DS[part]) return res.status(400).json({ error: 'Unknown part' });
    if (part === 'logins' && !who.fulltime) return res.status(403).json({ code: 'forbidden', error: 'Logins are for full-time team members only.' });

    const q = { page_size: 100 };
    if (cursor) q.start_cursor = cursor;
    // Tasks: read every concept. The browser keeps only open ones and recent deliveries.
    // (A server-side date filter here silently dropped every Delivered concept.)
    const pf = await propsFor(part);
    if (b.debug) return res.json({ properties: pf.all, matched: pf.rename, extra: pf.extra });
    if (b.probe && who.admin) {
      // Admin-only diagnostics: how Notion shows one page to this integration.
      const id = String(b.probe).replace(/[^0-9a-f-]/gi, '');
      const out = {};
      try { const pg = await notion('/pages/' + id); out.page = Object.fromEntries(Object.entries(pg.properties || {}).map(([k, v]) => [k, { id: v.id, type: v.type, v: v[v.type] }])); } catch (e) { out.pageErr = e.message; }
      for (const pid of [].concat(b.pids || [])) {
        try { out['prop:' + pid] = await notion('/pages/' + id + '/properties/' + pid); } catch (e) { out['prop:' + pid] = { err: e.message }; }
      }
      return res.json(out);
    }
    let j;
    try { j = await notion('/data_sources/' + DS[part] + '/query' + pf.qs, 'POST', q); }
    catch (e) { if (!pf.extra.length || e.status !== 400) throw e; j = await notion('/data_sources/' + DS[part] + '/query' + pf.safeQs, 'POST', q); }
    const people = {};
    const rows = (j.results || []).filter(p => p.object === 'page' && !p.in_trash && !p.archived).map(p => rowOf(p, people, pf.rename));
    return res.json({ rows, people, next: j.has_more ? j.next_cursor : null });
  } catch (e) {
    const code = e.status === 401 ? 'needs_reauth' : e.status === 404 || e.code === 'object_not_found' ? 'tool_error' : e.status === 429 ? 'rate_limited' : 'tool_error';
    const msg = e.code === 'object_not_found'
      ? 'The Notion integration can\'t see that database. In Notion, open it, then ••• > Connections > add WADs Workspace.'
      : String(e.message || e);
    return res.status(502).json({ code, error: msg });
  }
};
