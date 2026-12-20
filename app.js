{
const DEFAULT_API = 'https://script.google.com/macros/s/AKfycbw0JsKVMpy39ajhli-UrlZrnHKmi2x0ybxbJXPKdZWF9_m5mMUug51H2037FLy7TOk2/exec';
const S = { api: DEFAULT_API, key: '', d: null, flowFilter: '全部', flowQ: '', editBudget: false };
try { S.key = localStorage.getItem('zb_key') || ''; const c = JSON.parse(localStorage.getItem('zb_cache') || 'null'); if (c) S.d = c; } catch (e) {}

// ---------- 小工具 ----------
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const dstr = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const today = () => dstr(new Date());
const dnum = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
const ddiff = (a, b) => dnum(b) - dnum(a);
const fromNum = n => { const d = new Date(n * 864e5); return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); };
const addD = (s, n) => fromNum(dnum(s) + n);
const usd = (n, dp = 0) => (n < 0 ? '−' : '') + '$' + Math.abs(+n || 0).toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const usd2 = n => usd(n, 2);
const money = v => { if (typeof v === 'number') return v; const t = String(v ?? '').replace(/[$,\s]/g, ''); const neg = /^\(.*\)$/.test(t) || t.startsWith('-') || t.startsWith('−'); const n = parseFloat(t.replace(/[()\-−]/g, '')) || 0; return neg ? -n : n; };
const toast = (m, ms = 2200) => { const t = $('toast'); t.textContent = m; t.style.display = 'block'; clearTimeout(toast.h); toast.h = setTimeout(() => t.style.display = 'none', ms); };
const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
const md = s => { const [, m, d] = String(s).slice(0, 10).split('-').map(Number); return m + '月' + d + '日'; };
const uid = () => Math.random().toString(36).slice(2, 10);
const isXfer = r => /转账/.test(r['类型'] || '');
const isBiz = r => /商业|business/i.test(r['账户'] || '');
const PAYTYPES = /工资|差旅|提成|补助|报销|奖励|餐补|车补/;

// ---------- 接口 ----------
async function apiGet() { const r = await fetch(S.api + '?t=' + encodeURIComponent(S.key)); const j = await r.json(); if (!j.ok) throw new Error(j.error); return j; }
async function apiPost(body) { const r = await fetch(S.api, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({}, body, { t: S.key })) }); const j = await r.json(); if (!j.ok) throw new Error(j.error); return j; }
async function load(quiet) {
  try { S.d = await apiGet(); try { localStorage.setItem('zb_cache', JSON.stringify(S.d)); } catch (e) {} render(); if (!quiet) toast('已同步'); }
  catch (e) { if (String(e.message).includes('密钥')) showLogin(e.message); else if (!quiet) toast('同步失败：' + e.message, 3500); }
}

