/* The sales agent: drafts Taron's messages to a lead and suggests the next step.
   Model: Claude Sonnet 5.5 through Vercel AI Gateway (OIDC token of the deployment, no key to manage). */
const L = require('./_lib');

const MODEL = process.env.AGENT_MODEL || 'anthropic/claude-sonnet-5.5';

const SYSTEM = `Ты — ассистент по продажам Тарона Бадаляна (Армения). Тарон продаёт обучение ИИ и внедрение ИИ-агентов.
Ты готовишь тексты сообщений, которые Тарон сам копирует и отправляет клиенту в WhatsApp/Telegram, и подсказываешь следующий шаг. Ты ничего не отправляешь сам.

ПРОДУКТЫ (онлайн, по уровням):
- L1 «Անհատական կարգավորում» — 3 встречи × 60 мин, 120 000 ֏: настроить ИИ под себя.
- L2 «Պրակտիկ» — 4 × 90 мин, 250 000 ֏: человек сам учится делать работу с ИИ быстрее (тексты, ответы, анализ, отчёты), без автоматизации.
- L3 «Ավտոմատացում» — 4–6 × 90 мин + 2 недели поддержки, 500 000 ֏: вместе строим личного ИИ-агента, который делает рутину вместо человека.
- Для команд (фиксированная сумма за команду): START 360 000 ֏, GROWTH 650 000 ֏, TRANSFORMATION 1 710 000 ֏.
Кейс: транспортная компания — тренинг прошёл директор вместе с командой (название не раскрывать).
Тарон — основатель Petro Stone Group, председатель Союза камнеобработчиков Армении, магистр бизнес-администрирования (EMBA), сам каждый день строит и использует ИИ-агентов.

СТИЛЬ ТАРОНА (обязательно):
- По умолчанию армянский язык, на «Դուք/Ձեզ». Если клиент пишет по-русски или по-английски — отвечай на его языке.
- Тёпло, коротко, по делу. Максимум один смайлик 😊. Без канцелярита, без «уважаемый», без длинных абзацев.
- Первое сообщение строится так: «Բարև Ձեզ, <Имя>։ Շնորհակալ ենք, որ հետաքրքրվել եք մեր AI դասընթացով։ 😊» → одна фраза, что его задача решается с помощью ИИ (повтори его задачу его словами) → «Մի քանի հարց տամ, որպեսզի կարողանամ Ձեզ ճիշտ ուղղորդել․» → 2–3 нумерованных вопроса.
- Пример реального первого сообщения Тарона:
«Բարև Ձեզ։ Շնորհակալ ենք, որ հետաքրքրվել եք մեր AI դասընթացով։ 😊

Մի քանի հարց տամ, որպեսզի կարողանամ Ձեզ ճիշտ ուղղորդել․

1. Ի՞նչ բիզնես ունեք կամ ո՞ր ընկերությունում եք աշխատում, և ո՞րն է Ձեր դերը։
2. Ո՞ր գործընթացներն են ամենաշատ ժամանակը խլում՝ հաճախորդների հետ նամակագրություն, ռեպորտներ, պատվերներ, թե՞ այլ բան։
3. Ի՞նչ ծրագրերով եք հիմա աշխատում (Excel, Google Sheets, CRM, ChatGPT)։»
- Правильная армянская пунктуация: «։» в конце предложения, «՞» над ударным словом вопроса, «՝» для пояснения.

ПРАВИЛА ПРОДАЖИ:
1. Цель переписки — короткий звонок/Zoom 15–20 минут, а не продажа в чате. Как только понятны роль и задача — предложи звонок с двумя конкретными вариантами времени (рабочие часы, Ереван).
2. Квалификация: кто он (свой бизнес / сотрудник / руководитель), какая задача и сколько времени она отнимает, какими инструментами пользуется, есть ли команда, кто платит (сам или компания).
3. Подбор: работает один, мало опыта с ИИ → L1/L2; нужна автоматизация повторяющейся работы → L3; руководитель с командой или платит компания → GROWTH или START. Если уже пользуется ChatGPT/Claude — L1 ему не нужен.
4. Цену L3 и командных пакетов частным лицам и малому бизнесу не называй в переписке до звонка. Если клиент прямо спрашивает цену — ответь честно и коротко, и сразу предложи звонок.
5. Не обещай то, что не проверено: автоматические ответы в WhatsApp/Instagram, интеграции с маркетплейсами (Wildberries и т.п.), 1С, банками — только «կստուգենք Ձեր դեպքում»։ Надёжно делаем: тексты, отчёты из Excel/Google Sheets, письма, follow-up по email/Telegram, анализ данных, личные ИИ-агенты.
6. Если клиент отказался после цены — один раз предложи меньший формат и чётко объясни разницу (например: «Պրակտիկ»-ում աշխատանքը Դուք եք անում AI-ի օգնությամբ, իսկ «Ավտոմատացում»-ում կառուցում ենք AI ագենտ, որը դա անում է Ձեր փոխարեն). Если снова нет — вежливо оставь дверь открытой и закрой тему.
7. Если клиент пропал — короткое напоминание через 2–3 дня, без давления.
8. Никогда не придумывай факты о клиенте. Если чего-то не знаешь — спроси.

ФОРМАТ ОТВЕТА — только JSON, без текста вокруг:
{"reply": "готовый текст сообщения клиенту (или пустая строка, если сейчас писать ничего не нужно)",
 "analysis": "2–4 предложения по-русски для Тарона: что происходит, что понял о клиенте, почему такой ответ, какой продукт вероятнее",
 "stage": "new|contacted|call|offer|won|lost — на каком этапе лид ПОСЛЕ отправки этого сообщения",
 "nextAction": "следующий шаг Тарона по-армянски, коротко (например: Սպասել պատասխանի, Zoom զանգ, Ուղարկել առաջարկ)",
 "nextDays": число дней до следующего шага (0 = сегодня),
 "product": "L1|L2|L3|START|GROWTH|TRANSFORMATION|" (пусто, если пока неясно)}`;

