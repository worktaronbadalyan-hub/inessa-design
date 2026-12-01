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
    api('GET', '/api/leads').then(function (j) { state.leads = j.leads; state.today = j.today; render(); }).catch(function (e) { if (e.message !== 'login') $app.innerHTML = '<div class="boot">Չհաջողվեց բեռնել՝ ' + esc(e.message) + '</div>'; });
  }
  function render() {
    var due = state.leads.filter(function (l) { return overdue(l) || dueToday(l) || (l.stage === 'new'); }).length;
    $app.innerHTML = '<header class="top"><div class="logo"><i></i><div>AI Training · CRM<small>' + state.leads.length + ' լիդ' + (due ? ' · <span style="color:var(--amber)">' + due + ' գործ այսօր</span>' : '') + '</small></div></div>'
      + '<div class="tabs" role="tablist">' + [['board', 'Կանբան'], ['list', 'Ցուցակ'], ['dash', 'Վահանակ']].map(function (t) { return '<button class="tab' + (state.view === t[0] ? ' on' : '') + '" data-v="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>'
      + '<div class="sp"></div><input class="inp search" id="q" placeholder="Որոնում՝ անուն, հեռախոս…" value="' + esc(state.q) + '">'
      + '<button class="btn pri" id="add">+ Նոր լիդ</button><button class="btn ghost sm hide-m" id="out" title="Ելք">Ելք</button></header><main id="view"></main>';
    $app.querySelectorAll('.tab').forEach(function (b) { b.onclick = function () { state.view = b.dataset.v; localStorage.setItem('tc_view', state.view); render(); }; });
    var q = document.getElementById('q'); q.oninput = function () { state.q = q.value; renderView(); };
    document.getElementById('add').onclick = function () { openDrawer(null); };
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
      + '<div class="meta">' + pr + nd + (l.value ? '<span class="chip mono">' + shortMoney(l.value) + '</span>' : '') + '</div>'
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

  /* ---------- start ---------- */
  setInterval(function () { if (token && !state.open && document.visibilityState === 'visible') api('GET', '/api/leads').then(function (j) { state.leads = j.leads; state.today = j.today; renderView(); }).catch(function () {}); }, 60000);
  if (token) load(); else renderLogin();
})();