// ---------- 数据加工 ----------
function data() {
  const d = S.d || {};
  const set = {}; (d['设置'] || []).forEach(r => set[r['键']] = r['值']);
  const flow = (d['流水'] || []).map(r => Object.assign({}, r, { _a: money(r['金额']), _d: String(r['日期'] || '').slice(0, 10), _src: '银行' })).filter(r => r._d);
  const cash = (d['现金'] || []).map(r => Object.assign({}, r, { _a: money(r['金额']), _d: String(r['日期'] || '').slice(0, 10), _src: '现金', '账户': '现金' })).filter(r => r._d);
  const all = flow.concat(cash).sort((a, b) => b._d.localeCompare(a._d));
  const bal = (d['余额'] || []).map(r => Object.assign({}, r, { _a: money(r['余额']) }));
  const bills = (d['固定账单'] || []).map(r => ({ 名称: r['名称'], 金额: Math.abs(money(r['金额'])), 日: parseInt(r['每月几号'], 10) || 1, 类别: r['类别'] || '', 备注: r['备注'] || '' })).filter(b => b.名称);
  const budget = (d['预算'] || []).map(r => ({ 类别: r['类别'], 额度: money(r['每期额度']) })).filter(b => b.类别);
  const goals = (d['目标'] || []).map(r => ({ 名称: r['名称'], 目标: money(r['目标金额']), 已存: money(r['已存']), 开始: String(r['开始日期'] || '').slice(0, 10) })).filter(g => g.名称);
  const tl = (d['时间线'] || []).map(r => ({ 日期: String(r['日期'] || '').slice(0, 10), 事项: r['事项'], 状态: r['状态'] || '' })).filter(t => t.事项);
  const paydays = String(set['发薪日'] || '1,16').split(/[,，\s]+/).map(Number).filter(n => n >= 1 && n <= 31).sort((a, b) => a - b);
  return { set, flow, cash, all, bal, bills, budget, goals, tl, paydays: paydays.length ? paydays : [1, 16], now: d.now };
}
// 发薪周期：上一个发薪日（含今天）到下一个发薪日前一天
function periodOf(day, paydays) {
  const [y, m] = day.split('-').map(Number);
  const cands = [];
  for (let k = -1; k <= 1; k++) { const yy = new Date(Date.UTC(y, m - 1 + k, 1)); paydays.forEach(p => { const last = new Date(Date.UTC(yy.getUTCFullYear(), yy.getUTCMonth() + 1, 0)).getUTCDate(); cands.push(yy.getUTCFullYear() + '-' + pad(yy.getUTCMonth() + 1) + '-' + pad(Math.min(p, last))); }); }
  cands.sort();
  let start = cands[0], next = cands[cands.length - 1];
  for (let i = 0; i < cands.length; i++) { if (cands[i] <= day) start = cands[i]; else { next = cands[i]; break; } }
  return { start, next, end: addD(next, -1), left: ddiff(day, next) };
}
function billDates(b, from, to) { // from 含，to 不含
  const out = []; let [y, m] = from.split('-').map(Number); m--;
  for (let k = 0; k < 4; k++) { const dt = new Date(Date.UTC(y, m + k, 1)); const last = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate(); const s = dt.getUTCFullYear() + '-' + pad(dt.getUTCMonth() + 1) + '-' + pad(Math.min(b.日, last)); if (s >= from && s < to) out.push(s); }
  return out;
}
function billPaid(b, due, flow) { return flow.some(r => r._a < 0 && Math.abs(Math.abs(r._a) - b.金额) <= 1 && Math.abs(ddiff(due, r._d)) <= 5); }
function fundBalance(g, P, paydays) {
  const per = money(S.dd.set['每期存买车基金']); if (!g.开始 || !per) return g.已存;
  let n = 0, p = periodOf(g.开始, paydays).start; const now = P.start;
  while (p <= now && n < 200) { n++; p = periodOf(addD(periodOf(p, paydays).next, 0), paydays).start; if (p === periodOf(addD(p, -1), paydays).start) break; }
  return g.已存 + per * n;
}
function spendIn(D, from, to) { // 不含转账、不含商业账户
  return D.all.filter(r => r._a < 0 && !isXfer(r) && !isBiz(r) && r._d >= from && r._d < to);
}

