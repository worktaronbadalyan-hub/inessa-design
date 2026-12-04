/* AI Training · CRM — vanilla JS, no build. Data lives on the server (/api/leads). */
(function () {
  'use strict';
  var STAGES = [
    { id: 'new', hy: 'Նոր հայտ', c: '#7AA7FF' },
    { id: 'contacted', hy: 'Կապ է հաստատվել', c: '#4FD6C8' },
    { id: 'call', hy: 'Զանգ / հանդիպում', c: '#B49BFF' },
    { id: 'offer', hy: 'Առաջարկ ուղարկված', c: '#F2C14E' },
    { id: 'won', hy: 'Վճարված', c: '#C3DE5C' },
    { id: 'lost', hy: 'Մերժում', c: '#FF6B5E' }
  ];
  var ST = {}; STAGES.forEach(function (s) { ST[s.id] = s; });
  var PRODUCTS = [
    { id: '', hy: '— ընտրված չէ —', p: 0 },
    { id: 'L1', hy: 'Մակարդակ 1 · Անհատական կարգավորում', p: 120000 },
    { id: 'L2', hy: 'Մակարդակ 2 · Պրակտիկ', p: 250000 },
    { id: 'L3', hy: 'Մակարդակ 3 · Ավտոմատացում', p: 500000 },
    { id: 'START', hy: 'Թիմ · START', p: 360000 },
    { id: 'GROWTH', hy: 'Թիմ · GROWTH', p: 650000 },
    { id: 'TRANSFORMATION', hy: 'Թիմ · TRANSFORMATION', p: 1710000 },
    { id: 'CUSTOM', hy: 'Այլ / անհատական գին', p: 0 }
  ];
  var PR = {}; PRODUCTS.forEach(function (p) { PR[p.id] = p; });
  var SHORT = { L1: 'Մակ. 1', L2: 'Մակ. 2', L3: 'Մակ. 3', START: 'START', GROWTH: 'GROWTH', TRANSFORMATION: 'TRANSF.', CUSTOM: 'Այլ' };
  var FORMATS = { solo: 'Անհատական 1:1', team: 'Թիմային', unsure: 'Դեռ չգիտի' };
  var SOURCES = { site: 'Կայք', meta: 'Meta գովազդ', instagram: 'Instagram', referral: 'Երաշխավորություն', manual: 'Այլ' };
  var CHANNELS = { wa: 'WhatsApp', tg: 'Telegram', mail: 'Էլ. փոստ', site: 'Կայք', manual: '—' };
  var MONTHS = ['հնվ', 'փտր', 'մրտ', 'ապր', 'մյս', 'հնս', 'հլս', 'օգս', 'սեպ', 'հոկ', 'նոյ', 'դեկ'];

  var state = { leads: [], today: '', view: localStorage.getItem('tc_view') || 'board', q: '', sort: 'createdAt', dir: -1, open: null };
  var token = localStorage.getItem('tc_token') || '';
  var $app = document.getElementById('app');

  /* ---------- helpers ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function money(n) { n = Math.round(Number(n) || 0); return n.toLocaleString('ru-RU').replace(/ /g, ' ') + ' ֏'; }
  function shortMoney(n) { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toFixed(n % 1e6 ? 2 : 0).replace('.', ',') + ' մլն ֏' : n >= 1000 ? Math.round(n / 1000) + ' հազ. ֏' : money(n); }
  function d(iso) { if (!iso) return ''; var x = new Date(iso.length === 10 ? iso + 'T00:00:00' : iso); return x.getDate() + ' ' + MONTHS[x.getMonth()]; }
  function dt(iso) { var x = new Date(iso); return d(iso) + ' ' + String(x.getHours()).padStart(2, '0') + ':' + String(x.getMinutes()).padStart(2, '0'); }
  function ago(iso) { var m = (Date.now() - Date.parse(iso)) / 60000; if (m < 60) return Math.max(1, Math.round(m)) + ' ր'; if (m < 1440) return Math.round(m / 60) + ' ժ'; return Math.round(m / 1440) + ' օր'; }
  function digits(s) { return String(s || '').replace(/\D/g, ''); }
  function addDays(n) { var x = new Date(Date.now() + 4 * 3600e3 + n * 864e5); return x.toISOString().slice(0, 10); }
  function toast(t) { var el = document.getElementById('toast'); el.textContent = t; el.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(function () { el.classList.remove('on'); }, 2200); }
  function isOpen(l) { return l.stage !== 'won' && l.stage !== 'lost'; }
  function overdue(l) { return isOpen(l) && l.nextDate && l.nextDate < state.today; }
  function dueToday(l) { return isOpen(l) && l.nextDate && l.nextDate === state.today; }
  function find(id) { for (var i = 0; i < state.leads.length; i++) if (state.leads[i].id === id) return state.leads[i]; return null; }
  function matches(l) {
    var q = state.q.trim().toLowerCase(); if (!q) return true;
    var hay = [l.name, l.phone, l.email, l.company, l.task, l.teamSize].join(' ').toLowerCase();
    return hay.indexOf(q) >= 0 || (digits(q).length >= 3 && digits(l.phone).indexOf(digits(q)) >= 0);
  }

  function api(method, path, body) {
    return fetch(path, { method: method, headers: { 'content-type': 'application/json', 'x-crm-token': token }, body: body ? JSON.stringify(body) : undefined })
      .then(function (r) {
        if (r.status === 401 && path !== '/api/login') { token = ''; localStorage.removeItem('tc_token'); renderLogin(); throw new Error('login'); }
        return r.json().then(function (j) { if (!r.ok || !j.ok) throw new Error(j.error || 'Սխալ'); return j; });
      });
  }
  function upsert(lead) { var i = state.leads.findIndex(function (x) { return x.id === lead.id; }); if (i >= 0) state.leads[i] = lead; else state.leads.unshift(lead); }

  /* ---------- login ---------- */
  function renderLogin() {
    $app.innerHTML = '<div class="login"><form class="glass" id="lf"><div class="logo"><i></i><div>AI Training · CRM<small>Լիդերի կառավարում</small></div></div>'
      + '<label class="f">Գաղտնաբառ<input class="inp" type="password" id="pw" autocomplete="current-password" autofocus></label>'
      + '<div class="err" id="le"></div><button class="btn pri" type="submit" style="justify-content:center">Մուտք</button></form></div>';
    document.getElementById('lf').onsubmit = function (e) {
      e.preventDefault();
      api('POST', '/api/login', { password: document.getElementById('pw').value }).then(function (j) {
        token = j.token; localStorage.setItem('tc_token', token); load();
      }).catch(function (er) { document.getElementById('le').textContent = er.message; });
    };
  }

  /* ---------- shell ---------- */
  function load() {
    $app.innerHTML = '<div class="boot">Բեռնվում է…</div>';
    api('GET', '/api/leads').then(function (j) { state.leads = j.leads; state.today = j.today; render(); checkTg(); }).catch(function (e) { if (e.message !== 'login') $app.innerHTML = '<div class="boot">Չհաջողվեց բեռնել՝ ' + esc(e.message) + '</div>'; });
  }
  function render() {
    var due = state.leads.filter(function (l) { return overdue(l) || dueToday(l) || (l.stage === 'new'); }).length;
    $app.innerHTML = '<header class="top"><div class="logo"><i></i><div>AI Training · CRM<small>' + state.leads.length + ' լիդ' + (due ? ' · <span style="color:var(--amber)">' + due + ' գործ այսօր</span>' : '') + '</small></div></div>'
      + '<div class="tabs" role="tablist">' + [['board', 'Կանբան'], ['list', 'Ցուցակ'], ['dash', 'Վահանակ']].map(function (t) { return '<button class="tab' + (state.view === t[0] ? ' on' : '') + '" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>'
      + '<div class="sp"></div>' + tgChip() + '<input class="inp search" id="q" placeholder="Որոնում՝ անուն, հեռախոս…" value="' + esc(state.q) + '">'
      + '<button class="btn pri" id="add">+ Նոր լիդ</button><button class="btn ghost sm hide-m" id="out" title="Ելք">Ելք</button></header><main id="view"></main>';
    $app.querySelectorAll('.tab').forEach(function (b) { b.onclick = function () { state.view = b.dataset.v; localStorage.setItem('tc_view', state.view); render(); }; });
    var q = document.getElementById('q'); q.oninput = function () { state.q = q.value; renderView(); };
    document.getElementById('add').onclick = function () { openDrawer(null); };
    var tc = document.getElementById('tgc'); if (tc) tc.onclick = openTg;
    document.getElementById('out').onclick = function () { token = ''; localStorage.removeItem('tc_token'); renderLogin(); };
    renderView();
    if (state.open) { var l = find(state.open); if (l) openDrawer(l, true); }
  }
  function renderView() { var v = document.getElementById('view'); if (!v) return; if (state.view === 'list') renderList(v); else if (state.view === 'dash') renderDash(v); else renderBoard(v); }

  /* ---------- kanban ---------- */
  function cardHtml(l) {
    var pr = l.product ? '<span class="chip lime">' + esc(SHORT[l.product] || l.product) + '</span>' : '<span class="chip">' + esc(FORMATS[l.format] || '') + '</span>';
    var nd = !isOpen(l) ? (l.stage === 'won' && l.paidAt ? '<span class="chip lime">վճ. ' + d(l.paidAt) + '</span>' : '')
      : overdue(l) ? '<span class="chip red">⚠ ' + d(l.nextDate) + '</span>' : dueToday(l) ? '<span class="chip amber">այսօր</span>' : l.nextDate ? '<span class="chip">→ ' + d(l.nextDate) + '</span>' : '';
    return '<div class="card" draggable="true" data-id="' + l.id + '"><b>' + esc(l.name || l.phone || 'Անանուն') + '</b>'
      + '<div class="meta">' + pr + nd + (l.stage === 'new' && l.draft ? '<span class="chip lime">✍️ նամակը պատրաստ է</span>' : '') + (l.value ? '<span class="chip mono">' + shortMoney(l.value) + '</span>' : '') + '</div>'
      + (l.nextAction && isOpen(l) ? '<div class="task">→ ' + esc(l.nextAction) + '</div>' : l.task ? '<div class="task">' + esc(l.task) + '</div>' : '')
      + '<div class="foot"><span>' + esc(l.phone || '') + '</span><span>' + ago(l.createdAt) + '</span></div></div>';
  }
  function renderBoard(v) {
    var list = state.leads.filter(matches);
    v.innerHTML = '<div class="board">' + STAGES.map(function (s) {
      var items = list.filter(function (l) { return l.stage === s.id; });
      items.sort(function (a, b) { return (a.nextDate || '9').localeCompare(b.nextDate || '9') || b.createdAt.localeCompare(a.createdAt); });
      var sum = items.reduce(function (t, l) { return t + (Number(l.value) || 0); }, 0);
      return '<section class="col glass" data-st="' + s.id + '"><div class="colh"><span class="dot" style="background:' + s.c + '"></span>' + s.hy + '<span class="n">' + items.length + '</span></div>'
        + (sum ? '<div class="colsum">' + money(sum) + '</div>' : '')
        + (items.length ? items.map(cardHtml).join('') : '<div class="empty">' + (s.id === 'new' ? 'Նոր հայտեր չկան' : 'Քաշեք քարտը այստեղ') + '</div>') + '</section>';
    }).join('') + '</div>';
    v.querySelectorAll('.card').forEach(function (c) {
      c.onclick = function () { openDrawer(find(c.dataset.id)); };
      c.ondragstart = function (e) { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('drag'); };
      c.ondragend = function () { c.classList.remove('drag'); };
    });
    v.querySelectorAll('.col').forEach(function (col) {
      col.ondragover = function (e) { e.preventDefault(); col.classList.add('over'); };
      col.ondragleave = function () { col.classList.remove('over'); };
      col.ondrop = function (e) { e.preventDefault(); col.classList.remove('over'); moveStage(e.dataTransfer.getData('text/plain'), col.dataset.st); };
    });
  }
  function moveStage(id, st) {
    var l = find(id); if (!l || l.stage === st) return;
    var patch = { stage: st };
    if (st === 'lost') { var why = prompt('Մերժման պատճառը (կարելի է թողնել դատարկ)', l.lostReason || ''); if (why === null) return; patch.lostReason = why; }
    if (st === 'contacted' && l.nextAction === 'Կապ հաստատել') { patch.nextAction = 'Զանգ նշանակել'; patch.nextDate = addDays(1); }
    var old = l.stage; l.stage = st; renderView();
    api('PATCH', '/api/leads?id=' + id, patch).then(function (j) { upsert(j.lead); renderView(); toast(ST[st].hy); if (state.open === id) openDrawer(j.lead, true); })
      .catch(function (e) { l.stage = old; renderView(); toast('Չպահպանվեց՝ ' + e.message); });
  }

  /* ---------- list ---------- */
  function renderList(v) {
    var list = state.leads.filter(matches).slice();
    var k = state.sort, dir = state.dir;
    list.sort(function (a, b) { var x = a[k] == null ? '' : a[k], y = b[k] == null ? '' : b[k]; return (typeof x === 'number' ? x - y : String(x).localeCompare(String(y))) * dir; });
    var cols = [['name', 'Անուն'], ['phone', 'Հեռախոս'], ['stage', 'Փուլ'], ['product', 'Ծրագիր'], ['value', 'Գումար'], ['nextDate', 'Հաջորդ քայլ'], ['source', 'Աղբյուր'], ['createdAt', 'Ստեղծվել է']];
    v.innerHTML = '<div class="glass tw"><table><thead><tr>' + cols.map(function (c) { return '<th data-k="' + c[0] + '">' + c[1] + (k === c[0] ? (dir > 0 ? ' ↑' : ' ↓') : '') + '</th>'; }).join('') + '</tr></thead><tbody>'
      + (list.length ? list.map(function (l) {
        return '<tr data-id="' + l.id + '"><td><b>' + esc(l.name || '—') + '</b><div class="muted" style="font-size:12px">' + esc(FORMATS[l.format] || '') + (l.teamSize ? ' · ' + esc(l.teamSize) : '') + '</div></td>'
          + '<td class="mono">' + esc(l.phone) + '</td><td><span class="chip" style="color:' + ST[l.stage].c + '">' + ST[l.stage].hy + '</span></td>'
          + '<td>' + esc(SHORT[l.product] || '—') + '</td><td class="mono">' + (l.value ? money(l.value) : '—') + '</td>'
          + '<td>' + (isOpen(l) ? '<span' + (overdue(l) ? ' style="color:var(--red)"' : '') + '>' + esc(l.nextAction || '') + (l.nextDate ? ' · ' + d(l.nextDate) : '') + '</span>' : '—') + '</td>'
          + '<td>' + esc(SOURCES[l.source] || '') + '</td><td class="mono muted">' + d(l.createdAt) + '</td></tr>';
      }).join('') : '<tr><td colspan="8" class="muted">Ոչինչ չի գտնվել</td></tr>') + '</tbody></table></div>';
    v.querySelectorAll('th').forEach(function (th) { th.onclick = function () { if (state.sort === th.dataset.k) state.dir *= -1; else { state.sort = th.dataset.k; state.dir = 1; } renderList(v); }; });
    v.querySelectorAll('tbody tr[data-id]').forEach(function (tr) { tr.onclick = function () { openDrawer(find(tr.dataset.id)); }; });
  }

  /* ---------- dashboard ---------- */
  function renderDash(v) {
    var L = state.leads, t = state.today, month = t.slice(0, 7);
    var won = L.filter(function (l) { return l.stage === 'won'; }), lost = L.filter(function (l) { return l.stage === 'lost'; });
    var open = L.filter(isOpen);
    var thisMonth = L.filter(function (l) { return (l.createdAt || '').slice(0, 7) === month; });
    var revenue = won.reduce(function (s, l) { return s + (Number(l.value) || 0); }, 0);
    var revMonth = won.filter(function (l) { return (l.paidAt || '').slice(0, 7) === month; }).reduce(function (s, l) { return s + (Number(l.value) || 0); }, 0);
    var pipe = open.reduce(function (s, l) { return s + (Number(l.value) || 0); }, 0);
    var conv = won.length + lost.length ? Math.round(won.length * 100 / (won.length + lost.length)) : 0;
    var od = L.filter(overdue);
    var todo = L.filter(function (l) { return overdue(l) || dueToday(l) || l.stage === 'new'; })
      .sort(function (a, b) { return (a.nextDate || '').localeCompare(b.nextDate || ''); });

    // leads per week, last 8 weeks
    var weeks = []; for (var i = 7; i >= 0; i--) { var end = Date.now() - i * 7 * 864e5, start = end - 7 * 864e5; weeks.push({ n: L.filter(function (l) { var x = Date.parse(l.createdAt); return x > start && x <= end; }).length, lab: d(new Date(start + 864e5).toISOString()) }); }
    var wmax = Math.max.apply(null, weeks.map(function (w) { return w.n; }).concat([1]));
    function bars(map, labels, color) {
      var rows = Object.keys(map).map(function (k) { return [k, map[k]]; }).filter(function (r) { return r[1]; }).sort(function (a, b) { return b[1] - a[1]; });
      var mx = Math.max.apply(null, rows.map(function (r) { return r[1]; }).concat([1]));
      return rows.length ? '<div class="bars">' + rows.map(function (r, i) { return '<div class="bar"><span>' + esc(labels[r[0]] || r[0] || '—') + '</span><div class="tr"><div class="fl" style="width:' + (r[1] * 100 / mx) + '%;animation-delay:' + i * 60 + 'ms' + (color ? ';background:' + color : '') + '"></div></div><span class="nm">' + r[1] + '</span></div>'; }).join('') + '</div>' : '<div class="muted">Տվյալներ դեռ չկան</div>';
    }
    var bySource = {}, byFormat = {}, revByProduct = {};
    L.forEach(function (l) { bySource[l.source] = (bySource[l.source] || 0) + 1; byFormat[l.format] = (byFormat[l.format] || 0) + 1; });
    won.forEach(function (l) { revByProduct[l.product || 'CUSTOM'] = (revByProduct[l.product || 'CUSTOM'] || 0) + (Number(l.value) || 0); });
    var revRows = Object.keys(revByProduct).sort(function (a, b) { return revByProduct[b] - revByProduct[a]; });
    var rmax = Math.max.apply(null, revRows.map(function (k) { return revByProduct[k]; }).concat([1]));
    var fmax = Math.max.apply(null, STAGES.map(function (s) { return L.filter(function (l) { return l.stage === s.id; }).length; }).concat([1]));

    v.innerHTML = '<div class="kpis">'
      + kpi('Լիդեր այս ամիս', thisMonth.length, 'ընդամենը ' + L.length, '')
      + kpi('Բաց լիդեր', open.length, shortMoney(pipe) + ' պոտենցիալ', '')
      + kpi('Վճարված այս ամիս', shortMoney(revMonth), 'ընդամենը ' + shortMoney(revenue), 'hot')
      + kpi('Կոնվերսիա', conv + '%', won.length + ' վճարված / ' + lost.length + ' մերժում', '')
      + kpi('Ուշացած քայլեր', od.length, od.length ? 'պետք է կապվել' : 'ամեն ինչ ժամանակին է', od.length ? 'warn' : '')
      + '</div><div class="grid2">'
      + '<div class="panel glass"><h3>Այսօր անել (' + todo.length + ')</h3><div class="todo">' + (todo.length ? todo.slice(0, 12).map(function (l) {
        return '<div class="row" data-id="' + l.id + '"><span class="chip" style="color:' + ST[l.stage].c + '">' + ST[l.stage].hy + '</span><div><b>' + esc(l.name || l.phone) + '</b><div class="muted" style="font-size:12px">' + esc(l.stage === 'new' ? 'Կապ հաստատել · ' + (l.phone || '') : l.nextAction || '') + '</div></div><span class="d"' + (overdue(l) ? ' style="color:var(--red)"' : '') + '>' + (l.stage === 'new' ? ago(l.createdAt) + ' առաջ' : d(l.nextDate)) + '</span></div>';
      }).join('') : '<div class="muted">Այսօր անելիք չկա 👌</div>') + '</div></div>'
      + '<div class="panel glass"><h3>Ձագար</h3><div class="funnel">' + STAGES.map(function (s, i) {
        var n = L.filter(function (l) { return l.stage === s.id; }).length;
        return '<div class="st"><div class="w" style="background:' + s.c + ';width:' + Math.max(8, n * 70 / fmax) + '%;animation-delay:' + i * 70 + 'ms">' + n + '</div><span>' + s.hy + '</span></div>';
      }).join('') + '</div></div>'
      + '<div class="panel glass"><h3>Լիդեր ըստ շաբաթների</h3><div class="cols">' + weeks.map(function (w, i) { return '<div class="c"><b>' + (w.n || '') + '</b><i style="height:' + (w.n * 100 / wmax) + '%;animation-delay:' + i * 50 + 'ms"></i><span>' + w.lab + '</span></div>'; }).join('') + '</div></div>'
      + '<div class="panel glass"><h3>Եկամուտ ըստ ծրագրերի</h3>' + (revRows.length ? '<div class="bars">' + revRows.map(function (k, i) { return '<div class="bar"><span>' + esc(SHORT[k] || k) + '</span><div class="tr"><div class="fl" style="width:' + (revByProduct[k] * 100 / rmax) + '%;animation-delay:' + i * 60 + 'ms"></div></div><span class="nm">' + shortMoney(revByProduct[k]) + '</span></div>'; }).join('') + '</div>' : '<div class="muted">Վճարված գործարքներ դեռ չկան</div>') + '</div>'
      + '<div class="panel glass"><h3>Աղբյուրներ</h3>' + bars(bySource, SOURCES, '#7AA7FF') + '</div>'
      + '<div class="panel glass"><h3>Ձևաչափ</h3>' + bars(byFormat, FORMATS, '#B49BFF') + '</div>'
      + '</div>';
    v.querySelectorAll('.todo .row').forEach(function (r) { r.onclick = function () { openDrawer(find(r.dataset.id)); }; });
  }
  function kpi(l, v, s, cls) { return '<div class="kpi glass ' + cls + '"><div class="l">' + l + '</div><div class="v">' + v + '</div><div class="s">' + s + '</div></div>'; }

  /* ---------- drawer (create / edit) ---------- */
  function closeDrawer() { state.open = null; document.getElementById('drawer-root').innerHTML = ''; }
  function opt(map, cur) { return Object.keys(map).map(function (k) { return '<option value="' + k + '"' + (k === cur ? ' selected' : '') + '>' + esc(map[k]) + '</option>'; }).join(''); }
  function openDrawer(l, keepScroll) {
    var isNew = !l;
    if (isNew) l = { name: '', phone: '', email: '', company: '', format: 'unsure', teamSize: '', task: '', source: 'manual', stage: 'new', product: '', value: 0, nextAction: 'Կապ հաստատել', nextDate: state.today, notes: [], history: [], channel: 'manual' };
    state.open = isNew ? null : l.id;
    var root = document.getElementById('drawer-root');
    var prevScroll = keepScroll && root.querySelector('.drawer') ? root.querySelector('.drawer').scrollTop : 0;
    var wa = digits(l.phone);
    var pOpts = PRODUCTS.map(function (p) { return '<option value="' + p.id + '"' + (p.id === (l.product || '') ? ' selected' : '') + '>' + esc(p.hy) + (p.p ? ' — ' + money(p.p) : '') + '</option>'; }).join('');
    root.innerHTML = '<div class="scrim"></div><aside class="drawer" role="dialog" aria-label="Լիդ"><div class="dh"><div style="flex:1"><h2>' + (isNew ? 'Նոր լիդ' : esc(l.name || l.phone || 'Անանուն')) + '</h2>'
      + (isNew ? '' : '<div class="sub">' + esc(SOURCES[l.source] || '') + (l.channel && CHANNELS[l.channel] && l.channel !== 'manual' ? ' · ' + CHANNELS[l.channel] : '') + ' · ստեղծվել է ' + dt(l.createdAt) + '</div>') + '</div>'
      + '<button class="btn ghost sm" id="dx" aria-label="Փակել">✕</button></div><div class="db">'
      + (isNew ? '' : '<div class="stages">' + STAGES.map(function (s) { return '<button class="stg' + (l.stage === s.id ? ' on' + (s.id === 'lost' ? ' lost' : '') : '') + '" data-st="' + s.id + '">' + s.hy + '</button>'; }).join('') + '</div>'
        + '<div class="qa">' + (wa.length >= 8 ? '<a class="btn sm" target="_blank" rel="noopener" href="https://wa.me/' + wa + '">WhatsApp</a><a class="btn sm" href="tel:+' + wa + '">Զանգել</a>' : '')
        + (l.email ? '<a class="btn sm" href="mailto:' + esc(l.email) + '">Էլ. փոստ</a>' : '') + '<button class="btn sm" data-q="1">+1 օր</button><button class="btn sm" data-q="3">+3 օր</button><button class="btn sm" data-q="7">+1 շաբաթ</button></div>')
      + (isNew ? '' : aiHtml(l))
      + '<div class="sec">Հաջորդ քայլ</div><div class="fg"><label class="f">Ինչ անել<input class="inp" name="nextAction" value="' + esc(l.nextAction) + '" placeholder="օր.՝ զանգ, առաջարկ ուղարկել"></label>'
      + '<label class="f">Երբ<input class="inp" type="date" name="nextDate" value="' + esc(l.nextDate || '') + '"></label></div>'
      + '<div class="sec">Կոնտակտ</div><div class="fg"><label class="f">Անուն ազգանուն<input class="inp" name="name" value="' + esc(l.name) + '"></label>'
      + '<label class="f">Հեռախոս<input class="inp" name="phone" inputmode="tel" value="' + esc(l.phone) + '" placeholder="+374 …"></label>'
      + '<label class="f">Էլ. փոստ<input class="inp" name="email" type="email" value="' + esc(l.email) + '"></label>'
      + '<label class="f">Ընկերություն / պաշտոն<input class="inp" name="company" value="' + esc(l.company) + '"></label></div>'
      + '<div class="sec">Հայտ</div><div class="fg"><label class="f">Ձևաչափ<select class="inp" name="format">' + opt(FORMATS, l.format) + '</select></label>'
      + '<label class="f">Աղբյուր<select class="inp" name="source">' + opt(SOURCES, l.source) + '</select></label>'
      + '<label class="f full">Թիմի չափ<input class="inp" name="teamSize" value="' + esc(l.teamSize) + '"></label>'
      + '<label class="f full">Խնդիր / ինչ է ուզում<textarea class="inp" name="task" rows="3">' + esc(l.task) + '</textarea></label></div>'
      + '<div class="sec">Գործարք</div><div class="fg"><label class="f">Ծրագիր<select class="inp" name="product">' + pOpts + '</select></label>'
      + '<label class="f">Գումար, ֏<input class="inp mono" name="value" inputmode="numeric" value="' + (l.value || '') + '"></label>'
      + (l.stage === 'lost' ? '<label class="f full">Մերժման պատճառ<input class="inp" name="lostReason" value="' + esc(l.lostReason || '') + '"></label>' : '') + '</div>'
      + '<div class="qa"><button class="btn pri" id="save">' + (isNew ? 'Ստեղծել' : 'Պահպանել') + '</button>' + (isNew ? '' : '<button class="btn danger" id="del" style="margin-left:auto">Ջնջել</button>') + '</div>'
      + (isNew ? '<label class="f">Առաջին նշում<textarea class="inp" name="note" rows="2"></textarea></label>' :
        '<div class="sec">Նշումներ</div><div style="display:flex;gap:8px"><textarea class="inp" id="nt" rows="2" placeholder="Ինչ քննարկեցինք, ինչ է պետք…"></textarea><button class="btn" id="addn">Ավելացնել</button></div>'
        + (l.notes || []).slice().reverse().map(function (n) { return '<div class="note"><div class="t"><span>' + dt(n.at) + '</span><button class="x" data-n="' + n.id + '" title="Ջնջել">✕</button></div>' + esc(n.text) + '</div>'; }).join('')
        + '<div class="sec">Պատմություն</div><div class="hist">' + (l.history || []).slice().reverse().map(function (h) { return '<div><span>' + dt(h.at) + '</span>' + esc(h.text) + '</div>'; }).join('') + '</div>')
      + '</div></aside>';
    var dr = root.querySelector('.drawer'); dr.scrollTop = prevScroll;
    root.querySelector('.scrim').onclick = closeDrawer; root.querySelector('#dx').onclick = closeDrawer;
    document.onkeydown = function (e) { if (e.key === 'Escape') closeDrawer(); };
    var prodSel = dr.querySelector('[name=product]'), valInp = dr.querySelector('[name=value]');
    prodSel.onchange = function () { var p = PR[prodSel.value]; if (p && p.p) valInp.value = p.p; };
    function collect() { var o = {}; dr.querySelectorAll('[name]').forEach(function (el) { o[el.name] = el.value; }); o.value = Number(String(o.value || '').replace(/\D/g, '')) || 0; return o; }
    dr.querySelector('#save').onclick = function () {
      var o = collect(), b = this; b.disabled = true;
      var p = isNew ? api('POST', '/api/leads', o) : api('PATCH', '/api/leads?id=' + l.id, o);
      p.then(function (j) { upsert(j.lead); toast('Պահպանված է'); render(); openDrawer(j.lead, true); }).catch(function (e) { b.disabled = false; toast(e.message); });
    };
    if (isNew) return;
    bindAi(dr, l);
    dr.querySelectorAll('.stg').forEach(function (b) { b.onclick = function () { moveStage(l.id, b.dataset.st); }; });
    dr.querySelectorAll('[data-q]').forEach(function (b) { b.onclick = function () { dr.querySelector('[name=nextDate]').value = addDays(Number(b.dataset.q)); dr.querySelector('#save').click(); }; });
    dr.querySelector('#del').onclick = function () {
      if (!confirm('Ջնջե՞լ «' + (l.name || l.phone) + '» լիդը։ Վերականգնել հնարավոր չի լինի։')) return;
      api('DELETE', '/api/leads?id=' + l.id).then(function () { state.leads = state.leads.filter(function (x) { return x.id !== l.id; }); closeDrawer(); render(); toast('Ջնջված է'); }).catch(function (e) { toast(e.message); });
    };
    dr.querySelector('#addn').onclick = function () {
      var t = dr.querySelector('#nt').value.trim(); if (!t) return;
      api('PATCH', '/api/leads?id=' + l.id, { note: t }).then(function (j) { upsert(j.lead); openDrawer(j.lead, true); renderView(); }).catch(function (e) { toast(e.message); });
    };
    dr.querySelectorAll('.note .x').forEach(function (b) { b.onclick = function () {
      if (!confirm('Ջնջե՞լ նշումը։')) return;
      api('PATCH', '/api/leads?id=' + l.id, { delNote: b.dataset.n }).then(function (j) { upsert(j.lead); openDrawer(j.lead, true); }).catch(function (e) { toast(e.message); });
    }; });
  }

  /* ---------- Telegram alerts ---------- */
  var tgState = null;
  function tgChip() {
    if (!tgState) return '';
    return tgState.chat ? '<button class="btn sm ghost" id="tgc" title="Ծանուցումներ Telegram-ում">🔔 Telegram</button>'
      : '<button class="btn sm danger" id="tgc">⚠ Ծանուցումներն անջատված են</button>';
  }
  function checkTg() {
    api('GET', '/api/tg').then(function (j) {
      var was = JSON.stringify(tgState); tgState = j; if (JSON.stringify(tgState) !== was && document.getElementById('view')) render();
      if (j.chat) api('POST', '/api/tg', { flush: 1 }).then(function (f) { if (f.sent) toast('Ուշացած ծանուցումներ ուղարկվեցին՝ ' + f.sent); }).catch(function () {});
    }).catch(function () {});
  }
  function openTg() {
    var root = document.getElementById('drawer-root'), on = tgState && tgState.chat, hasTok = tgState && tgState.token;
    root.innerHTML = '<div class="scrim"></div><aside class="drawer" role="dialog"><div class="dh"><div style="flex:1"><h2>Ծանուցումներ Telegram-ում</h2><div class="sub">Ամեն նոր հայտ՝ վայրկյանների ընթացքում, և ամեն առավոտ 09:00-ին՝ օրվա անելիքները</div></div><button class="btn ghost sm" id="dx">✕</button></div><div class="db">'
      + (on ? '<div class="note">✅ Միացված է։ Եթե որևէ ծանուցում չհասնի, CRM-ը կուղարկի այն կրկին՝ հաջորդ բացելիս կամ առավոտյան։</div><button class="btn" id="tgtest">Կրկին միացնել / թեստ</button>'
        : '<div class="note">' + (hasTok ? '1. Բոտը արդեն ավելացված է։ Բացեք այն Telegram-ում և սեղմեք <b>Start</b>։<br>2. Սեղմեք «Միացնել» ներքևում։'
          : '1. Telegram-ում բացեք <b>@BotFather</b> → /newbot → անուն, օր.՝ AI Training Leads։<br>2. Պատճենեք տոկենը, որ կտա BotFather-ը։<br>3. Vercel → <b>training-crm</b> → Settings → Environment Variables → <b>TG_BOT_TOKEN</b> = տոկենը → Save, հետո Deployments → Redeploy։<br>4. Բացեք Ձեր նոր բոտը և սեղմեք <b>Start</b>։<br>5. Վերադարձեք այստեղ և սեղմեք «Միացնել»։') + '</div>'
          + '<button class="btn pri" id="tgtest">Միացնել</button>')
      + '<div class="err" id="tgerr"></div></div></aside>';
    root.querySelector('.scrim').onclick = closeDrawer; root.querySelector('#dx').onclick = closeDrawer;
    root.querySelector('#tgtest').onclick = function () {
      var b = this; b.disabled = true; root.querySelector('#tgerr').textContent = '';
      api('POST', '/api/tg', { connect: 1 }).then(function (j) { toast('Միացված է՝ @' + j.bot); tgState = { token: true, chat: true }; closeDrawer(); render(); })
        .catch(function (e) { b.disabled = false; root.querySelector('#tgerr').textContent = e.message; });
    };
  }

  /* ---------- sales agent ---------- */
  var pending = [];   // screenshots waiting to be sent (data URLs)
  function aiHtml(l) {
    var chat = l.chat || [];
    var h = '<div class="ai"><div class="ai-h"><span class="ai-dot"></span>AI օգնական<span class="muted" style="font-weight:400;margin-left:auto;font-size:12px">պատրաստում է նամակները, ուղարկում եք Դուք</span></div>';
    if (!chat.length) h += '<div class="ai-empty"><button class="btn pri" id="ai_first">✍️ Պատրաստել առաջին նամակը</button></div>';
    h += '<div class="ai-feed">' + chat.map(function (m) {
      if (m.kind === 'in') return '<div class="msg in"><span class="who">Հաճախորդ · ' + dt(m.at) + (m.shots ? ' · 📷 ' + m.shots : '') + '</span>' + esc(m.text) + '<button class="x" data-del="' + m.id + '" title="Ջնջել">✕</button></div>';
      if (m.kind === 'out') return '<div class="msg out"><span class="who">Դուք · ' + dt(m.at) + '</span>' + esc(m.text) + '<button class="x" data-del="' + m.id + '" title="Ջնջել">✕</button></div>';
      if (m.kind === 'ask') return '<div class="msg ask"><span class="who">Հարց ագենտին · ' + dt(m.at) + (m.shots ? ' · 📷 ' + m.shots : '') + '</span>' + esc(m.text) + '</div>';
      var x = m.s || {};
      var chips = (x.stage && ST[x.stage] ? '<span class="chip" style="color:' + ST[x.stage].c + '">' + ST[x.stage].hy + '</span>' : '')
        + (x.nextAction ? '<span class="chip">→ ' + esc(x.nextAction) + ' · ' + d(addDays(x.nextDays || 0)) + '</span>' : '')
        + (x.product ? '<span class="chip lime">' + esc(SHORT[x.product] || x.product) + '</span>' : '');
      return '<div class="sug" data-id="' + m.id + '"><span class="who">✍️ Ագենտ · ' + dt(m.at) + (m.mode === 'first' ? ' · առաջին նամակ' : '') + '<button class="x" data-del="' + m.id + '" title="Ջնջել">✕</button></span>'
        + (x.reply ? '<textarea class="inp rep" rows="' + Math.min(14, Math.max(3, x.reply.split('\n').length + 1)) + '">' + esc(x.reply) + '</textarea>'
          + '<div class="qa"><button class="btn sm pri" data-copy>Պատճենել</button><button class="btn sm" data-sent>✓ Ուղարկեցի</button>'
          + (l.phone && digits(l.phone).length >= 8 ? '<a class="btn sm" data-wa target="_blank" rel="noopener" href="#">Բացել WhatsApp-ով</a>' : '') + '</div>' : '')
        + (x.analysis ? '<div class="why">' + esc(x.analysis) + '</div>' : '')
        + (chips ? '<div style="display:flex;flex-wrap:wrap;gap:5px;align-items:center">' + chips + '<button class="btn sm ghost" data-apply>Կիրառել քայլը</button></div>' : '')
        + '</div>';
    }).join('') + '</div>';
    h += '<div class="ai-busy" id="ai_busy" hidden><span class="spin"></span>Ագենտը մտածում է…</div>';
    h += '<div class="ai-c"><textarea class="inp" id="ai_t" rows="3" placeholder="Տեղադրեք հաճախորդի պատասխանը (կամ Cmd+V՝ սքրինշոթ), կամ գրեք հարց ագենտին…"></textarea>'
      + '<div class="shots" id="ai_shots"></div>'
      + '<div class="qa"><button class="btn sm pri" id="ai_in">Հաճախորդը գրեց → պատասխան</button><button class="btn sm" id="ai_ask">Հարց ագենտին</button>'
      + '<button class="btn sm" id="ai_out">Ես ուղարկեցի</button><label class="btn sm ghost" style="cursor:pointer">📎 Սքրինշոթ<input type="file" id="ai_file" accept="image/*" multiple hidden></label>'
      + (chat.length ? '<button class="btn sm ghost" id="ai_regen" title="Նոր տարբերակ">↻ Այլ տարբերակ</button>' : '') + '</div></div></div>';
    return h;
  }
  function shrink(file) {
    return new Promise(function (ok, no) {
      var r = new FileReader();
      r.onload = function () {
        var img = new Image();
        img.onload = function () {
          var k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas');
          c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', 0.85));
        };
        img.onerror = no; img.src = r.result;
      };
      r.onerror = no; r.readAsDataURL(file);
    });
  }
  function bindAi(dr, l) {
    var box = dr.querySelector('.ai'); if (!box) return;
    var ta = dr.querySelector('#ai_t'), shots = dr.querySelector('#ai_shots');
    function drawShots() {
      shots.innerHTML = pending.map(function (u, i) { return '<span class="shot"><img src="' + u + '" alt=""><button data-rm="' + i + '">✕</button></span>'; }).join('');
      shots.querySelectorAll('[data-rm]').forEach(function (b) { b.onclick = function () { pending.splice(Number(b.dataset.rm), 1); drawShots(); }; });
    }
    drawShots();
    function addFiles(files) {
      Array.prototype.slice.call(files || []).filter(function (f) { return /^image\//.test(f.type); }).slice(0, Math.max(0, 4 - pending.length))
        .forEach(function (f) { shrink(f).then(function (u) { pending.push(u); drawShots(); }); });
    }
    dr.querySelector('#ai_file').onchange = function () { addFiles(this.files); this.value = ''; };
    ta.addEventListener('paste', function (e) { var fs = (e.clipboardData && e.clipboardData.files) || []; if (fs.length) { e.preventDefault(); addFiles(fs); } });
    function run(body) {
      var busy = dr.querySelector('#ai_busy'); busy.hidden = false;
      box.querySelectorAll('button').forEach(function (b) { b.disabled = true; });
      return api('POST', '/api/agent?id=' + l.id, body).then(function (j) {
        pending = []; upsert(j.lead); renderView(); openDrawer(j.lead, true);
        var f = document.querySelector('.ai-feed'); if (f && f.lastElementChild) f.lastElementChild.scrollIntoView({ block: 'nearest' });
      }).catch(function (e) { busy.hidden = true; box.querySelectorAll('button').forEach(function (b) { b.disabled = false; }); toast(e.message); });
    }
    var first = dr.querySelector('#ai_first'); if (first) first.onclick = function () { run({ action: 'first' }); };
    var regen = dr.querySelector('#ai_regen'); if (regen) regen.onclick = function () { run({ action: 'regen' }); };
    dr.querySelector('#ai_in').onclick = function () { if (!ta.value.trim() && !pending.length) { toast('Տեղադրեք հաճախորդի նամակը կամ սքրինշոթը'); return; } run({ action: 'in', text: ta.value, images: pending }); };
    dr.querySelector('#ai_ask').onclick = function () { if (!ta.value.trim() && !pending.length) { toast('Գրեք հարցը'); return; } run({ action: 'ask', text: ta.value, images: pending }); };
    dr.querySelector('#ai_out').onclick = function () { if (!ta.value.trim()) { toast('Տեղադրեք Ձեր ուղարկած նամակը'); return; } run({ action: 'out', text: ta.value }); };
    box.querySelectorAll('[data-del]').forEach(function (b) { b.onclick = function () { if (confirm('Ջնջե՞լ այս գրառումը։')) run({ action: 'del', entry: b.dataset.del }); }; });
    box.querySelectorAll('.sug').forEach(function (card) {
      var m = (l.chat || []).filter(function (x) { return x.id === card.dataset.id; })[0]; if (!m) return;
      var rep = card.querySelector('.rep');
      var cp = card.querySelector('[data-copy]');
      if (cp) cp.onclick = function () {
        var done = function () { cp.textContent = 'Պատճենված ✓'; setTimeout(function () { cp.textContent = 'Պատճենել'; }, 1600); };
        var fb = function () { rep.select(); document.execCommand('copy'); done(); };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(rep.value).then(done, fb); else fb();
      };
      var wa = card.querySelector('[data-wa]');
      if (wa) wa.onclick = function () { wa.href = 'https://wa.me/' + digits(l.phone) + '?text=' + encodeURIComponent(rep.value); };
      var sent = card.querySelector('[data-sent]');
      if (sent) sent.onclick = function () { run({ action: 'out', text: rep.value }); };
      var ap = card.querySelector('[data-apply]');
      if (ap) ap.onclick = function () {
        var x = m.s || {}, patch = {};
        if (x.stage && x.stage !== l.stage) patch.stage = x.stage;
        if (x.nextAction) { patch.nextAction = x.nextAction; patch.nextDate = addDays(x.nextDays || 0); }
        if (x.product && x.product !== l.product && PR[x.product]) { patch.product = x.product; if (!l.value || (PR[l.product] && l.value === PR[l.product].p)) patch.value = PR[x.product].p; }
        if (patch.stage === 'lost') { var why = prompt('Մերժման պատճառը', l.lostReason || ''); if (why === null) return; patch.lostReason = why; }
        api('PATCH', '/api/leads?id=' + l.id, patch).then(function (j) { upsert(j.lead); renderView(); openDrawer(j.lead, true); toast('Կիրառված է'); }).catch(function (e) { toast(e.message); });
      };
    });
  }

  /* ---------- start ---------- */
  setInterval(function () { if (token && !state.open && document.visibilityState === 'visible') api('GET', '/api/leads').then(function (j) { state.leads = j.leads; state.today = j.today; renderView(); }).catch(function () {}); }, 60000);
  if (token) load(); else renderLogin();
})();
