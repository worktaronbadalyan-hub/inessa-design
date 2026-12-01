const { send, readBody, makeToken, passwordOk } = require('./_lib');
const tries = new Map();
module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { ok: false });
  const ip = String(req.headers['x-forwarded-for'] || '').split(',')[0];
  const t = tries.get(ip) || { n: 0, at: Date.now() };
  if (Date.now() - t.at > 15 * 60 * 1000) { t.n = 0; t.at = Date.now(); }
  if (t.n >= 10) return send(res, 429, { ok: false, error: 'Շատ փորձեր։ Փորձեք 15 րոպեից։' });
  const b = await readBody(req);
  if (!passwordOk(b.password)) { t.n++; tries.set(ip, t); await new Promise((r) => setTimeout(r, 600)); return send(res, 401, { ok: false, error: 'Սխալ գաղտնաբառ' }); }
  tries.delete(ip);
  return send(res, 200, { ok: true, token: makeToken() });
};