// ---------- 首页 ----------
function renderHome() {
  const D = S.dd, t = today(), P = periodOf(t, D.paydays);
  const personal = D.bal.filter(r => !isBiz(r));
  const onHand = personal.reduce((a, r) => a + r._a, 0);
  const cashNet = D.cash.reduce((a, r) => a + r._a, 0);
  const upcoming = [];
  D.bills.forEach(b => billDates(b, t, P.next).forEach(due => { if (!billPaid(b, due, D.flow)) upcoming.push({ b, due }); }));
  // 时间线里写了金额、要交/付/还的一次性款项，也算进发薪前要扣
  D.tl.filter(x => x.状态 !== '完成' && x.日期 >= t && x.日期 < P.next && /交|付|还/.test(x.事项 || '')).forEach(x => { const m = String(x.事项).match(/\$\s?([\d,]+(?:\.\d+)?)/); if (m) upcoming.push({ b: { 名称: x.事项, 金额: money(m[1]), 类别: '一次性' }, due: x.日期 }); });
  const billSum = upcoming.reduce((a, x) => a + x.b.金额, 0);
  const g = D.goals[0]; const fund = g ? fundBalance(g, P, D.paydays) : 0;
  const can = onHand + cashNet - billSum - fund;
  const perDay = P.left > 0 ? can / P.left : can;
  const nd = new Date(dnum(P.next) * 864e5);
  // 新鲜度
  const upd = D.bal.map(r => String(r['更新时间'] || '')).filter(Boolean).sort().pop() || (D.flow[0] && D.flow.map(r => r._d).sort().pop()) || '';
  const age = upd ? (Date.now() - new Date(upd.replace(' ', 'T') + (upd.length > 10 ? ':00' : 'T12:00:00') + '-07:00').getTime()) / 3600e3 : null;
  const ageTxt = age == null ? '还没有流水，去让银行助手"更新流水"' : age < 1 ? '流水更新于刚刚' : age < 24 ? `流水更新于 ${Math.round(age)} 小时前` : `流水更新于 ${Math.floor(age / 24)} 天前，该更新了`;
  const isPayday = D.paydays.includes(+t.slice(8)) && !D.flow.some(r => r._d === t && PAYTYPES.test(r['类型'] || ''));
  const recent = D.all.slice(0, 6);
  $('home').innerHTML = `
    <div class="top"><div class="brand"><i></i>账本</div><div class="date">${md(t)} ${WD[new Date().getDay()]}</div></div>
    <div class="hero">
      <div class="l">到下次发薪前还能花</div>
      <div class="big num${can < 0 ? ' neg' : ''}">${usd(can)}</div>
      <span class="chip${can < 0 ? ' red' : ''}">${P.left} 天后发工资</span>
      <div class="rate num">${[['每天', 1], ['每周', 7], ['每月', 30]].map(([k, n]) => `<div class="${perDay < 0 ? 'red' : ''}"><small>${k}</small><b>${usd(Math.max(0, perDay) * n)}</b></div>`).join('')}</div>
      <div class="calc num">账上 ${usd(onHand)}${cashNet ? ` + 现金 ${usd(cashNet)}` : ''} − 发薪前要扣 ${usd(billSum)}${fund ? ` − 买车基金 ${usd(fund)}` : ''}</div>
      ${!personal.length ? '<div class="calc">还没有账户余额，银行助手更新一次流水就有了</div>' : ''}
    </div>
    ${isPayday ? '<div class="card" style="background:var(--mintbg);color:var(--mintd);font-weight:600">今天发工资，记得让银行助手"更新流水"</div>' : ''}
    ${g ? `<div class="card"><h3><span>${esc(g.名称)}</span><span class="num">${usd(fund)} / ${usd(g.目标)}</span></h3><div class="bar"><i style="width:${Math.min(100, g.目标 ? fund / g.目标 * 100 : 0)}%"></i></div></div>` : ''}
    ${upcoming.length ? `<div class="card"><h3><span>发薪前要扣</span><span class="num">${usd(billSum)}</span></h3>${upcoming.sort((a, b) => a.due.localeCompare(b.due)).map(x => `<div class="tx"><div>${esc(x.b.名称)}<small>${md(x.due)}${x.b.类别 ? ' · ' + esc(x.b.类别) : ''}</small></div><b class="num">${usd2(x.b.金额)}</b></div>`).join('')}</div>` : ''}
    <div class="card"><h3><span>最近</span><button class="ghost" data-go="flow">全部 ›</button></h3>
      ${recent.map(txRow).join('') || '<div class="empty">还没有流水</div>'}</div>
    <div class="fresh${age != null && age > 24 ? ' stale' : ''}">${esc(ageTxt)}</div>`;
  bindGo('home');
}
const txRow = r => `<div class="tx"><div>${esc(r['付款方/摘要'] || r['备注'] || r['类型'] || '')}<small>${md(r._d)} · ${esc(shortAcct(r['账户']))}${r['类型'] ? ' · ' + esc(r['类型']) : ''}</small></div><b class="num ${r._a > 0 ? 'in' : 'out'}">${r._a > 0 ? '+' : '−'}${usd2(Math.abs(r._a)).replace('−', '')}</b></div>`;
const shortAcct = a => String(a || '').replace(/支票/, '').replace(/\s+/g, ' ').trim();
function bindGo(id) { $(id).querySelectorAll('[data-go]').forEach(b => b.onclick = () => show(b.dataset.go)); }

