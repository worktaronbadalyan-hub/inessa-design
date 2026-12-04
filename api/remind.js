/* Daily 09:00 Yerevan (Vercel Cron): Telegram digest of follow-ups due today or overdue,
   and new leads nobody has contacted. Also callable by a signed-in user (?preview=1) to see the text. */
const L = require('./_lib');
module.exports = async (req, res) => {
  const cron = L.env.CRON_SECRET && req.headers.authorization === 'Bearer ' + L.env.CRON_SECRET;
  if (!cron && !L.authed(req)) return L.send(res, 401, { ok: false });
  if (cron) { try { await require('./tg').flush(); } catch (e) { console.error('[remind flush]', e); } }
  const leads = (await L.listLeads()).filter((l) => !['won', 'lost'].includes(l.stage));
  const t = L.today();
  const due = leads.filter((l) => l.nextDate && l.nextDate <= t).sort((a, b) => a.nextDate.localeCompare(b.nextDate));
  const fresh = leads.filter((l) => l.stage === 'new');
  if (!due.length && !fresh.length) return L.send(res, 200, { ok: true, sent: false, text: '' });
  const line = (l) => '• ' + L.esc(l.name || l.phone) + (l.nextAction ? ' — ' + L.esc(l.nextAction) : '') + (l.nextDate && l.nextDate < t ? ' ⚠️ ' + l.nextDate : '');
  const text = '☀️ <b>AI թրեյնինգ · այսօրվա լիդերը</b>\n'
    + (due.length ? '\n<b>Հաջորդ քայլ այսօր կամ ուշացած (' + due.length + ')</b>\n' + due.slice(0, 20).map(line).join('\n') + '\n' : '')
    + (fresh.length ? '\n<b>Դեռ կապ չի հաստատվել (' + fresh.length + ')</b>\n' + fresh.slice(0, 20).map((l) => '• ' + L.esc(l.name || l.phone) + ' · ' + L.esc(l.phone)).join('\n') : '');
  const sent = new URL(req.url, 'http://x').searchParams.get('preview') ? false : await L.telegram(text);
  return L.send(res, 200, { ok: true, sent, text });
};
