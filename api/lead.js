/* POST /api/lead — public door for the training website form.
   Called from the browser (no secret possible), so: text/plain JSON (no CORS preflight),
   honeypot field "website", size limits, per-IP rate limit, and a repeat request from the
   same phone within 30 days is added to the existing open lead instead of a new card. */
const L = require('./_lib');
const { suggest } = require('./_agent');
const hits = new Map();
const ALLOWED = ['https://worktaronbadalyan-hub.github.io'];

module.exports = async (req, res) => {
  const origin = req.headers.origin || '';
  const cors = { 'access-control-allow-origin': ALLOWED.includes(origin) ? origin : ALLOWED[0], vary: 'origin',
    'access-control-allow-methods': 'POST, OPTIONS', 'access-control-allow-headers': 'content-type' };
  if (req.method === 'OPTIONS') return L.send(res, 204, {}, cors);
  if (req.method !== 'POST') return L.send(res, 405, { ok: false }, cors);

  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0];
  const h = hits.get(ip) || { n: 0, at: Date.now() };
  if (Date.now() - h.at > 3600 * 1000) { h.n = 0; h.at = Date.now(); }
  h.n++; hits.set(ip, h);
  if (h.n > 15) return L.send(res, 429, { ok: false }, cors);

  try {
    const b = await L.readBody(req);
    if (b.website) return L.send(res, 200, { ok: true }, cors);          // honeypot: bots fill it
    const name = L.clip(b.name, 200), phone = L.clip(b.phone, 40), email = L.clip(b.email, 200);
    if (L.digits(phone).length < 8 && !email) return L.send(res, 400, { ok: false, error: 'phone required' }, cors);

    const now = L.iso();
    const channel = ['wa', 'tg', 'mail'].includes(b.channel) ? b.channel : 'site';
    const utm = {};
    ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid', 'page', 'referrer'].forEach((k) => { if (b[k]) utm[k] = L.clip(b[k], 400); });
    const source = (utm.utm_source && /fb|facebook|meta|ig|instagram/i.test(utm.utm_source)) || utm.fbclid ? 'meta' : 'site';

    // same phone, still open, last 30 days → add to that lead
    const all = await L.listLeads();
    const p8 = L.digits(phone).slice(-8);
    const dup = p8.length === 8 && all.find((x) => L.digits(x.phone).slice(-8) === p8 && !['won', 'lost'].includes(x.stage)
      && Date.now() - Date.parse(x.createdAt) < 30 * 86400 * 1000);
    if (dup) {
      dup.notes = (dup.notes || []).concat([{ id: L.newId(), at: now, text: 'Կրկին հայտ կայքից (' + channel + '): ' + L.clip(b.task, 2000) }]);
      dup.history = (dup.history || []).concat([{ at: now, text: 'Կրկին հայտ կայքից' }]);
      await L.writeLead(dup);
      await L.telegram('🔁 <b>Կրկին հայտ</b>\n' + L.esc(dup.name) + ' · ' + L.esc(dup.phone) + '\n' + L.esc(L.clip(b.task, 300)));
      return L.send(res, 200, { ok: true, id: dup.id, duplicate: true }, cors);
    }

    const lead = L.normalize({ name, phone, email, format: b.format, teamSize: b.teamSize, task: b.task }, L.blank('կայք'));
    lead.channel = channel; lead.source = source; lead.utm = utm; lead.lang = ['hy', 'ru', 'en'].includes(b.lang) ? b.lang : 'hy';
    lead.history = [{ at: now, text: 'Հայտ կայքից · ' + ({ wa: 'WhatsApp', tg: 'Telegram', mail: 'Էլ. փոստ' }[channel] || 'կայք') }];
    // the agent drafts the first message right away (kept on the lead for Taron to copy)
    try {
      const s = await Promise.race([suggest(req, lead, 'first'), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 22000))]);
      lead.chat = [{ id: L.newId(), at: L.iso(), kind: 'agent', mode: 'first', s }];
      lead.draft = s.reply;
    } catch (e) { console.error('[lead draft]', e.message); }
    lead.notified = false;
    await L.writeLead(lead);                      // saved first: the lead is never lost, even if the alert fails
    const fmt = { solo: 'Անհատական 1:1', team: 'Թիմային', unsure: 'Դեռ չգիտի' }[lead.format];
    const sent = await L.telegram('🆕 <b>Նոր հայտ AI թրեյնինգի</b>\n' + L.esc(lead.name) + ' · ' + L.esc(lead.phone) + '\nՁևաչափ՝ ' + fmt
      + (lead.teamSize ? ' (' + L.esc(lead.teamSize) + ')' : '') + '\n' + L.esc(L.clip(lead.task, 500))
      + (lead.draft ? '\n\n✍️ <b>Առաջին նամակը պատրաստ է</b> (CRM-ում՝ «Պատճենել»)։\n\n' + L.esc(lead.draft) : ''));
    if (sent) { lead.notified = true; await L.writeLead(lead); }
    return L.send(res, 200, { ok: true, id: lead.id }, cors);
  } catch (e) {
    console.error('[lead]', e);
    return L.send(res, 500, { ok: false }, cors);
  }
};