// ---------- 预算 ----------
function renderBudget() {
  const D = S.dd, t = today(), P = periodOf(t, D.paydays);
  const sp = spendIn(D, P.start, P.next);
  const byCat = {}; sp.forEach(r => { const k = r['类型'] || '未分类'; byCat[k] = (byCat[k] || 0) - r._a; });
  // 近 90 天出现过的类别
  const seen = {}; spendIn(D, addD(t, -90), addD(t, 1)).forEach(r => seen[r['类型'] || '未分类'] = 1);
  const cats = D.budget.map(b => b.类别).concat(Object.keys(byCat).filter(k => !D.budget.some(b => b.类别 === k)));
  const totB = D.budget.reduce((a, b) => a + b.额度, 0), totS = Object.values(byCat).reduce((a, v) => a + v, 0);
  const g = D.goals[0], per = money(D.set['每期存买车基金']);
  if (S.editBudget) {
    const all = [...new Set(D.budget.map(b => b.类别).concat(Object.keys(seen)))];
    $('budget').innerHTML = `<div class="top"><div class="brand"><i></i>编辑预算</div><button class="ghost" id="bCancel">取消</button></div>
      <p class="period">每个发薪周期（半个月）每一类最多花多少。留空就是不设预算。</p>
      <div id="bRows">${all.map(c => { const b = D.budget.find(x => x.类别 === c); return `<div class="ed" style="grid-template-columns:1fr 110px 36px"><input value="${esc(c)}" data-k="c"><input inputmode="decimal" value="${b ? b.额度 : ''}" placeholder="额度" data-k="v"><button class="x" data-del>×</button></div>`; }).join('')}</div>
      <button class="ghost" id="bAdd">+ 加一类</button>
      <label for="bFund">每期存进买车基金</label><input id="bFund" inputmode="decimal" value="${per || ''}" placeholder="比如 250">
      <p style="margin-top:14px"><button class="pri" id="bSave" style="width:100%">保存</button></p>`;
    const wire = () => $('bRows').querySelectorAll('[data-del]').forEach(b => b.onclick = () => b.parentNode.remove());
    wire();
    $('bAdd').onclick = () => { $('bRows').insertAdjacentHTML('beforeend', `<div class="ed" style="grid-template-columns:1fr 110px 36px"><input data-k="c" placeholder="类别"><input inputmode="decimal" placeholder="额度" data-k="v"><button class="x" data-del>×</button></div>`); wire(); };
    $('bCancel').onclick = () => { S.editBudget = false; renderBudget(); };
    $('bSave').onclick = async () => {
      const rows = [...$('bRows').children].map(r => ({ '类别': r.querySelector('[data-k=c]').value.trim(), '每期额度': parseFloat(r.querySelector('[data-k=v]').value) || '' })).filter(r => r['类别'] && r['每期额度'] !== '');
      try { await apiPost({ a: 'tab', tab: '预算', rows }); await apiPost({ a: 'setting', settings: { '每期存买车基金': parseFloat($('bFund').value) || 0 } }); S.editBudget = false; toast('预算已保存'); load(true); }
      catch (e) { toast('没存上：' + e.message, 3500); }
    };
    return;
  }
  const row = c => { const b = D.budget.find(x => x.类别 === c), s = byCat[c] || 0; if (!b) return `<div class="cat"><div class="h"><b>${esc(c)}</b><span class="num">${usd(s)} · 没设预算</span></div></div>`; const r = b.额度 ? s / b.额度 : 0; return `<div class="cat${r > 1 ? ' over' : r >= .8 ? ' warn' : ''}"><div class="h"><b>${esc(c)}</b><span class="num">${usd(s)} / ${usd(b.额度)}${r > 1 ? ' · 超 ' + usd(s - b.额度) : ''}</span></div><div class="bar"><i style="width:${Math.min(100, r * 100)}%"></i></div></div>`; };
  $('budget').innerHTML = `<div class="top"><div class="brand"><i></i>预算</div><button class="ghost" id="bEdit">编辑</button></div>
    <p class="period">${md(P.start)} – ${md(P.end)} · 还剩 ${P.left} 天</p>
    <div class="tot"><div><div class="l">本期已花${totB ? ' / 预算' : ''}</div><div class="big num">${usd(totS)}${totB ? ` <span style="font-size:16px;opacity:.7">/ ${usd(totB)}</span>` : ''}</div></div>${totB ? `<div style="font-size:13px;opacity:.8">${totB - totS >= 0 ? '还剩 ' + usd(totB - totS) : '超了 ' + usd(totS - totB)}</div>` : ''}</div>
    ${cats.length ? cats.map(row).join('') : '<div class="empty">这一期还没有花销。点右上角"编辑"设每一类的额度。</div>'}
    ${g && per ? `<div class="cat"><div class="h"><b>${esc(g.名称)}</b><span class="num">每期存 ${usd(per)}</span></div></div>` : ''}
    <p class="empty" style="margin-top:10px">只算私人账户和现金，不算商业账户和自己账户之间的转账。</p>`;
  $('bEdit').onclick = () => { S.editBudget = true; renderBudget(); };
}

