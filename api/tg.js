/* Telegram alerts setup (signed in).
   GET            → { token, chat } — is the bot token set (env TG_BOT_TOKEN) and the chat linked
   POST {connect} → reads the bot's latest messages, links the chat of whoever pressed Start, sends a test
   POST {flush}   → re-sends alerts for leads that were never notified */
const L = require('./_lib');

async function tg(method, body) {
  const r = await fetch('https://api.telegram.org/bot' + L.tgToken() + '/' + method, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}),
  });
  return r.json().catch(() => ({}));
}
const FMT = { solo: 'Անհատական 1:1', team: 'Թիմային', unsure: 'Դեռ չգիտի' };
function alertText(l) {
  return '🆕 <b>Նոր հայտ AI թրեյնինգի</b>\n' + L.esc(l.name) + ' · ' + L.esc(l.phone) + '\nՁևաչափ՝ ' + (FMT[l.format] || '') + (l.teamSize ? ' (' + L.esc(l.teamSize) + ')' : '')
    + '\n' + L.esc(L.clip(l.task, 500)) + (l.draft ? '\n\n✍️ <b>Առաջին նամակը պատրաստ է</b> (CRM-ում)։\n\n' + L.esc(l.draft) : '');
}

async function flush() {
  const leads = (await L.listLeads()).filter((l) => l.notified === false);
  let n = 0;
  for (const l of leads) {
    if (await L.telegram(alertText(l).replace('🆕', '⏰ (ուշացած ծանուցում) 🆕'))) { l.notified = true; await L.writeLead(l); n++; }
  }
  return { pending: leads.length, sent: n };
}

module.exports = async (req, res) => {
  if (!L.authed(req)) return L.send(res, 401, { ok: false, error: 'login' });
  try {
    if (req.method === 'GET') return L.send(res, 200, { ok: true, token: !!L.tgToken(), chat: !!(L.tgToken() && await L.tgChat()) });
    const b = await L.readBody(req);
    if (!L.tgToken()) return L.send(res, 400, { ok: false, error: 'Vercel-ում ավելացրեք TG_BOT_TOKEN և վերաթողարկեք' });
    if (b.connect) {
      const me = await tg('getMe');
      if (!me.ok) return L.send(res, 400, { ok: false, error: 'Բոտի տոկենը սխալ է' });
      await tg('deleteWebhook');
      const up = await tg('getUpdates', { limit: 50, allowed_updates: ['message'] });
      const msgs = (up.result || []).map((u) => u.message).filter((m) => m && m.chat && m.chat.type === 'private');
      const last = msgs[msgs.length - 1];
      if (!last) return L.send(res, 400, { ok: false, error: 'Բացեք @' + me.result.username + ' բոտը Telegram-ում, սեղմեք Start (կամ գրեք ցանկացած բան) և կրկին փորձեք' });
      await L.writeConfig('telegram', { chatId: String(last.chat.id), name: [last.chat.first_name, last.chat.last_name].filter(Boolean).join(' '), at: L.iso() });
      const ok = await L.telegram('✅ <b>Միացված է։</b> Այստեղ կստանաք ամեն նոր հայտ AI թրեյնինգի համար և ամեն առավոտ 09:00-ին՝ օրվա անելիքները։');
      const f = await flush();
      return L.send(res, 200, { ok, bot: me.result.username, name: last.chat.first_name, flushed: f.sent });
    }
    if (b.flush) return L.send(res, 200, Object.assign({ ok: true }, await flush()));
    return L.send(res, 400, { ok: false });
  } catch (e) { console.error('[tg]', e); return L.send(res, 500, { ok: false, error: String(e.message || e) }); }
};
module.exports.flush = flush;
