/* /api/leads — the CRM itself (needs the x-crm-token from /api/login).
   GET            → { leads }
   POST           → create { ...fields }
   PATCH ?id=     → update fields; { stage } moves; { note } appends; { delNote } removes a note
   DELETE ?id=    → delete */
const L = require('./_lib');
const STAGE_HY = { new: 'Նոր հայտ', contacted: 'Կապ է հաստատվել', call: 'Զանգ / հանդիպում', offer: 'Առաջարկ', won: 'Վճարված', lost: 'Մերժում' };
const FIELD_HY = { product: 'Ծրագիր', value: 'Գումար', nextDate: 'Հաջորդ քայլի ամսաթիվ', nextAction: 'Հաջորդ քայլ', format: 'Ձևաչափ', name: 'Անուն', phone: 'Հեռախոս' };

module.exports = async (req, res) => {
  if (!L.authed(req)) return L.send(res, 401, { ok: false, error: 'login' });
  const url = new URL(req.url, 'http://x');
  const id = (url.searchParams.get('id') || '').replace(/[^\w]/g, '');
  try {
    if (req.method === 'GET') return L.send(res, 200, { ok: true, leads: await L.listLeads(), today: L.today() });

    if (req.method === 'POST') {
      const b = await L.readBody(req);
      const lead = L.normalize(b, L.blank());
      if (!lead.name && !lead.phone) return L.send(res, 400, { ok: false, error: 'Անուն կամ հեռախոս' });
      if (b.stage && L.STAGES.includes(b.stage)) lead.stage = b.stage;
      if (b.createdAt && !isNaN(Date.parse(b.createdAt))) lead.createdAt = new Date(b.createdAt).toISOString();
      if (b.channel) lead.channel = L.clip(b.channel, 20);
      if (b.note) lead.notes.push({ id: L.newId(), at: L.iso(), text: L.clip(b.note, 4000) });
      if (lead.product && !lead.value) lead.value = L.PRODUCTS[lead.product] || 0;
      return L.send(res, 200, { ok: true, lead: await L.writeLead(lead) });
    }

    if (!id) return L.send(res, 400, { ok: false, error: 'id' });
    const cur = await L.readLead(id);
    if (!cur) return L.send(res, 404, { ok: false, error: 'not found' });

    if (req.method === 'DELETE') { await L.deleteLead(id); return L.send(res, 200, { ok: true }); }

    if (req.method === 'PATCH') {
      const b = await L.readBody(req);
      const now = L.iso();
      const before = Object.assign({}, cur);
      const next = L.normalize(b, cur);
      next.history = cur.history || [];
      Object.keys(FIELD_HY).forEach((k) => {
        if (b[k] !== undefined && String(before[k] || '') !== String(next[k] || '')) next.history.push({ at: now, text: FIELD_HY[k] + '՝ ' + (before[k] || '—') + ' → ' + (next[k] || '—') });
      });
      if (b.stage && L.STAGES.includes(b.stage) && b.stage !== cur.stage) {
        next.history.push({ at: now, text: STAGE_HY[cur.stage] + ' → ' + STAGE_HY[b.stage] });
        next.stage = b.stage;
        if (b.stage === 'won' && !next.paidAt) next.paidAt = L.today();
        if (b.stage === 'won' && next.product && !next.value) next.value = L.PRODUCTS[next.product] || 0;
      }
      if (b.product !== undefined && b.value === undefined && next.product && !before.value) next.value = L.PRODUCTS[next.product] || 0;
      if (b.note) next.notes = (cur.notes || []).concat([{ id: L.newId(), at: now, text: L.clip(b.note, 4000) }]);
      if (b.delNote) next.notes = (cur.notes || []).filter((n) => n.id !== b.delNote);
      return L.send(res, 200, { ok: true, lead: await L.writeLead(next) });
    }
    return L.send(res, 405, { ok: false });
  } catch (e) {
    console.error('[leads]', e);
    return L.send(res, 500, { ok: false, error: 'server error' });
  }
};