// ---------- 流水 ----------
function renderFlow() {
  const D = S.dd, f = S.flowFilter, q = S.flowQ.trim().toLowerCase();
  const list = D.all.filter(r => (f === '全部' || (f === '私人' && !isBiz(r) && r._src === '银行') || (f === '商业' && isBiz(r)) || (f === '现金' && r._src === '现金')) && (!q || [r['付款方/摘要'], r['类型'], r['备注'], r['账户']].join(' ').toLowerCase().includes(q)));
  const months = {}; list.forEach(r => { const k = r._d.slice(0, 7); (months[k] = months[k] || []).push(r); });
  $('flow').innerHTML = `<div class="top"><div class="brand"><i></i>流水</div><button class="ghost" id="fCash">+ 记现金</button></div>
    <div id="cashForm"></div>
    <input id="fq" type="search" placeholder="搜商户、类别、备注" value="${esc(S.flowQ)}">
    <div class="seg">${['全部', '私人', '商业', '现金'].map(x => `<button data-f="${x}" class="${x === f ? 'on' : ''}">${x}</button>`).join('')}</div>
    ${Object.keys(months).sort().reverse().map(m => { const rs = months[m]; const inn = rs.filter(r => r._a > 0 && !isXfer(r)).reduce((a, r) => a + r._a, 0), out = rs.filter(r => r._a < 0 && !isXfer(r)).reduce((a, r) => a - r._a, 0); return `<div class="mhead"><span>${+m.slice(5)}月</span><span class="num">进 ${usd(inn)} · 出 ${usd(out)}</span></div>${rs.slice(0, 300).map(r => r._src === '现金' ? txRow(r).replace('</b></div>', `</b></div>`).replace('<div class="tx">', `<div class="tx" data-cash="${esc(r['ID'])}">`) : txRow(r)).join('')}`; }).join('') || '<div class="empty">没有符合的流水</div>'}`;
  $('fq').oninput = e => { S.flowQ = e.target.value; const pos = e.target.selectionStart; renderFlow(); const n = $('fq'); n.focus(); n.setSelectionRange(pos, pos); };
  $('flow').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.flowFilter = b.dataset.f; renderFlow(); });
  $('flow').querySelectorAll('[data-cash]').forEach(el => el.onclick = async () => { if (!confirm('删掉这笔现金记录？')) return; try { await apiPost({ a: 'cash', row: { 'ID': el.dataset.cash, '删除': 1 } }); toast('已删'); load(true); } catch (e) { toast('没删掉：' + e.message); } });
  $('fCash').onclick = () => {
    $('cashForm').innerHTML = `<div class="card" style="margin:0 0 12px">
      <div class="seg" id="cDir"><button class="on" data-d="-1">花出去</button><button data-d="1">收到现金</button><button data-d="-2">存进银行</button></div>
      <div class="g2"><div><label for="cDate">日期</label><input id="cDate" type="date" value="${today()}"></div><div><label for="cAmt">金额</label><input id="cAmt" inputmode="decimal" placeholder="0.00"></div></div>
      <label for="cType">类别</label><input id="cType" list="cTypes" placeholder="吃饭、油费、提成…">
      <datalist id="cTypes">${[...new Set(D.all.map(r => r['类型']).filter(Boolean))].map(x => `<option value="${esc(x)}">`).join('')}</datalist>
      <label for="cNote">备注</label><input id="cNote">
      <p style="margin-top:12px"><button class="pri" id="cGo" style="width:100%">保存</button></p></div>`;
    let dir = -1;
    $('cDir').querySelectorAll('button').forEach(b => b.onclick = () => { dir = +b.dataset.d; $('cDir').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); if (dir === -2) $('cType').value = '转账'; });
    $('cGo').onclick = async () => {
      const a = parseFloat($('cAmt').value); if (!a) return toast('金额要填');
      const row = { 'ID': uid(), '日期': $('cDate').value, '金额': (dir > 0 ? 1 : -1) * Math.abs(a), '类型': dir === -2 ? '转账' : $('cType').value.trim(), '备注': ($('cNote').value.trim() || (dir === -2 ? '现金存进银行' : '')) };
      try { await apiPost({ a: 'cash', row }); toast('记上了'); $('cashForm').innerHTML = ''; load(true); } catch (e) { toast('没存上：' + e.message, 3500); }
    };
  };
}