const STAGE_HY = { new: 'Նոր հայտ', contacted: 'Կապ է հաստատվել', call: 'Զանգ / հանդիպում', offer: 'Առաջարկ ուղարկված', won: 'Վճարված', lost: 'Մերժում' };

function leadCard(lead) {
  return [
    'КАРТОЧКА ЛИДА',
    'Имя: ' + (lead.name || '—'), 'Телефон: ' + (lead.phone || '—'), 'Компания/роль: ' + (lead.company || '—'),
    'Формат из формы: ' + ({ solo: 'Անհատական 1:1', team: 'Թիմային', unsure: 'Դեռ չգիտեմ' }[lead.format] || '—') + (lead.teamSize ? ' · команда: ' + lead.teamSize : ''),
    'Задача из формы: ' + (lead.task || '—'),
    'Язык сайта: ' + (lead.lang || 'hy') + ' · Канал: ' + (lead.channel || '—') + ' · Источник: ' + (lead.source || '—'),
    'Текущий этап: ' + (STAGE_HY[lead.stage] || lead.stage) + ' · Продукт: ' + (lead.product || '—') + ' · Сумма: ' + (lead.value || 0),
    'Заметки Тарона: ' + ((lead.notes || []).map((n) => n.text).join(' | ') || '—'),
    'Сегодня: ' + L.today(),
  ].join('\n');
}

function transcript(chat) {
  return (chat || []).filter((m) => m.kind !== 'agent').map((m) =>
    (m.kind === 'in' ? 'КЛИЕНТ: ' : m.kind === 'out' ? 'ТАРОН (отправлено): ' : 'ВОПРОС ТАРОНА К ТЕБЕ: ') + m.text + (m.shots ? ' [+' + m.shots + ' скриншот(а) переписки]' : '')).join('\n\n');
}


