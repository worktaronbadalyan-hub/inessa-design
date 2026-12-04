/* Shared helpers: storage (private Vercel Blob, one JSON file per lead), auth, Telegram. */
const crypto = require('crypto');
const { put, list, get, del } = require('@vercel/blob');

const env = process.env;
const PREFIX = 'leads/';
const TZ_MS = 4 * 3600 * 1000; // Yerevan

const send = (res, code, obj, extra) => {
  res.statusCode = code;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  Object.entries(extra || {}).forEach(([k, v]) => res.setHeader(k, v));
  res.end(JSON.stringify(obj));
};

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  let raw = typeof req.body === 'string' ? req.body : '';
  if (!raw) raw = await new Promise((ok) => { let s = ''; req.on('data', (c) => { s += c; if (s.length > 64000) req.destroy(); }); req.on('end', () => ok(s)); req.on('error', () => ok('')); });
  try { return JSON.parse(raw || '{}'); } catch (e) { return {}; }
}

const iso = () => new Date().toISOString();
const today = () => new Date(Date.now() + TZ_MS).toISOString().slice(0, 10);
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
const digits = (s) => String(s || '').replace(/\D/g, '');
const clip = (s, n) => String(s == null ? '' : s).trim().slice(0, n);

/* ---------- storage ---------- */
async function readLead(id) {
  const r = await get(PREFIX + id + '.json', { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return null;
  return JSON.parse(await new Response(r.stream).text());
}
async function writeLead(lead) {
  lead.updatedAt = iso();
  await put(PREFIX + lead.id + '.json', JSON.stringify(lead), {
    access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60,
  });
  return lead;
}
async function listLeads() {
  const blobs = [];
  let cursor;
  do {
    const page = await list({ prefix: PREFIX, cursor, limit: 1000 });
    blobs.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  const out = [];
  for (let i = 0; i < blobs.length; i += 20) {
    const chunk = await Promise.all(blobs.slice(i, i + 20).map((b) => readLead(b.pathname.slice(PREFIX.length).replace(/\.json$/, '')).catch(() => null)));
    chunk.forEach((l) => l && out.push(l));
  }
  return out.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
async function deleteLead(id) { await del(PREFIX + id + '.json'); }

/* ---------- auth: password → signed token (30 days) ---------- */
const sign = (s) => crypto.createHmac('sha256', 'training-crm|' + (env.CRM_PASSWORD || '')).update(s).digest('base64url');
const makeToken = () => { const exp = String(Date.now() + 30 * 86400 * 1000); return exp + '.' + sign(exp); };
function authed(req) {
  if (!env.CRM_PASSWORD) return false;
  const t = String(req.headers['x-crm-token'] || '');
  const [exp, sig] = t.split('.');
  if (!exp || !sig || Number(exp) < Date.now()) return false;
  const good = sign(exp);
  return sig.length === good.length && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good));
}
function passwordOk(p) {
  const a = Buffer.from(String(p || '')), b = Buffer.from(String(env.CRM_PASSWORD || ''));
  return b.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* ---------- Telegram (optional: TG_BOT_TOKEN + TG_CHAT_ID) ---------- */
/* chat id: env TG_CHAT_ID, or the one saved by /api/tg (config/telegram.json in the store) */
async function readConfig(name) {
  try {
    const r = await get('config/' + name + '.json', { access: 'private', useCache: false });
    if (!r || r.statusCode !== 200) return null;
    return JSON.parse(await new Response(r.stream).text());
  } catch (e) { return null; }
}
async function writeConfig(name, obj) {
  await put('config/' + name + '.json', JSON.stringify(obj), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json', cacheControlMaxAge: 60 });
}
const tgToken = () => (env.TG_BOT_TOKEN || '').trim();
async function tgChat() { if (env.TG_CHAT_ID) return env.TG_CHAT_ID.trim(); const c = await readConfig('telegram'); return c && c.chatId; }
async function telegram(text) {
  const chat = tgToken() && await tgChat();
  if (!chat) return false;
  try {
    const r = await fetch('https://api.telegram.org/bot' + tgToken() + '/sendMessage', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: chat, text: String(text).slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true }),
    });
    if (!r.ok) console.error('[tg]', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error('[tg]', e); return false; }
}
const esc = (s) => String(s || '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

/* ---------- the lead shape ---------- */
const STAGES = ['new', 'contacted', 'call', 'offer', 'won', 'lost'];
const FORMATS = ['solo', 'team', 'unsure'];
const PRODUCTS = { L1: 120000, L2: 250000, L3: 500000, START: 360000, GROWTH: 650000, TRANSFORMATION: 1710000, CUSTOM: 0 };
const SOURCES = ['site', 'meta', 'instagram', 'referral', 'manual'];

function normalize(b, base) {
  const l = Object.assign({}, base || {});
  const set = (k, v) => { if (v !== undefined) l[k] = v; };
  set('name', b.name !== undefined ? clip(b.name, 200) : undefined);
  set('phone', b.phone !== undefined ? clip(b.phone, 40) : undefined);
  set('email', b.email !== undefined ? clip(b.email, 200).toLowerCase() : undefined);
  set('company', b.company !== undefined ? clip(b.company, 200) : undefined);
  set('teamSize', b.teamSize !== undefined ? clip(b.teamSize, 200) : undefined);
  set('task', b.task !== undefined ? clip(b.task, 3000) : undefined);
  set('nextAction', b.nextAction !== undefined ? clip(b.nextAction, 300) : undefined);
  set('lostReason', b.lostReason !== undefined ? clip(b.lostReason, 500) : undefined);
  if (b.format !== undefined) l.format = FORMATS.includes(b.format) ? b.format : 'unsure';
  if (b.source !== undefined) l.source = SOURCES.includes(b.source) ? b.source : 'manual';
  if (b.product !== undefined) l.product = PRODUCTS[b.product] !== undefined ? b.product : '';
  if (b.value !== undefined) l.value = Math.max(0, Math.round(Number(b.value) || 0));
  if (b.nextDate !== undefined) l.nextDate = /^\d{4}-\d{2}-\d{2}$/.test(b.nextDate) ? b.nextDate : '';
  if (b.paidAt !== undefined) l.paidAt = /^\d{4}-\d{2}-\d{2}$/.test(b.paidAt) ? b.paidAt : '';
  return l;
}

function blank(by) {
  const now = iso();
  return { id: newId(), createdAt: now, updatedAt: now, name: '', phone: '', email: '', company: '', format: 'unsure', teamSize: '', task: '',
    channel: 'manual', source: 'manual', lang: 'hy', stage: 'new', product: '', value: 0, nextAction: 'Կապ հաստատել', nextDate: today(),
    lostReason: '', paidAt: '', draft: '', chat: [], notes: [], history: [{ at: now, text: 'Ստեղծվել է' + (by ? ' (' + by + ')' : '') }], utm: {} };
}

module.exports = { env, send, readBody, iso, today, newId, digits, clip, readLead, writeLead, listLeads, deleteLead,
  makeToken, authed, passwordOk, telegram, tgToken, tgChat, readConfig, writeConfig, esc, STAGES, FORMATS, PRODUCTS, SOURCES, normalize, blank };
