{
const DEFAULT_API = 'https://script.google.com/macros/s/AKfycbw0JsKVMpy39ajhli-UrlZrnHKmi2x0ybxbJXPKdZWF9_m5mMUug51H2037FLy7TOk2/exec';
const S = { aiSeen: (() => { try { return localStorage.getItem('zb_aiseen') || ''; } catch (e) { return ''; } })(), api: DEFAULT_API, key: '', d: null, flowFilter: '全部', flowQ: '', editBudget: false };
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
  const budget = (d['预算'] || []).map(r => ({ 类别: r['类别'], 额度: money(r['每天额度'] ?? r['每期额度']) })).filter(b => b.类别);
  const goals = (d['目标'] || []).map(r => ({ 名称: r['名称'], 目标: money(r['目标金额']), 已存: money(r['已存']), 开始: String(r['开始日期'] || '').slice(0, 10) })).filter(g => g.名称);
  const tl = (d['时间线'] || []).map(r => ({ 日期: String(r['日期'] || '').slice(0, 10), 事项: r['事项'], 状态: r['状态'] || '' })).filter(t => t.事项);
  const paydays = String(set['发薪日'] || '1,16').split(/[,，\s]+/).map(Number).filter(n => n >= 1 && n <= 31).sort((a, b) => a - b);
  return { set, flow, cash, all, bal, bills, budget, goals, tl, caps: capRules({ set }), paydays: paydays.length ? paydays : [1, 16], now: d.now };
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

// ---------- 计算：每日上限、日常开销、预测 ----------
const CN = { 'Food and drink': '吃饭', 'Transportation': '交通充电', 'Shopping': '购物', 'Personal care': '个人护理', 'Entertainment': '娱乐', 'General services': '服务', 'Travel': '出行', 'Bank fees': '银行费', 'Medical': '医疗' };
const cn = c => CN[c] || c || '其他';
const NOT_LIVING = /Rent and utilities|Loan payments|Home improvement|Government|Transfer|转账|Income|工资|差旅|补助|提成/i;
function capRules(D) {
  const rules = []; let def = 25;
  String(D.set['每日上限'] || '').split(/[;；]/).forEach(p => {
    const m = p.trim().match(/^(.+?)[:：]\s*([\d.]+)$/); if (!m) return;
    if (/默认/.test(m[1])) { def = +m[2]; return; }
    const [a, b] = m[1].split('~').map(s => s.trim()); if (a) rules.push({ a, b: b || a, v: +m[2] });
  });
  return { rules, def };
}
function capOf(D, day) { const R = D.caps; const r = R.rules.find(x => day >= x.a && day <= x.b); return r ? r.v : R.def; }
// 超支往后摊：从计划第一天起，哪天超了，超出的部分从第二天的上限里扣，直到扣完
function debtAt(D, day) {
  const ps = (D.caps.rules[0] && D.caps.rules[0].a) || day; let debt = 0;
  for (let d = ps; d < day; d = addD(d, 1)) debt = Math.max(0, debt + sumAbs(livingIn(D, d, d)) - capOf(D, d));
  return debt;
}
const billKey = b => String(b.名称 || '').toLowerCase().split(/[\s（(]/)[0];
function isBillRow(D, r) { const p = String(r['付款方/摘要'] || '').toLowerCase(); return D.bills.some(b => billKey(b) && p.includes(billKey(b)) && Math.abs(Math.abs(r._a) - b.金额) <= 1.5); }
const LIVING = /^(Food and drink|Transportation|Shopping|Personal care|Travel|Medical)$/;
function isLiving(D, r) { return r._a < 0 && !isXfer(r) && !isBiz(r) && (r._src === '现金' ? !NOT_LIVING.test(r['类型'] || '') : LIVING.test(r['类型'] || '')) && !isBillRow(D, r); }
function livingIn(D, from, to) { return D.all.filter(r => r._d >= from && r._d <= to && isLiving(D, r)); }
const sumAbs = rs => rs.reduce((a, r) => a + Math.abs(r._a), 0);
function rangeOf(kind, t) {
  if (kind === 'week') { const wd = (new Date(dnum(t) * 864e5).getUTCDay() + 6) % 7; const a = addD(t, -wd); return { a, b: addD(a, 6), name: '这周' }; }
  if (kind === 'month') { const a = t.slice(0, 8) + '01'; const nm = new Date(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 0)); return { a, b: fromNum(nm.getTime() / 864e5), name: '这个月' }; }
  return { a: t, b: t, name: '今天' };
}
function daysIn(a, b) { const out = []; for (let d = a; d <= b; d = addD(d, 1)) out.push(d); return out; }
// 时间线里的钱：带 +$ 是进账；写了 交/付/还 和 $ 是一次性支出
function tlMoney(x) {
  if (/完成/.test(x.状态)) return 0;
  const s = String(x.事项 || ''), m = s.match(/([+＋])?\s*\$\s?([\d,]+(?:\.\d+)?)/); if (!m) return 0;
  if (m[1]) return money(m[2]);
  return /交|付|还/.test(s) ? -money(m[2]) : 0;
}
function upcomingCharges(D, from, days) {
  const to = addD(from, days), out = [];
  D.bills.forEach(b => billDates(b, from, to).forEach(due => { if (!billPaid(b, due, D.flow)) out.push({ 名称: b.名称, 金额: b.金额, due, 类别: b.类别 }); }));
  D.tl.forEach(x => { const v = tlMoney(x); if (v < 0 && x.日期 >= from && x.日期 < to) out.push({ 名称: x.事项, 金额: -v, due: x.日期, 类别: '一次性' }); });
  return out.sort((a, b) => a.due.localeCompare(b.due) || b.金额 - a.金额);
}
function onHandNow(D) { return D.bal.filter(r => !isBiz(r)).reduce((a, r) => a + r._a, 0) + D.cash.reduce((a, r) => a + r._a, 0); }
// 最近 10 天（含今天）的日常开销；单笔 $50 以上的当一次性（罚单之类），不算进平均
function avgLiving(D, t, n = 10) { return sumAbs(livingIn(D, addD(t, -(n - 1)), t).filter(r => Math.abs(r._a) < 50)) / n; }
// 往后推算余额。长期规律：每期发工资；每月固定扣款；时间线里写的进出；
// 时间线里最后一笔补助之后，按"每期补助（平均）"在发薪日加上；攒钱目标那天先看够不够，第二天把那笔钱花掉
function project(D, t, endDay, daily) {
  const net = money(D.set['每期工资到手']) || 0, avgCash = money(D.set['每期现金收入']) || 0;
  const lastPlus = D.tl.filter(x => tlMoney(x) > 0).map(x => x.日期).sort().pop() || t;
  let bal = onHandNow(D); const pts = [{ d: t, v: bal }], ev = {}, goalVals = {};
  const addEv = (d, s) => (ev[d] = ev[d] || []).push(s);
  for (let d = addD(t, 1); d <= endDay; d = addD(d, 1)) {
    D.goals.forEach(g => { if (g.开始 && addD(g.开始, 1) === d) { bal -= g.目标; addEv(d, g.名称 + ' −' + usd(g.目标)); } });
    bal -= daily(d);
    if (D.paydays.includes(+d.slice(8))) {
      if (net) { bal += net; addEv(d, '工资 +' + usd(net)); }
      if (avgCash && d > lastPlus) { bal += avgCash; addEv(d, '补助(平均) +' + usd(avgCash)); }
    }
    D.bills.forEach(b => billDates(b, d, addD(d, 1)).forEach(() => { bal -= b.金额; if (b.金额 >= 50) addEv(d, b.名称 + ' −' + usd(b.金额)); }));
    D.tl.forEach(x => { if (x.日期 === d) { const v = tlMoney(x); if (v) { bal += v; addEv(d, (v > 0 ? '补助/进账 +' : '') + (v > 0 ? usd(v) : x.事项)); } } });
    D.goals.forEach(g => { if (g.开始 === d) goalVals[g.名称] = bal; });
    pts.push({ d, v: bal });
  }
  return { pts, ev, goalVals };
}
const lastGoalDay = (D, t) => [addD(t, 28)].concat(D.goals.map(g => g.开始).filter(Boolean).map(d => addD(d, 1))).sort().pop();
function fmtDay(d) { const t = today(); if (d === t) return '今天'; if (d === addD(t, 1)) return '明天'; if (d === addD(t, -1)) return '昨天'; return md(d) + ' ' + WD[new Date(dnum(d) * 864e5).getUTCDay()]; }

// ---------- 首页 ----------
function renderHome() {
  const D = S.dd, t = today(), kind = S.homeRange || 'day', R = rangeOf(kind, t), ps = (D.caps.rules[0] && D.caps.rules[0].a) || ''; if (ps > R.a && ps <= R.b) R.a = ps;
  const base = daysIn(R.a, R.b).reduce((a, d) => a + capOf(D, d), 0), debt = debtAt(D, R.a), caps = Math.max(0, base - debt);
  const spent = sumAbs(livingIn(D, R.a, R.b));
  const left = base - debt - spent;
  const planStart = (D.caps.rules[0] && D.caps.rules[0].a) || t;
  const saved = daysIn(planStart, addD(t, -1)).reduce((a, d) => a + capOf(D, d) - sumAbs(livingIn(D, d, d)), 0);
  const up = upcomingCharges(D, t, 35).filter(x => x.类别 !== '一次性');
  const upd = D.bal.map(r => String(r['更新时间'] || '')).filter(Boolean).sort().pop() || '';
  const age = upd ? (Date.now() - new Date(upd.replace(' ', 'T') + (upd.length > 10 ? ':00' : 'T12:00:00') + '-07:00').getTime()) / 3600e3 : null;
  const ageTxt = age == null ? '还没有流水' : age < 1 ? '银行流水刚刚更新' : age < 24 ? `银行流水 ${Math.round(age)} 小时前更新，之后刷卡的还没算进来` : `银行流水 ${Math.floor(age / 24)} 天没更新了，该让银行助手更新`;
  const goals = D.goals.filter(g => g.开始 && g.开始 >= t).sort((a, b) => a.开始.localeCompare(b.开始)); let fundTxt = '';
  if (goals.length) { const P = project(D, t, goals[goals.length - 1].开始, d => capOf(D, d)); fundTxt = `<div class="card"><h3><span>攒钱目标</span><span class="mute2">按计划花，到那天预计有</span></h3><div class="scroll3" style="max-height:196px">${goals.map(g => { const v = g.开始 === t ? onHandNow(D) : (P.goalVals[g.名称] ?? 0); return `<div class="goal"><div class="h"><b>${esc(g.名称)}</b><span class="num">${md(g.开始)} · ${usd(v)} / ${usd(g.目标)}</span></div><div class="bar${v < g.目标 ? ' short' : ''}"><i style="width:${Math.max(0, Math.min(100, v / g.目标 * 100))}%"></i></div><small class="mute2">${v >= g.目标 ? '够了，还多 ' + usd(v - g.目标) : '还差 ' + usd(g.目标 - v)}</small></div>`; }).join('')}</div></div>`; }
  $('home').innerHTML = `
    <div class="top"><div class="brand"><i></i>账本</div><div class="date">${md(t)} ${WD[new Date().getDay()]}${D.set['AI点评'] ? ` <button class="aiBtn" id="aiOpen">点评${S.aiSeen === D.set['AI点评日期'] ? '' : '<i></i>'}</button>` : ''}</div></div>
    <div class="seg" id="hSeg">${[['day', '今天'], ['week', '这周'], ['month', '这个月']].map(([k, n]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${n}</button>`).join('')}</div>
    ${(() => { const P = D.bal.filter(r => !isBiz(r)), tot = P.reduce((a, r) => a + r._a, 0); return `<div class="hero2">
      <div class="col">
        <div class="l">${R.name}还能花</div>
        <div class="big2 num ${left < 0 ? 'neg' : 'ok'}">${usd(left)}</div>
        <div class="sub">${left < 0 ? '超了 ' + usd(-left) : '上限 ' + usd(caps)}<br>已花 ${usd(spent)}</div>
      </div>
      <div class="col">
        <div class="l">银行账户余额</div>
        <div class="big2 num bank">${usd(tot)}</div>
        <div class="sub">${P.map(r => esc(shortAcct(r['账户']).replace(/\s*私人/, '')) + ' ' + usd2(r._a)).join('<br>')}</div>
      </div>
    </div>
    <div class="hero" style="padding-top:0">
      ${debt > 0.5 ? `<div class="calc num">之前超了 ${usd(debt, 2)}，已经从${R.name}的上限里扣掉</div>` : ''}
      ${saved ? `<div class="calc num">从 ${md(planStart)} 开始，比上限${saved >= 0 ? '少花了 ' + usd(saved) : '多花了 ' + usd(-saved)}</div>` : ''}
      <div class="calc">${esc(ageTxt)}</div>
    </div>`; })()}
    <div class="card"><h3><span>即将扣款</span><span class="mute2">前一天会提醒你</span></h3>
      <div class="scroll3">${up.map(x => `<div class="tx"><div>${esc(x.名称)}<small>${fmtDay(x.due)}${x.类别 ? ' · ' + esc(x.类别) : ''}</small></div><b class="num${x.due === addD(t, 1) ? ' soon' : ''}">${usd2(x.金额)}</b></div>`).join('') || '<div class="empty">35 天内没有扣款</div>'}</div></div>
    ${fundTxt}
    <div class="card"><h3><span>最近</span><button class="ghost" data-go="flow">全部 ›</button></h3>
      ${D.all.slice(0, 6).map(txRow).join('') || '<div class="empty">还没有流水</div>'}</div>`;
  $('hSeg').querySelectorAll('button').forEach(b => b.onclick = () => { S.homeRange = b.dataset.k; renderHome(); });
  if ($('aiOpen')) $('aiOpen').onclick = openAI;
  bindGo('home');
}
const txRow = r => `<div class="tx"><div>${esc(r['付款方/摘要'] || r['备注'] || r['类型'] || '')}<small>${md(r._d)} · ${esc(shortAcct(r['账户']))}${r['类型'] ? ' · ' + esc(cn(r['类型'])) : ''}</small></div><b class="num ${r._a > 0 ? 'in' : 'out'}">${r._a > 0 ? '+' : '−'}${usd2(Math.abs(r._a)).replace('−', '')}</b></div>`;
const shortAcct = a => String(a || '').replace(/支票/, '').replace(/\s+/g, ' ').trim();
function bindGo(id) { $(id).querySelectorAll('[data-go]').forEach(b => b.onclick = () => show(b.dataset.go)); }

// ---------- 预算 ----------
function renderBudget() {
  const D = S.dd, t = today(), kind = S.budRange || 'day', R = rangeOf(kind, t), ps = (D.caps.rules[0] && D.caps.rules[0].a) || ''; if (ps > R.a && ps <= R.b) R.a = ps; const days = daysIn(R.a, R.b).length;
  const rows = livingIn(D, R.a, R.b), byCat = {}; rows.forEach(r => { const c = r['类型'] || '其他'; byCat[c] = (byCat[c] || 0) + Math.abs(r._a); });
  const seen = {}; livingIn(D, addD(t, -90), t).forEach(r => seen[r['类型'] || '其他'] = 1);
  if (S.editBudget) {
    const all = [...new Set(D.budget.map(b => b.类别).concat(Object.keys(seen)))];
    $('budget').innerHTML = `<div class="top"><div class="brand"><i></i>改预算</div><button class="ghost" id="bCancel">取消</button></div>
      <p class="period">每一类每天最多花多少。留空就是不设。</p>
      <div id="bRows">${all.map(c => { const b = D.budget.find(x => x.类别 === c); return `<div class="ed" style="grid-template-columns:1fr 100px"><div class="lab">${esc(cn(c))}</div><input inputmode="decimal" data-c="${esc(c)}" value="${b ? b.额度 : ''}" placeholder="每天 $"></div>`; }).join('')}</div>
      <p class="period">每天合计 <b id="bSum"></b></p>
      <p style="margin-top:12px"><button class="pri" id="bSave" style="width:100%">保存</button></p>`;
    const sumUp = () => $('bSum').textContent = usd([...$('bRows').querySelectorAll('input')].reduce((a, i) => a + (parseFloat(i.value) || 0), 0), 2);
    $('bRows').querySelectorAll('input').forEach(i => i.oninput = sumUp); sumUp();
    $('bCancel').onclick = () => { S.editBudget = false; renderBudget(); };
    $('bSave').onclick = async () => {
      const rows = [...$('bRows').querySelectorAll('input')].map(i => ({ '类别': i.dataset.c, '每期额度': parseFloat(i.value) || '' })).filter(r => r['每期额度'] !== '');
      try { await apiPost({ a: 'tab', tab: '预算', rows }); S.editBudget = false; toast('预算已保存'); load(true); } catch (e) { toast('没存上：' + e.message, 3500); }
    };
    return;
  }
  const cats = D.budget.map(b => b.类别).concat(Object.keys(byCat).filter(k => !D.budget.some(b => b.类别 === k)));
  const sumB = D.budget.reduce((a, b) => a + b.额度, 0) || 1, totB = Math.max(0, daysIn(R.a, R.b).reduce((a, d) => a + capOf(D, d), 0) - debtAt(D, R.a)), fac = totB / (sumB * days), totS = Object.values(byCat).reduce((a, v) => a + v, 0);
  const row = c => { const b = D.budget.find(x => x.类别 === c), s = byCat[c] || 0; if (!b) return `<div class="cat"><div class="h"><b>${esc(cn(c))}</b><span class="num">${usd(s)} · 没设预算</span></div></div>`; const lim = b.额度 * days * fac, r = lim ? s / lim : 0; return `<div class="cat${r > 1 ? ' over' : r >= .8 ? ' warn' : ''}"><div class="h"><b>${esc(cn(c))}</b><span class="num">${usd(s)} / ${usd(lim)}${r > 1 ? ' · 超 ' + usd(s - lim) : ''}</span></div><div class="bar"><i style="width:${Math.min(100, r * 100)}%"></i></div></div>`; };
  $('budget').innerHTML = `<div class="top"><div class="brand"><i></i>预算</div><button class="ghost" id="bEdit">改</button></div>
    <div class="seg" id="bSeg">${[['day', '一天'], ['week', '一周'], ['month', '一个月']].map(([k, n]) => `<button data-k="${k}" class="${k === kind ? 'on' : ''}">${n}</button>`).join('')}</div>
    <div class="tot"><div><div class="l">${R.name}已花 / 预算</div><div class="big num">${usd(totS)} <span style="font-size:16px;opacity:.7">/ ${usd(totB)}</span></div></div><div style="font-size:13px;opacity:.85">${totB - totS >= 0 ? '还剩 ' + usd(totB - totS) : '超了 ' + usd(totS - totB)}</div></div>
    <p class="period">${R.a === R.b ? md(R.a) : md(R.a) + ' – ' + md(R.b)} · 房租、订阅、保险这些固定扣款不算在里面</p>
    <div class="card">${cats.map(row).join('') || '<div class="empty">还没有开销</div>'}</div>`;
  $('bSeg').querySelectorAll('button').forEach(b => b.onclick = () => { S.budRange = b.dataset.k; renderBudget(); });
  $('bEdit').onclick = () => { S.editBudget = true; renderBudget(); };
}

// ---------- 流水 ----------
function renderFlow() {
  const D = S.dd, f = S.flowFilter, q = S.flowQ.trim().toLowerCase();
  const list = D.all.filter(r => (f === '全部' || (f === '私人' && !isBiz(r) && r._src === '银行') || (f === '商业' && isBiz(r)) || (f === '现金' && r._src === '现金')) && (!q || [r['付款方/摘要'], r['类型'], cn(r['类型']), r['备注'], r['账户']].join(' ').toLowerCase().includes(q)));
  const months = {}; list.slice(0, 600).forEach(r => { const m = r._d.slice(0, 7); ((months[m] = months[m] || {})[r._d] = months[m][r._d] || []).push(r); });
  const io = rs => ({ inn: rs.filter(r => r._a > 0 && !isXfer(r)).reduce((a, r) => a + r._a, 0), out: rs.filter(r => r._a < 0 && !isXfer(r)).reduce((a, r) => a - r._a, 0) });
  const cashRow = r => r._src === '现金' ? txRow(r).replace('<div class="tx">', `<div class="tx" data-cash="${esc(r['ID'])}">`) : txRow(r);
  $('flow').innerHTML = `<div class="top"><div class="brand"><i></i>流水</div><button class="ghost" id="fCash">+ 记现金</button></div>
    <div id="cashForm"></div>
    <input id="fq" type="search" placeholder="搜商户、类别、备注" value="${esc(S.flowQ)}">
    <div class="seg">${['全部', '私人', '商业', '现金'].map(x => `<button data-f="${x}" class="${x === f ? 'on' : ''}">${x}</button>`).join('')}</div>
    ${Object.keys(months).sort().reverse().map(m => { const all = Object.values(months[m]).flat(), M = io(all); return `<div class="mband"><span>${m.slice(0, 4)}年${+m.slice(5)}月</span><span class="num">进 ${usd(M.inn)} · 出 ${usd(M.out)}</span></div>` + Object.keys(months[m]).sort().reverse().map(d => { const rs = months[m][d], X = io(rs); return `<div class="dhead"><span>${fmtDay(d)}</span><span class="num">${X.out ? '花 ' + usd(X.out, 2) : ''}${X.inn ? (X.out ? ' · ' : '') + '进 ' + usd(X.inn, 2) : ''}</span></div><div class="dbox">${rs.map(cashRow).join('')}</div>`; }).join(''); }).join('') || '<div class="empty">没有符合的流水</div>'}`;
  $('fq').oninput = e => { S.flowQ = e.target.value; const pos = e.target.selectionStart; renderFlow(); const n = $('fq'); n.focus(); n.setSelectionRange(pos, pos); };
  $('flow').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { S.flowFilter = b.dataset.f; renderFlow(); });
  $('flow').querySelectorAll('[data-cash]').forEach(el => el.onclick = async () => { if (!confirm('删掉这笔现金记录？')) return; try { await apiPost({ a: 'cash', row: { 'ID': el.dataset.cash, '删除': 1 } }); toast('已删'); load(true); } catch (e) { toast('没删掉：' + e.message); } });
  $('fCash').onclick = () => {
    $('cashForm').innerHTML = `<div class="card" style="margin:0 0 12px">
      <div class="seg" id="cDir"><button class="on" data-d="-1">花出去</button><button data-d="1">收到现金</button><button data-d="-2">存进银行</button></div>
      <div class="g2"><div><label for="cDate">日期</label><input id="cDate" type="date" value="${today()}"></div><div><label for="cAmt">金额</label><input id="cAmt" inputmode="decimal" placeholder="0.00"></div></div>
      <label for="cType">类别</label><select id="cType">${['Food and drink', 'Transportation', 'Shopping', 'Personal care', 'Entertainment', '补助', '提成', '其他'].map(x => `<option value="${esc(x)}">${esc(cn(x))}</option>`).join('')}</select>
      <label for="cNote">备注</label><input id="cNote">
      <p style="margin-top:12px"><button class="pri" id="cGo" style="width:100%">保存</button></p></div>`;
    let dir = -1;
    $('cDir').querySelectorAll('button').forEach(b => b.onclick = () => { dir = +b.dataset.d; $('cDir').querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); if (dir === 1) $('cType').value = '补助'; });
    $('cGo').onclick = async () => {
      const a = parseFloat($('cAmt').value); if (!a) return toast('金额要填');
      const row = { 'ID': uid(), '日期': $('cDate').value, '金额': (dir > 0 ? 1 : -1) * Math.abs(a), '类型': dir === -2 ? '转账' : $('cType').value, '备注': ($('cNote').value.trim() || (dir === -2 ? '现金存进银行' : '')) };
      try { await apiPost({ a: 'cash', row }); toast('记上了'); $('cashForm').innerHTML = ''; load(true); } catch (e) { toast('没存上：' + e.message, 3500); }
    };
  };
}

// ---------- 订阅 ----------
const SUBC = { '订阅': '#257de0', '车': '#00b894', '话费': '#f47230', '银行费': '#9aa3b2', '房租': '#6a4ce2' };
function renderSubs() {
  const D = S.dd, t = today();
  const list = D.bills.map(b => { const nx = billDates(b, t, addD(t, 45)).find(due => !billPaid(b, due, D.flow)) || billDates(b, addD(t, 1), addD(t, 45))[0]; return Object.assign({}, b, { nx }); }).sort((a, b) => b.金额 - a.金额);
  const subs = list.filter(b => b.类别 !== '房租').sort((a, b) => String(a.nx).localeCompare(String(b.nx)));
  const byC = {}; subs.forEach(b => byC[b.类别 || '其他'] = (byC[b.类别 || '其他'] || 0) + b.金额);
  const H = 300;
  $('subs').innerHTML = `<div class="top"><div class="brand"><i></i>订阅和自动扣费</div></div>
    <div class="legend">${Object.keys(byC).map(c => `<span><i style="background:${SUBC[c] || '#9aa3b2'}"></i>${esc(c)} ${usd(byC[c])}/月</span>`).join('')}</div>
    ${subs.length > 6 ? '<p class="mute2" style="text-align:right;margin:0 0 4px">左右滑动看全部 ›</p>' : ''}<div style="overflow-x:auto;-webkit-overflow-scrolling:touch"><div style="position:relative;height:${H}px;min-width:${subs.length * 48 + 50}px"><canvas id="subChart" role="img" aria-label="每月自动扣费：${esc(subs.map(b => b.名称 + ' ' + usd2(b.金额)).join('，'))}"></canvas></div></div>
    <div class="card"><h3><span>下次扣款</span><span class="mute2">前一天会提醒你</span></h3>
      ${list.slice().sort((a, b) => String(a.nx).localeCompare(String(b.nx))).map(b => `<div class="tx"><div>${esc(b.名称)}<small>${b.nx ? fmtDay(b.nx) : ''} · 每月 ${b.日} 号${b.备注 ? ' · ' + esc(b.备注) : ''}</small></div><b class="num${b.nx === addD(t, 1) ? ' soon' : ''}">${usd2(b.金额)}</b></div>`).join('')}</div>
    <p class="empty" style="text-align:center">要加、删、改，去"规划"最下面的"固定扣款"</p>`;
  S.drawSubs = () => { if (!window.Chart) return; Chart.defaults.animation = false;
    if (S.subChart) S.subChart.destroy();
    S.subChart = new Chart($('subChart'), { type: 'bar', data: { labels: subs.map(b => [b.nx ? (+b.nx.slice(5, 7)) + '/' + (+b.nx.slice(8)) : '', b.名称.replace('Tesla 汽车保险', '车险').replace('Tesla 订阅', 'Tesla').replace(' 月费', '').replace(' Cloud', '')]), datasets: [{ data: subs.map(b => b.金额), backgroundColor: subs.map(b => SUBC[b.类别] || '#9aa3b2'), borderRadius: 4, borderSkipped: 'bottom', maxBarThickness: 26 }] },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { title: c => subs[c[0].dataIndex].名称, label: c => '$' + c.raw.toFixed(2) } } }, scales: { x: { grid: { display: false }, ticks: { color: '#15233b', font: { size: 11 }, autoSkip: false, minRotation: 0, maxRotation: 0 } }, y: { grid: { color: '#eef1f6' }, ticks: { color: '#8a94a6', callback: v => '$' + v } } } } });
  };
  if ($('subs').classList.contains('on')) S.drawSubs();
}

// ---------- 规划 ----------
function renderPlan() {
  const D = S.dd, t = today();
  // 过去 14 天每天花了多少
  const past = daysIn(addD(t, -13), t), grp = r => r['类型'] === 'Food and drink' ? 0 : r['类型'] === 'Transportation' ? 1 : 2;
  const series = [[], [], [], []];
  past.forEach(d => { const L = livingIn(D, d, d), s = [0, 0, 0]; L.forEach(r => s[grp(r)] += Math.abs(r._a)); const fixed = sumAbs(D.all.filter(r => r._d === d && r._a < 0 && !isXfer(r) && !isBiz(r) && isBillRow(D, r))); series[0].push(s[0]); series[1].push(s[1]); series[2].push(s[2]); series[3].push(fixed); });
  const tot = series.slice(0, 3).flat().reduce((a, v) => a + v, 0), avg = avgLiving(D, t);
  // 往后预测：照现在 vs 按计划
  const endDay = lastGoalDay(D, t);
  const A = project(D, t, endDay, () => avg), B = project(D, t, endDay, d => capOf(D, d));
  const minOf = P => P.pts.slice(1).reduce((m, p) => p.v < m.v ? p : m, P.pts[1] || P.pts[0]);
  const mA = minOf(A), mB = minOf(B), dl = p => (+p.d.slice(5, 7)) + '/' + (+p.d.slice(8)), endA = A.pts[A.pts.length - 1].v, endB = B.pts[B.pts.length - 1].v;
  const evs = Object.keys(B.ev).sort().slice(0, 16).map(d => `${(+d.slice(5, 7))}/${+d.slice(8)} ${B.ev[d].join('、')}`).join(' · ');
  const caps = D.caps;
  $('plan').innerHTML = `<div class="top"><div class="brand"><i></i>规划</div></div>
    <div class="tiles"><div><small>最近 10 天每天日常开销</small><b class="num">${usd(avg)}</b><em>不含房租订阅保险和 $50 以上一次性</em></div><div><small>最近 14 天一共</small><b class="num">${usd(tot)}</b><em>日常开销，含罚单这类一次性</em></div></div>
    <div class="legend"><span><i style="background:#257de0"></i>吃饭</span><span><i style="background:#00b894"></i>交通充电</span><span><i style="background:#f2a600"></i>购物其他</span><span><i style="background:#c9ced8"></i>固定扣款</span></div>
    <div style="position:relative;height:230px;margin-bottom:22px"><canvas id="pastChart" role="img" aria-label="最近14天每天开销"></canvas></div>
    <div class="tiles"><div><small>账上最少的那天</small><b class="num">${usd(mA.v)} → ${usd(mB.v)}</b><em>照现在 ${dl(mA)} → 按计划 ${dl(mB)}</em></div><div><small>${(+endDay.slice(5, 7))}/${+endDay.slice(8)} 账上</small><b class="num">${usd(endA)} → ${usd(endB)}</b><em>照现在 → 按计划</em></div></div>
    <div class="legend"><span><i class="dot"></i>照现在 每天 ${usd(avg)}</span><span><i style="background:#257de0;height:3px"></i>按计划 每天 ${usd(caps.def)} 左右</span></div>
    <div style="position:relative;height:270px"><canvas id="projChart" role="img" aria-label="往后账上余额预测"></canvas></div>
    <p class="empty">${esc(evs)}</p>
    <details class="card"><summary>改计划和设置</summary>
      <div class="card" data-caps><h3><span>每天上限</span><button class="ghost" id="capAdd">+ 加一段</button></h3>
        <div id="capRows">${caps.rules.map(r => `<div class="ed" style="grid-template-columns:1fr 1fr 70px 36px"><input type="date" value="${r.a}"><input type="date" value="${r.b}"><input inputmode="decimal" value="${r.v}"><button class="x" data-del>×</button></div>`).join('')}</div>
        <div class="ed" style="grid-template-columns:1fr 70px"><div class="lab">其他日子默认</div><input id="capDef" inputmode="decimal" value="${caps.def}"></div>
        <button id="capSave" style="width:100%;margin-top:6px">保存每天上限</button></div>
      ${editor('时间线', '时间线', [['日期', 'date', '110px'], ['事项', 'text', '1fr'], ['状态', 'text', '64px']], D.tl.slice().sort((a, b) => a.日期.localeCompare(b.日期)).map(x => ({ '日期': x.日期, '事项': x.事项, '状态': x.状态 })), '写 "+$775" 是进账，写 "交/付/还 $300" 是一次性支出，都会算进预测。状态写"完成"就划掉。')}
      ${editor('固定账单', '固定扣款', [['名称', 'text', '1fr'], ['金额', 'num', '70px'], ['每月几号', 'num', '46px'], ['类别', 'text', '56px']], D.bills.map(b => ({ '名称': b.名称, '金额': b.金额, '每月几号': b.日, '类别': b.类别 })), '类别写 订阅/车/话费/银行费/房租。银行里同金额前后 5 天内扣过，就当已付。')}
      ${editor('目标', '攒钱目标', [['名称', 'text', '1fr'], ['目标金额', 'num', '80px'], ['已存', 'num', '60px'], ['开始日期', 'date', '110px']], D.goals.map(g => ({ '名称': g.名称, '目标金额': g.目标, '已存': g.已存, '开始日期': g.开始 })), '"开始日期"是要用钱的那天。首页会显示到那天预计有多少；预测图会画到最远的那个目标，那天先看钱够不够，第二天把这笔钱算作花掉。')}
      <div class="card"><h3><span>工资</span></h3>
        <div class="g2"><div><label for="sPay">发薪日</label><input id="sPay" value="${esc(D.set['发薪日'] || '1,16')}"></div><div><label for="sNet">每期工资到手</label><input id="sNet" inputmode="decimal" value="${esc(D.set['每期工资到手'] || '')}" placeholder="税后"></div></div>
        <label for="sCash">每期补助（平均）</label><input id="sCash" inputmode="decimal" value="${esc(D.set['每期现金收入'] || '')}" placeholder="0">
        <p class="empty">时间线里写了具体补助的日子以内，按时间线算；再往后，每次发工资时按这个平均数加上去。</p>
        <p style="margin-top:12px"><button class="pri" id="sGo" style="width:100%">保存</button></p></div>
    </details>
    <p class="empty" style="text-align:center;margin-top:14px"><a href="https://shanehyzhu-a11y.github.io/paodian/?v=pay" style="color:var(--mute2)">去跑店收入页 ›</a></p>`;
  wireEditors();
  const capRow = () => `<div class="ed" style="grid-template-columns:1fr 1fr 70px 36px"><input type="date"><input type="date"><input inputmode="decimal" placeholder="$"><button class="x" data-del>×</button></div>`;
  const wireDel = () => $('capRows').querySelectorAll('[data-del]').forEach(b => b.onclick = () => b.parentNode.remove()); wireDel();
  $('capAdd').onclick = () => { $('capRows').insertAdjacentHTML('beforeend', capRow()); wireDel(); };
  $('capSave').onclick = async () => {
    const parts = [...$('capRows').children].map(r => { const [a, b, v] = r.querySelectorAll('input'); return a.value && v.value ? `${a.value}~${b.value || a.value}:${parseFloat(v.value)}` : ''; }).filter(Boolean);
    parts.push('默认:' + (parseFloat($('capDef').value) || 25));
    try { await apiPost({ a: 'setting', settings: { '每日上限': parts.join(';') } }); toast('已保存'); load(true); } catch (e) { toast('没存上：' + e.message, 3500); }
  };
  $('sGo').onclick = async () => { try { await apiPost({ a: 'setting', settings: { '发薪日': $('sPay').value.trim(), '每期工资到手': parseFloat($('sNet').value) || '', '每期现金收入': parseFloat($('sCash').value) || 0 } }); toast('已保存'); load(true); } catch (e) { toast('没存上：' + e.message, 3500); } };
  S.drawPlan = () => { if (!window.Chart) return; Chart.defaults.animation = false;
  const lab = d => (+d.slice(5, 7)) + '/' + (+d.slice(8));
  const bar = (l, c, v) => ({ label: l, data: v, backgroundColor: c, borderColor: '#fff', borderWidth: { top: 2 }, borderRadius: 3, borderSkipped: 'bottom', maxBarThickness: 20 });
  if (S.pastChart) S.pastChart.destroy(); if (S.projChart) S.projChart.destroy();
  S.pastChart = new Chart($('pastChart'), { type: 'bar', data: { labels: past.map(lab), datasets: [bar('吃饭', '#257de0', series[0]), bar('交通充电', '#00b894', series[1]), bar('购物其他', '#f2a600', series[2]), bar('固定扣款', '#c9ced8', series[3])] },
    options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.dataset.label + ' $' + Math.round(c.raw) } } }, scales: { x: { stacked: true, grid: { display: false }, ticks: { color: '#8a94a6', font: { size: 11 }, autoSkip: false, maxRotation: 45 } }, y: { stacked: true, grid: { color: '#eef1f6' }, ticks: { color: '#8a94a6', callback: v => '$' + v } } } } });
  S.projChart = new Chart($('projChart'), { type: 'line', data: { labels: B.pts.map(p => lab(p.d)), datasets: [
    { label: '照现在', data: A.pts.map(p => Math.round(p.v)), borderColor: '#9aa3b2', borderDash: [2, 3], borderWidth: 2, pointRadius: 0, tension: 0 },
    { label: '按计划', data: B.pts.map(p => Math.round(p.v)), borderColor: '#257de0', backgroundColor: 'rgba(37,125,224,.1)', fill: true, borderWidth: 2, pointRadius: 0, tension: 0 }] },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false }, plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => c.dataset.label + ' $' + c.raw.toLocaleString() } } }, scales: { x: { grid: { display: false }, ticks: { color: '#8a94a6', maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } }, y: { grid: { color: '#eef1f6' }, ticks: { color: '#8a94a6', callback: v => '$' + v.toLocaleString() } } } } });
  };
  if ($('plan').classList.contains('on')) S.drawPlan();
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
function render() { if (!S.d) return; S.dd = data(); renderHome(); renderBudget(); renderFlow(); renderSubs(); renderPlan(); }
// ---------- Claude 点评弹窗 ----------
const CAR_RE = /SUPERCHARGER|CHEVRON|SHELL|ARCO|CONSERV FUEL|UPX|TOLL|EXPRESS LANES|TESLA|PARKING|CAR WASH/i;
function monthAI(D) {
  const m = {};
  D.flow.forEach(r => {
    if (r._a >= 0 || isBiz(r)) return;
    const k = r._d.slice(0, 7), p = String(r['付款方/摘要'] || ''), ty = r['类型'] || '', a = -r._a;
    const o = m[k] || (m[k] = { 吃饭: 0, 车: 0 });
    if (ty === 'Food and drink') o.吃饭 += a;
    else if (ty === 'Loan payments' || (CAR_RE.test(p) && ty !== '转账' && ty !== 'Transfer out')) o.车 += a;
  });
  return Object.keys(m).sort().map(k => Object.assign({ k }, m[k]));
}
function openAI() {
  const D = S.dd, rows = monthAI(D), mx = Math.max(1, ...rows.map(r => Math.max(r.吃饭, r.车))), cur = today().slice(0, 7);
  const bar = (v, c) => `<div class="mbar"><i style="width:${Math.round(v / mx * 72)}%;background:${c}"></i><span class="num">${usd(v)}</span></div>`;
  $('aiBody').innerHTML = `
    <h3 style="margin:0 0 6px">Claude 点评 <span class="mute2" style="font-weight:500;font-size:13px">${esc(D.set['AI点评日期'] || '')}</span></h3>
    ${String(D.set['AI点评'] || '').split(/\n+/).map(p => `<p class="aip">${esc(p)}</p>`).join('')}
    <h3 style="margin:18px 0 4px">每个月吃饭和车花了多少</h3>
    <div class="legend"><span><i style="background:#257de0"></i>吃饭（含外卖）</span><span><i style="background:#00b894"></i>车（充电 加油 过路费 车贷 保险 停车）</span></div>
    <div class="mtab">${rows.map(r => `<div class="mrow"><div class="mk">${+r.k.slice(5)}月${r.k === cur ? '<small>到今天</small>' : ''}</div><div>${bar(r.吃饭, '#257de0')}${bar(r.车, '#00b894')}</div></div>`).join('')}</div>
    <p style="margin-top:14px"><button class="pri" id="aiClose" style="width:100%">知道了</button></p>`;
  $('aiSheet').classList.add('on');
  S.aiSeen = D.set['AI点评日期'] || ''; try { localStorage.setItem('zb_aiseen', S.aiSeen); } catch (e) {}
  const b = document.querySelector('#aiOpen i'); if (b) b.remove();
  $('aiClose').onclick = closeAI;
}
document.addEventListener('click', e => { if (e.target && e.target.id === 'aiSheet') closeAI(); });
function closeAI() { $('aiSheet').classList.remove('on'); }
function show(v) { document.querySelectorAll('.view').forEach(x => x.classList.toggle('on', x.id === v)); document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v)); scrollTo(0, 0); if (v === 'plan' && S.drawPlan) S.drawPlan(); if (v === 'subs' && S.drawSubs) S.drawSubs(); }
document.querySelectorAll('nav button').forEach(b => b.onclick = () => show(b.dataset.v));
function showLogin(msg) { $('login').style.display = 'block'; $('lgKey').value = S.key; $('lgErr').textContent = msg || ''; }
$('lgGo').onclick = async () => { S.key = $('lgKey').value.trim(); try { await apiGet(); localStorage.setItem('zb_key', S.key); $('login').style.display = 'none'; load(); } catch (e) { $('lgErr').textContent = '进不去：' + e.message; } };
try { const v = new URLSearchParams(location.search).get('v'); if (['budget', 'flow', 'subs', 'plan'].includes(v)) show(v); } catch (e) {}
render();
if (!S.key) showLogin(); else load(true);
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.key) load(true); });
window.ZB = { S, load };
}