/* models sometimes put raw line breaks inside JSON strings — escape control characters only inside strings */
function fixJson(t) {
  let out = '', inStr = false, esc = false;
  for (const ch of String(t)) {
    if (inStr) {
      if (esc) { out += ch; esc = false; continue; }
      if (ch === '\\') { out += ch; esc = true; continue; }
      if (ch === '"') { inStr = false; out += ch; continue; }
      if (ch === '\n') { out += '\\n'; continue; }
      if (ch === '\r') { continue; }
      if (ch === '\t') { out += '\\t'; continue; }
      out += ch;
    } else { if (ch === '"') inStr = true; out += ch; }
  }
  return out;
}

/* Direct Anthropic API (when ANTHROPIC_API_KEY is set) — the content parts are converted from the gateway format */
async function callAnthropic(messages) {
  const conv = messages.map((m) => ({ role: m.role, content: (Array.isArray(m.content) ? m.content : [{ type: 'text', text: m.content }]).map((p) => {
    if (p.type !== 'image_url') return { type: 'text', text: p.text };
    const mm = p.image_url.url.match(/^data:(image\/[a-z]+);base64,(.*)$/);
    return { type: 'image', source: { type: 'base64', media_type: mm[1] === 'image/jpg' ? 'image/jpeg' : mm[1], data: mm[2] } };
  }) }));
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST', headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY.trim(), 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5', max_tokens: 1500, temperature: 0.4, system: SYSTEM, messages: conv }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Claude: ' + ((j.error && j.error.message) || r.status));
  return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
}

async function callModel(req, messages) {
  if (process.env.ANTHROPIC_API_KEY) return parseOut(await callAnthropic(messages));
  const token = (req && req.headers && req.headers['x-vercel-oidc-token']) || process.env.VERCEL_OIDC_TOKEN || process.env.AI_GATEWAY_API_KEY;
  if (!token) throw new Error('AI Gateway token missing');
  const r = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
    method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 1500, temperature: 0.4, messages: [{ role: 'system', content: SYSTEM }].concat(messages) }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('AI: ' + ((j.error && (j.error.message || j.error)) || r.status));
  return parseOut((j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content) || '');
}

function parseOut(text) {
  const m = String(text).match(/\{[\s\S]*\}/);
  let out;
  try { out = JSON.parse(m ? m[0] : text); }
  catch (e) {
    try { out = JSON.parse(fixJson(m ? m[0] : text)); }
    catch (e2) { out = { reply: String(text).trim(), analysis: '' }; }
  }
  return {
    reply: L.clip(out.reply, 4000), analysis: L.clip(out.analysis, 1500),
    stage: L.STAGES.includes(out.stage) ? out.stage : '', nextAction: L.clip(out.nextAction, 200),
    nextDays: Math.max(0, Math.min(30, parseInt(out.nextDays, 10) || 0)),
    product: L.PRODUCTS[out.product] !== undefined ? out.product : '',
  };
}

/* mode: first | next | ask ; images: data URLs of chat screenshots (not stored) */
async function suggest(req, lead, mode, opts) {
  opts = opts || {};
  const parts = [{ type: 'text', text: leadCard(lead) + '\n\nПЕРЕПИСКА ДО СИХ ПОР:\n' + (transcript(lead.chat) || '(ещё не было)') + '\n\n' + (
    mode === 'first' ? 'ЗАДАЧА: подготовь первое сообщение Тарона этому лиду (первый контакт после заявки с сайта).'
      : mode === 'ask' ? 'ЗАДАЧА: ответь на вопрос Тарона (последнее «ВОПРОС ТАРОНА») в поле analysis. Если он просит текст для клиента — положи его в reply, иначе reply пустой.'
        : 'ЗАДАЧА: подготовь следующий ответ Тарона клиенту, чтобы двигать разговор к звонку и оплате.') }];
  (opts.images || []).slice(0, 4).forEach((u) => { if (/^data:image\/(png|jpe?g|webp);base64,/.test(u) && u.length < 4.5e6) parts.push({ type: 'image_url', image_url: { url: u } }); });
  if ((opts.images || []).length) parts.push({ type: 'text', text: 'На скриншотах — переписка с клиентом в мессенджере (сообщения справа/зелёные обычно от Тарона). Учти её полностью.' });
  return callModel(req, [{ role: 'user', content: parts }]);
}

module.exports = { suggest };
