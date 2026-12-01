/* POST /api/agent?id=  (signed in)
   { action: "first" }                         → draft the first message
   { action: "in", text, images[] }            → the client wrote (text and/or screenshots) → suggest the reply
   { action: "out", text }                     → Taron sent this (no AI call)
   { action: "ask", text, images[] }           → a question to the agent about this lead
   { action: "regen" }                         → a new variant for the current moment
   { action: "del", entry }                    → remove one entry from the conversation */
const L = require('./_lib');
const { suggest } = require('./_agent');

module.exports = async (req, res) => {
  if (!L.authed(req)) return L.send(res, 401, { ok: false, error: 'login' });
  if (req.method !== 'POST') return L.send(res, 405, { ok: false });
  const id = (new URL(req.url, 'http://x').searchParams.get('id') || '').replace(/[^\w]/g, '');
  const lead = id && await L.readLead(id);
  if (!lead) return L.send(res, 404, { ok: false, error: 'not found' });
  const b = await L.readBody(req);
  const now = L.iso();
  const images = Array.isArray(b.images) ? b.images.filter((u) => typeof u === 'string') : [];
  const text = L.clip(b.text, 6000);
  lead.chat = lead.chat || [];
  try {
    if (b.action === 'del') {
      lead.chat = lead.chat.filter((m) => m.id !== b.entry);
      return L.send(res, 200, { ok: true, lead: await L.writeLead(lead) });
    }
    if (b.action === 'out') {
      if (!text) return L.send(res, 400, { ok: false, error: 'Տեքստը դատարկ է' });
      lead.chat.push({ id: L.newId(), at: now, kind: 'out', text });
      if (lead.stage === 'new') { lead.stage = 'contacted'; lead.history = (lead.history || []).concat([{ at: now, text: 'Նոր հայտ → Կապ է հաստատվել (առաջին նամակ)' }]); }
      return L.send(res, 200, { ok: true, lead: await L.writeLead(lead) });
    }
    let mode = 'next';
    if (b.action === 'first') mode = 'first';
    else if (b.action === 'ask') { if (!text && !images.length) return L.send(res, 400, { ok: false, error: 'Գրեք հարցը' }); lead.chat.push({ id: L.newId(), at: now, kind: 'ask', text: text || '(սքրինշոթ)', shots: images.length || undefined }); mode = 'ask'; }
    else if (b.action === 'in') { if (!text && !images.length) return L.send(res, 400, { ok: false, error: 'Տեղադրեք հաճախորդի նամակը կամ սքրինշոթը' }); lead.chat.push({ id: L.newId(), at: now, kind: 'in', text: text || '(սքրինշոթ)', shots: images.length || undefined }); }
    else if (b.action === 'regen') mode = lead.chat.some((m) => m.kind === 'out' || m.kind === 'in') ? 'next' : 'first';
    const s = await suggest(req, lead, mode, { images });
    lead.chat.push({ id: L.newId(), at: L.iso(), kind: 'agent', mode, s });
    if (mode === 'first') lead.draft = s.reply;
    return L.send(res, 200, { ok: true, lead: await L.writeLead(lead) });
  } catch (e) {
    console.error('[agent]', e);
    await L.writeLead(lead).catch(() => {});      // keep what the user pasted even if the model failed
    return L.send(res, 502, { ok: false, error: 'Ագենտը չպատասխանեց՝ ' + e.message });
  }
};