// ---------- 规划 ----------
function renderPlan() {
  const D = S.dd, t = today();
  // 八周预测
  const personal = D.bal.filter(r => !isBiz(r)); let bal = personal.reduce((a, r) => a + r._a, 0) + D.cash.reduce((a, r) => a + r._a, 0);
  const net = money(D.set['每期工资到手']) || 0, cashIn = money(D.set['每期现金收入']) || 0;
  const perBudget = D.budget.reduce((a, b) => a + b.额度, 0);
  const weeks = []; let day = t, wkEnd = addD(t, 7);
  for (let i = 0; i < 56; i++) {
    const dd = addD(t, i + 1);
    if (D.paydays.includes(+dd.slice(8))) bal += net + cashIn;
    D.bills.forEach(b => billDates(b, dd, addD(dd, 1)).forEach(() => bal -= b.金额));
    bal -= perBudget / 15;
    if ((i + 1) % 7 === 0) weeks.push({ end: dd, bal });
  }
  const mx = Math.max(...weeks.map(w => Math.abs(w.bal)), 1), H = 150, W = 320, bw = W / weeks.length;
  const zeroY = weeks.some(w => w.bal < 0) ? H / 2 : H - 18;
  const scale = (zeroY - 14) / mx;
  const chart = `<svg viewBox="0 0 ${W} ${H + 18}" width="100%" role="img" aria-label="往后八周每周末余额预测">
    <line x1="0" x2="${W}" y1="${zeroY}" y2="${zeroY}" stroke="#dfe5ef"/>
    ${weeks.map((w, i) => { const h = Math.abs(w.bal) * scale, y = w.bal >= 0 ? zeroY - h : zeroY; return `<rect x="${i * bw + 6}" y="${y}" width="${bw - 12}" height="${Math.max(2, h)}" rx="5" fill="${w.bal >= 0 ? '#2fc59a' : '#ef5b5b'}"/><text x="${i * bw + bw / 2}" y="${w.bal >= 0 ? y - 4 : y + h + 12}" text-anchor="middle">${Math.round(w.bal / 100) / 10}k</text><text x="${i * bw + bw / 2}" y="${H + 14}" text-anchor="middle">${+w.end.slice(5, 7)}/${+w.end.slice(8)}</text>`; }).join('')}</svg>`;
  // 六个月
  const mrows = []; for (let k = 6; k >= 0; k--) { const dt = new Date(); dt.setDate(1); dt.setMonth(dt.getMonth() - k); const m = dt.getFullYear() + '-' + pad(dt.getMonth() + 1); const rs = D.all.filter(r => r._d.slice(0, 7) === m && !isXfer(r)); const pay = rs.filter(r => r._a > 0 && PAYTYPES.test(r['类型'] || '')).reduce((a, r) => a + r._a, 0); const inn = rs.filter(r => r._a > 0).reduce((a, r) => a + r._a, 0); const out = rs.filter(r => r._a < 0).reduce((a, r) => a - r._a, 0); mrows.push({ m, pay, inn, out }); }
  const full = mrows.slice(0, 6), avgIn = full.reduce((a, r) => a + r.inn, 0) / 6;
  $('plan').innerHTML = `<div class="top"><div class="brand"><i></i>规划</div></div>
    <div class="card" style="margin-top:0"><h3><span>往后八周，每周末大概剩多少</span></h3>
      ${net ? chart : '<div class="empty">先在下面"算钱用的设置"里填"每期工资到手"，这里才能往后推。</div>'}
      <p class="empty">按每期工资 ${usd(net)}${cashIn ? '、现金 ' + usd(cashIn) : ''}、固定账单、预算全花完来推。红色是那一周可能见底。</p></div>
    <div class="card"><h3><span>按月进出（不算转账）</span></h3>
      <table class="m num"><thead><tr><th>月份</th><th>公司收入</th><th>全部进</th><th>全部出</th><th>净</th></tr></thead><tbody>
      ${mrows.map(r => `<tr><td>${+r.m.slice(5)}月${r.m === t.slice(0, 7) ? '（本月）' : ''}</td><td>${usd(r.pay)}</td><td>${usd(r.inn)}</td><td>${usd(r.out)}</td><td style="color:${r.inn - r.out < 0 ? 'var(--redd)' : 'var(--mintd)'}">${usd(r.inn - r.out)}</td></tr>`).join('')}
      </tbody></table>
      <p class="empty">前 6 个整月平均每月进账 ${usd(avgIn)}。数字只跟得上银行助手写进表里的流水。</p></div>
    ${editor('时间线', '时间线', [['日期', 'date', '110px'], ['事项', 'text', '1fr'], ['状态', 'text', '64px']], D.tl.slice().sort((a, b) => a.日期.localeCompare(b.日期)).map(x => ({ '日期': x.日期, '事项': x.事项, '状态': x.状态 })), '日期你自己填，状态写"完成"就会划掉。')}
    ${editor('固定账单', '固定账单', [['名称', 'text', '1fr'], ['金额', 'num', '76px'], ['每月几号', 'num', '52px']], D.bills.map(b => ({ '名称': b.名称, '金额': b.金额, '每月几号': b.日 })), '首页"发薪前要扣"就是从这里算的；银行里同金额前后 5 天内扣过，就当已付。')}
    ${editor('目标', '攒钱目标', [['名称', 'text', '1fr'], ['目标金额', 'num', '80px'], ['已存', 'num', '72px'], ['开始日期', 'date', '110px']], D.goals.map(g => ({ '名称': g.名称, '目标金额': g.目标, '已存': g.已存, '开始日期': g.开始 })), '只用第一行。"已存"是开始那天已经有的钱，之后每期按预算页填的金额自动往上加。')}
    <div class="card"><h3><span>算钱用的设置</span></h3>
      <div class="g2"><div><label for="sPay">发薪日</label><input id="sPay" value="${esc(D.set['发薪日'] || '1,16')}"></div><div><label for="sNet">每期工资到手</label><input id="sNet" inputmode="decimal" value="${esc(D.set['每期工资到手'] || '')}" placeholder="税后"></div></div>
      <label for="sCash">每期大概的现金收入（提成、补助）</label><input id="sCash" inputmode="decimal" value="${esc(D.set['每期现金收入'] || '')}" placeholder="0">
      <p style="margin-top:12px"><button class="pri" id="sGo" style="width:100%">保存设置</button></p></div>
    <p class="empty" style="text-align:center;margin-top:14px"><a href="https://shanehyzhu-a11y.github.io/paodian/?v=pay" style="color:var(--mute2)">去跑店收入页 ›</a></p>`;
  wireEditors();
  $('sGo').onclick = async () => { try { await apiPost({ a: 'setting', settings: { '发薪日': $('sPay').value.trim(), '每期工资到手': parseFloat($('sNet').value) || '', '每期现金收入': parseFloat($('sCash').value) || 0 } }); toast('设置已保存'); load(true); } catch (e) { toast('没存上：' + e.message, 3500); } };
}
function editor(tab, title, cols, rows, note) {
  const gt = cols.map(c => c[2]).join(' ') + ' 36px';
  const rowHtml = r => `<div class="ed" style="grid-template-columns:${gt}">${cols.map(([k, ty]) => `<input data-k="${esc(k)}" ${ty === 'date' ? 'type="date"' : ty === 'num' ? 'inputmode="decimal"' : ''} value="${esc(r ? r[k] : '')}" placeholder="${esc(k)}"${k === '事项' && r && /完成/.test(r['状态']) ? ' style="text-decoration:line-through;color:var(--mute)"' : ''}>`).join('')}<button class="x" data-del>×</button></div>`;
  return `<div class="card" data-ed="${esc(tab)}"><h3><span>${esc(title)}</span><button class="ghost" data-add>+ 加一行</button></h3>
    <div data-rows>${rows.map(rowHtml).join('') || ''}</div>
    <template>${rowHtml(null)}</template>
    <p class="empty">${esc(note)}</p>
    <button data-save style="width:100%;margin-top:6px">保存${esc(title)}</button></div>`;
}
function wireEditors() {
  document.querySelectorAll('[data-ed]').forEach(card => {
    const rowsEl = card.querySelector('[data-rows]'), tpl = card.querySelector('template');
    const wire = () => rowsEl.querySelectorAll('[data-del]').forEach(b => b.onclick = () => b.parentNode.remove());
    wire();
    card.querySelector('[data-add]').onclick = () => { rowsEl.insertAdjacentHTML('beforeend', tpl.innerHTML); wire(); };
    card.querySelector('[data-save]').onclick = async () => {
      const rows = [...rowsEl.children].map(r => { const o = {}; r.querySelectorAll('input[data-k]').forEach(i => o[i.dataset.k] = i.inputMode === 'decimal' ? (i.value === '' ? '' : parseFloat(i.value)) : i.value.trim()); return o; }).filter(o => Object.values(o).some(v => v !== '' && v !== null));
      try { await apiPost({ a: 'tab', tab: card.dataset.ed, rows }); toast('已保存'); load(true); } catch (e) { toast('没存上：' + e.message, 3500); }
    };
  });
}

// ---------- 框架 ----------
function render() { if (!S.d) return; S.dd = data(); renderHome(); renderBudget(); renderFlow(); renderPlan(); }
function show(v) { document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === v)); document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); scrollTo(0, 0); }
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.v));
function showLogin(msg) { $('login').style.display = 'block'; $('lgKey').value = S.key; $('lgErr').textContent = msg || ''; }
$('lgGo').onclick = async () => { S.key = $('lgKey').value.trim(); try { await apiGet(); localStorage.setItem('zb_key', S.key); $('login').style.display = 'none'; load(); } catch (e) { $('lgErr').textContent = '进不去：' + e.message; } };
try { const v = new URLSearchParams(location.search).get('v'); if (['budget', 'flow', 'plan'].includes(v)) show(v); } catch (e) {}
render();
if (!S.key) showLogin(); else load(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.key) load(true); });
window.ZB = { S, load };
}
