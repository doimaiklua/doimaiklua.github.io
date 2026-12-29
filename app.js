/* สมุดเงินพี่ฝน — โค้ดหลักของแอป (ไม่มีเซิร์ฟเวอร์ ข้อมูลอยู่ใน localStorage) */
(function () {
  'use strict';
  const P = window.DMKParser;
  const C = window.DMK_CONTENT;
  const CAT = P.CAT_BY_ID;
  const KEY = 'dmk_money_v1';
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const fmt = (n) => '฿' + Number(n || 0).toLocaleString('th-TH', { maximumFractionDigits: 2 });
  const fmt0 = (n) => '฿' + Math.round(Number(n || 0)).toLocaleString('th-TH');
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const todayStr = () => P.toDateStr(new Date());
  const parseD = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (s, n) => { const d = parseD(s); d.setDate(d.getDate() + n); return P.toDateStr(d); };
  const monthKey = (y, m) => y + '-' + String(m + 1).padStart(2, '0');
  const thaiDate = (s) => { const d = parseD(s); return d.getDate() + ' ' + P.MONTH_SHORT[d.getMonth()] + ' ' + String(d.getFullYear() + 543).slice(2); };
  const dayLabel = (s) => { const t = todayStr(); if (s === t) return 'วันนี้'; if (s === addDays(t, -1)) return 'เมื่อวาน'; const d = parseD(s); return 'วัน' + P.WEEKDAY_NAMES[d.getDay()] + ' ' + thaiDate(s); };

  // ---------------- state ----------------
  const DEFAULT = {
    v: 1, entries: [], budget: 0, goals: [], debts: [], strategy: 'snowball', extra: 0,
    reminder: { time: '20:00', notify: false, lastShown: '' }, noSpend: [], learned: {},
    badges: {}, lastBackup: '', firstUse: '', useDays: [], followAsk: 'pending', celebrated: {}, tipOffset: 0,
    profile: { name: '', prefix: 'คุณ', payType: '', payday: 0, payWeekday: 5, payAnchor: '', focus: '' }, onboarded: false, tipSeen: {}, tipsDone: 0, greetedOn: ''
  };
  let S;
  const PREFIXES = ['คุณ', 'พี่', 'น้อง', ''];
  const FOCUSES = ['', 'track', 'save', 'debt'];
  const PAYTYPES = ['', 'monthly', 'gov1', 'gov2', 'pension', 'weekly', 'biweekly', 'daily', 'irregular'];
  // ---------- ตรวจข้อมูลทุกช่องก่อนใช้ (กันไฟล์สำรองปลอม/เสียหาย) ----------
  const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
  const ID_RE = /^[a-z0-9]{4,24}$/;
  const isObj = (o) => o && typeof o === 'object' && !Array.isArray(o);
  const okDate = (d) => typeof d === 'string' && DATE_RE.test(d) && P.toDateStr(parseD(d)) === d;
  const num = (v, min, max, def) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? Math.round(n * 100) / 100 : def; };
  const str = (v, max, def) => (typeof v === 'string' ? v : def == null ? '' : def).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) || (def || '');
  const sid = (v) => (typeof v === 'string' && ID_RE.test(v)) ? v : uid();
  const arr = (v, max) => Array.isArray(v) ? v.slice(0, max) : [];
  const MAX_AMT = 1e9;
  function sanitize(raw) {
    const o = isObj(raw) ? raw : {};
    const out = JSON.parse(JSON.stringify(DEFAULT));
    const seen = new Set();
    out.entries = arr(o.entries, 50000).filter(isObj).map(e => {
      const cat = (typeof e.cat === 'string' && Object.prototype.hasOwnProperty.call(CAT, e.cat)) ? e.cat : 'other';
      let id = sid(e.id); if (seen.has(id)) id = uid(); seen.add(id);
      return { id, item: str(e.item, 60, CAT[cat].name), amount: num(e.amount, 0.01, MAX_AMT, 0), cat, type: CAT[cat].type, date: okDate(e.date) ? e.date : '', ts: num(e.ts, 0, 1e14, 0) };
    }).filter(e => e.amount > 0 && e.date);
    out.budget = num(o.budget, 0, MAX_AMT, 0);
    out.goals = arr(o.goals, 200).filter(isObj).map(g => ({
      id: sid(g.id), name: str(g.name, 40, 'เป้าหมาย'), emoji: str(g.emoji, 8, '🎯'), target: num(g.target, 0.01, MAX_AMT, 0), saved: num(g.saved, 0, MAX_AMT, 0),
      deadline: okDate(g.deadline) ? g.deadline : '', created: okDate(g.created) ? g.created : '', ms: arr(g.ms, 4).filter(m => [25, 50, 75, 100].includes(m))
    })).filter(g => g.target > 0);
    out.debts = arr(o.debts, 200).filter(isObj).map(d => {
      const bal = num(d.balance, 0, MAX_AMT, 0);
      return { id: sid(d.id), name: str(d.name, 40, 'หนี้'), balance: bal, original: Math.max(bal, num(d.original, 0, MAX_AMT, bal)), rate: num(d.rate, 0, 100, 0), minPay: num(d.minPay, 0, MAX_AMT, 0), created: okDate(d.created) ? d.created : '' };
    });
    out.strategy = o.strategy === 'avalanche' ? 'avalanche' : 'snowball';
    out.extra = num(o.extra, 0, MAX_AMT, 0);
    const r = isObj(o.reminder) ? o.reminder : {};
    out.reminder = { time: (typeof r.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)) ? r.time : '20:00', notify: r.notify === true, lastShown: okDate(r.lastShown) ? r.lastShown : '' };
    out.noSpend = [...new Set(arr(o.noSpend, 5000).filter(okDate))];
    out.useDays = [];
    out.learned = {};
    if (isObj(o.learned)) Object.keys(o.learned).slice(0, 2000).forEach(k => {
      const v = o.learned[k];
      if (typeof k === 'string' && k.length >= 2 && k.length <= 30 && k !== '__proto__' && k !== 'constructor' && k !== 'prototype' && typeof v === 'string' && Object.prototype.hasOwnProperty.call(CAT, v)) out.learned[k] = v;
    });
    const flags = (src, valOk) => { const f = {}; if (isObj(src)) Object.keys(src).slice(0, 5000).forEach(k => { if (/^[\w-]{1,40}$/.test(k) && valOk(src[k])) f[k] = src[k]; }); return f; };
    out.badges = flags(o.badges, v => okDate(v));
    out.celebrated = flags(o.celebrated, v => okDate(v) || v === 1);
    out.lastBackup = okDate(o.lastBackup) ? o.lastBackup : '';
    out.firstUse = okDate(o.firstUse) ? o.firstUse : todayStr();
    out.followAsk = ['pending', 'later', 'clicked'].includes(o.followAsk) ? o.followAsk : 'pending';
    out.tipOffset = Math.floor(num(o.tipOffset, 0, 10000, 0));
    const pr = isObj(o.profile) ? o.profile : {};
    out.profile = {
      name: str(pr.name, 20, '').replace(/[<>&"'`]/g, ''),
      prefix: PREFIXES.includes(pr.prefix) ? pr.prefix : 'คุณ',
      payday: Math.floor(num(pr.payday, 0, 31, 0)),
      payType: PAYTYPES.includes(pr.payType) ? pr.payType : (num(pr.payday, 1, 31, 0) ? 'monthly' : ''),
      payWeekday: Math.floor(num(pr.payWeekday, 0, 6, 5)),
      payAnchor: okDate(pr.payAnchor) ? pr.payAnchor : '',
      focus: FOCUSES.includes(pr.focus) ? pr.focus : ''
    };
    out.onboarded = o.onboarded === true;
    out.tipSeen = flags(o.tipSeen, v => okDate(v));
    out.tipsDone = Math.floor(num(o.tipsDone, 0, 100000, 0));
    out.greetedOn = okDate(o.greetedOn) ? o.greetedOn : '';
    return out;
  }
  function load() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { raw = {}; }
    S = sanitize(raw);
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(S)); }
    catch (e) { toast('บันทึกไม่สำเร็จ พื้นที่ในเบราว์เซอร์อาจเต็ม ลองสำรองข้อมูลก่อนนะคะ'); }
  }

  // ---------------- ui helpers ----------------
  let toastTimer;
  function toast(msg, action) {
    const root = $('toastRoot');
    root.innerHTML = '<div class="toast"><span>' + esc(msg) + '</span>' + (action ? '<button id="toastAct">' + esc(action.label) + '</button>' : '') + '</div>';
    if (action) $('toastAct').onclick = () => { action.fn(); root.innerHTML = ''; };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { root.innerHTML = ''; }, action ? 6000 : 3000);
  }
  function openSheet(html, onMount) {
    const root = $('modalRoot');
    root.innerHTML = '<div class="scrim" id="scrim"><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>' + html + '</div></div>';
    $('scrim').addEventListener('click', (e) => { if (e.target.id === 'scrim') closeSheet(); });
    if (onMount) onMount(root.querySelector('.sheet'));
  }
  const celebQueue = [];
  function closeSheet() {
    $('modalRoot').innerHTML = '';
    if (celebQueue.length) { const c = celebQueue.shift(); setTimeout(() => showCelebration(c[0], c[1], c[2]), 250); }
  }
  function catOptions(sel) {
    return P.CATEGORIES.map(c => '<option value="' + c.id + '"' + (c.id === sel ? ' selected' : '') + '>' + c.emoji + ' ' + esc(c.name) + '</option>').join('');
  }
  function iconFor(cat) { const c = CAT[cat] || CAT.other; return '<div class="ico" style="background:' + c.color + '22">' + c.emoji + '</div>'; }
  function amtClass(t) { return t === 'income' ? 'inc' : t === 'save' ? 'sav' : 'exp'; }
  function sign(t) { return t === 'income' ? '+' : t === 'save' ? '→' : '−'; }

  // ---------------- confetti ----------------
  function confetti() {
    const cv = $('confetti'), ctx = cv.getContext('2d');
    cv.width = innerWidth; cv.height = innerHeight;
    const colors = ['#307E82', '#F4BE50', '#E59BB4', '#5DB38A', '#F08A3C', '#5B8DD6'];
    const ps = Array.from({ length: 140 }, () => ({
      x: cv.width / 2 + (Math.random() - .5) * 120, y: cv.height * .35,
      vx: (Math.random() - .5) * 13, vy: -Math.random() * 13 - 4, s: 5 + Math.random() * 6,
      r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: colors[(Math.random() * colors.length) | 0]
    }));
    let f = 0;
    (function tick() {
      ctx.clearRect(0, 0, cv.width, cv.height);
      ps.forEach(p => { p.vy += .35; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
      if (++f < 150) requestAnimationFrame(tick); else ctx.clearRect(0, 0, cv.width, cv.height);
    })();
  }
  // extra = HTML built by our own code with every value escaped (e.g. videoCard)
  function celebrate(title, msg, key, extra) {
    if (key) { if (S.celebrated[key]) return; S.celebrated[key] = todayStr(); save(); }
    if ($('modalRoot').innerHTML) { celebQueue.push([title, msg, extra]); return; }
    showCelebration(title, msg, extra);
  }
  function showCelebration(title, msg, extra) {
    confetti();
    openSheet('<div class="celebrate"><img src="fon.webp" alt="พี่ฝน"><div class="big">' + esc(title) + '</div><p>' + esc(msg) + '</p>' + (extra || '') + '<button class="btn block" id="celOk">ขอบคุณค่ะพี่ฝน 💛</button></div>', () => { $('celOk').onclick = closeSheet; });
  }

  // ---------------- streak & badges ----------------
  function activeDays() {
    const set = new Set(S.entries.map(e => e.date));
    S.noSpend.forEach(d => set.add(d));
    return set;
  }
  function streak() {
    const set = activeDays();
    let d = todayStr(), n = 0;
    if (!set.has(d)) d = addDays(d, -1); // ยังไม่จดวันนี้ ก็ยังไม่ขาด
    while (set.has(d)) { n++; d = addDays(d, -1); }
    return n;
  }
  function bestStreak() {
    const days = [...activeDays()].sort();
    let best = 0, cur = 0, prev = null;
    days.forEach(d => { cur = (prev && addDays(prev, 1) === d) ? cur + 1 : 1; best = Math.max(best, cur); prev = d; });
    return best;
  }
  const BADGES = [
    { id: 'first', e: '🌱', name: 'จดครั้งแรก', test: () => S.entries.length > 0 },
    { id: 's3', e: '🔥', name: 'ต่อเนื่อง 3 วัน', test: () => bestStreak() >= 3 },
    { id: 's7', e: '⭐', name: 'ครบ 1 สัปดาห์', test: () => bestStreak() >= 7 },
    { id: 's30', e: '🏔️', name: 'ครบ 30 วัน', test: () => bestStreak() >= 30 },
    { id: 'nospend', e: '🧘', name: 'วันไม่ใช้เงิน', test: () => S.noSpend.length > 0 },
    { id: 'budget', e: '🎯', name: 'ตั้งงบแล้ว', test: () => S.budget > 0 },
    { id: 'goal1', e: '🐷', name: 'มีเป้าเก็บเงิน', test: () => S.goals.length > 0 },
    { id: 'goaldone', e: '🏆', name: 'เก็บครบเป้า', test: () => S.goals.some(g => g.saved >= g.target) },
    { id: 'debtplan', e: '🗺️', name: 'มีแผนปลดหนี้', test: () => S.debts.length > 0 },
    { id: 'debtfree1', e: '🕊️', name: 'ปิดหนี้ได้ 1 ก้อน', test: () => S.debts.some(d => d.balance <= 0) },
    { id: 'saver', e: '💚', name: 'เก็บได้ 10% ของรายรับ', test: () => { const m = monthStats(new Date().getFullYear(), new Date().getMonth()); return m.income > 0 && m.saved / m.income >= 0.1; } },
    { id: 'backup', e: '💾', name: 'สำรองข้อมูล', test: () => !!S.lastBackup }
  ];
  function checkBadges() {
    const fresh = BADGES.filter(b => !S.badges[b.id] && b.test());
    fresh.forEach(b => { S.badges[b.id] = todayStr(); });
    if (fresh.length) save();
    // ฉลองเฉพาะเหรียญที่ใหญ่ที่สุดในรอบนี้ ไม่ให้เด้งซ้อนกัน
    const pick = ['s30', 's7', 's3', 'first'].find(id => fresh.some(b => b.id === id));
    fresh.filter(b => b.id === pick).forEach(b => {
      {
        if (b.id === 's3') celebrate('จดต่อเนื่อง 3 วันแล้ว!', 'นิสัยดีๆ เริ่มก่อตัวแล้วนะคะ พี่ฝนภูมิใจมากเลย', 'b_' + b.id);
        else if (b.id === 's7') celebrate('ครบ 1 สัปดาห์เต็ม!', 'คุณรู้แล้วว่าเงินไปไหนตลอดทั้งสัปดาห์ นี่คือก้าวสำคัญจริงๆ ค่ะ', 'b_' + b.id);
        else if (b.id === 's30') celebrate('30 วันติดกัน สุดยอด!', 'ตอนนี้การจดเงินกลายเป็นนิสัยของคุณแล้วค่ะ 🏔️', 'b_' + b.id);
        else if (b.id === 'first') toast('🌱 จดรายการแรกแล้ว เก่งมากค่ะ!');
      }
    });
  }

  // ---------------- greeting & tips ----------------
  // ---------------- วันเงินเข้า ----------------
  const PAY_TXT = { monthly: 'เดือนละครั้ง (วันที่เดิม)', gov1: 'ข้าราชการ / ลูกจ้างประจำ (รับรอบเดียว)', gov2: 'ข้าราชการ / ลูกจ้างประจำ (รับ 2 รอบ)', pension: 'ข้าราชการบำนาญ', weekly: 'ทุกสัปดาห์', biweekly: 'ทุก 2 สัปดาห์', daily: 'รายวัน', irregular: 'ไม่แน่นอน / ฟรีแลนซ์' };
  // { is, round, known } for a date string; known = false when the calendar for that year is missing
  function payInfo(ds) {
    const p = S.profile, d = parseD(ds), y = d.getFullYear(), m = d.getMonth() + 1, day = d.getDate();
    const cal = (C.govPaydays || {})[y];
    switch (p.payType) {
      case 'monthly': { if (!p.payday) return { is: false, known: false }; const last = new Date(y, m, 0).getDate(); return { is: Math.min(p.payday, last) === day, known: true }; }
      case 'gov1': case 'gov2': {
        if (!cal || !cal.gov[m]) return { is: false, known: false };
        const [r1, r2] = cal.gov[m];
        if (day === r2) return { is: true, round: p.payType === 'gov2' ? 2 : 0, known: true };
        return { is: p.payType === 'gov2' && day === r1, round: 1, known: true };
      }
      case 'pension': return cal && cal.pension[m] ? { is: cal.pension[m] === day, known: true } : { is: false, known: false };
      case 'weekly': return { is: d.getDay() === p.payWeekday, known: true };
      case 'biweekly': return p.payAnchor ? { is: ((daysBetween(p.payAnchor, ds) % 14) + 14) % 14 === 0, known: true } : { is: false, known: false };
      default: return { is: false, known: false };
    }
  }
  function nextPayday(from) {
    if (!['monthly', 'gov1', 'gov2', 'pension', 'weekly', 'biweekly'].includes(S.profile.payType)) return '';
    for (let i = 0; i < 45; i++) { const ds = addDays(from, i); if (payInfo(ds).is) return ds; }
    return '';
  }
  function describePay() {
    const p = S.profile;
    if (!p.payType) return 'ไม่ระบุ';
    let t = PAY_TXT[p.payType];
    if (p.payType === 'monthly' && p.payday) t = 'ทุกวันที่ ' + p.payday;
    if (p.payType === 'weekly') t += ' (วัน' + P.WEEKDAY_NAMES[p.payWeekday] + ')';
    const nx = nextPayday(todayStr());
    if (nx) t += ' · ครั้งถัดไป ' + dayLabel(nx);
    else if (['gov1', 'gov2', 'pension'].includes(p.payType)) t += ' · ยังไม่มีปฏิทินของกรมบัญชีกลางปีนี้ในแอป';
    return t;
  }

  // ---------------- รู้จักกันก่อน (ไม่บังคับ ไม่ถามรายรับ) ----------------
  const FOCUS_TXT = { track: '🔎 อยากรู้ว่าเงินไปไหน', save: '🐷 เก็บเงินก้อนแรก', debt: '🕊️ ปลดหนี้' };
  function profileSheet(first) {
    const p = S.profile;
    const dayOpts = Array.from({ length: 31 }, (_, i) => '<option value="' + (i + 1) + '"' + (p.payday === i + 1 ? ' selected' : '') + '>วันที่ ' + (i + 1) + (i === 30 ? ' (หรือสิ้นเดือน)' : '') + '</option>').join('');
    const typeOpts = '<option value="">ยังไม่บอก</option>' + Object.entries(PAY_TXT).map(([k, v]) => '<option value="' + k + '"' + (p.payType === k ? ' selected' : '') + '>' + v + '</option>').join('');
    const wdOpts = P.WEEKDAY_NAMES.map((w, i) => '<option value="' + i + '"' + (p.payWeekday === i ? ' selected' : '') + '>วัน' + w + '</option>').join('');
    const preOpts = PREFIXES.map(x => '<option value="' + x + '"' + (p.prefix === x ? ' selected' : '') + '>' + (x || 'ไม่ต้องมีคำนำหน้า') + '</option>').join('');
    openSheet((first ? '<div class="fon"><img src="fon.webp" alt=""><div class="bubble grow">สวัสดีค่ะ พี่ฝนเองนะคะ 😊 ขอรู้จักกันนิดนึง จะได้คุยกันถูกคอ ข้ามได้ทุกข้อเลยค่ะ</div></div>' : '<h2>พี่ฝนเรียกคุณว่า</h2>') +
      '<div class="row" style="gap:8px;margin-top:10px"><label class="field" style="flex:0 0 38%"><span>คำนำหน้า</span><select class="input" id="pfPrefix">' + preOpts + '</select></label>' +
      '<label class="field grow"><span>ชื่อเล่น</span><input class="input" id="pfName" maxlength="20" autocomplete="nickname" placeholder="เช่น มิน" value="' + esc(p.name) + '"></label></div>' +
      '<label class="field"><span>ได้เงินแบบไหน (พี่ฝนจะชวนแบ่งเงินเก็บวันเงินเข้า)</span><select class="input" id="pfPayType">' + typeOpts + '</select></label>' +
      '<div id="pfPayMore"></div>' +
      '<div class="field"><span>ตอนนี้อยากโฟกัสเรื่องไหน</span><div class="chips" id="pfFocus">' +
      Object.entries(FOCUS_TXT).map(([k, v]) => '<button type="button" class="chip' + (p.focus === k ? ' on' : '') + '" data-f="' + k + '">' + v + '</button>').join('') + '</div></div>' +
      '<div class="row" style="margin-top:14px"><button class="btn line grow" id="pfSkip">' + (first ? 'ข้ามไปก่อน' : 'ยกเลิก') + '</button><button class="btn grow" id="pfSave">' + (first ? 'เริ่มเลย' : 'บันทึก') + '</button></div>', () => {
      let focus = p.focus;
      const more = () => {
        const t = $('pfPayType').value;
        $('pfPayMore').innerHTML =
          t === 'monthly' ? '<label class="field"><span>เงินเข้าทุกวันที่</span><select class="input" id="pfPayday">' + dayOpts + '</select></label>' :
          t === 'weekly' ? '<label class="field"><span>เงินเข้าทุก</span><select class="input" id="pfWeekday">' + wdOpts + '</select></label>' :
          t === 'biweekly' ? '<label class="field"><span>ครั้งล่าสุดที่ได้เงิน</span><input class="input" type="date" id="pfAnchor" value="' + esc(p.payAnchor || todayStr()) + '"></label>' :
          ['gov1', 'gov2', 'pension'].includes(t) ? '<p class="tiny muted" style="margin:0 0 8px">พี่ฝนใช้วันจ่ายตามปฏิทินของกรมบัญชีกลางให้เองค่ะ ไม่ต้องกรอก</p>' : '';
      };
      more(); $('pfPayType').onchange = more;
      document.querySelectorAll('#pfFocus [data-f]').forEach(b => b.onclick = () => {
        focus = focus === b.dataset.f ? '' : b.dataset.f;
        document.querySelectorAll('#pfFocus [data-f]').forEach(x => x.classList.toggle('on', x.dataset.f === focus));
      });
      $('pfSkip').onclick = () => { S.onboarded = true; save(); closeSheet(); };
      $('pfSave').onclick = () => {
        const name = $('pfName').value.replace(/[\u0000-\u001f\u007f<>&"'`]/g, '').trim().slice(0, 20);
        const prefix = PREFIXES.includes($('pfPrefix').value) ? $('pfPrefix').value : 'คุณ';
        const payType = PAYTYPES.includes($('pfPayType').value) ? $('pfPayType').value : '';
        const payday = $('pfPayday') ? Math.max(0, Math.min(31, parseInt($('pfPayday').value, 10) || 0)) : (payType === 'monthly' ? p.payday : 0);
        const payWeekday = $('pfWeekday') ? Math.max(0, Math.min(6, parseInt($('pfWeekday').value, 10) || 0)) : p.payWeekday;
        const payAnchor = $('pfAnchor') && okDate($('pfAnchor').value) ? $('pfAnchor').value : p.payAnchor;
        S.profile = { name, prefix, payType, payday, payWeekday, payAnchor, focus: FOCUSES.includes(focus) ? focus : '' };
        S.onboarded = true; nameToday = true; tipCache = null; save(); closeSheet(); renderAll();
        toast(name ? 'ยินดีที่ได้รู้จักนะคะ ' + prefix + name + ' 💛' : 'เรียบร้อยค่ะ 💛');
      };
    });
  }

  // ---------------- ตั้งต้นปีใหม่ + สรุปปีของฉัน ----------------
  function renderNewYear() {
    const now = new Date(), m = now.getMonth(), d = now.getDate();
    const show = (m === 11 && d >= 26) || (m === 0 && d <= 14);
    const by = (m === 11 ? now.getFullYear() + 1 : now.getFullYear()) + 543;
    const key = 'nydismiss_' + by;
    const card = $('nyCard');
    if (!show || S.celebrated[key]) { card.classList.add('hidden'); return; }
    const gName = 'เป้าหมายปี ' + by;
    const hasGoal = S.goals.some(g => g.name === gName);
    card.classList.remove('hidden');
    card.innerHTML = '<div class="row between"><h2 style="margin:0">🎍 ตั้งต้นปี ' + by + '</h2><button class="btn sm ghost" id="nyClose" aria-label="ปิด">✕</button></div>' +
      '<p class="small" style="margin:6px 0 10px">ปีใหม่คือหน้าใหม่ค่ะ' + (callName() ? ' ' + esc(callName()) : '') + ' ไม่ต้องตั้งเป้าใหญ่ ขอแค่ 3 อย่างเล็กๆ ที่ทำได้ใน 1 นาที</p>' +
      '<div class="row wrapf" style="gap:6px">' +
      (hasGoal ? '<span class="tiplink">✓ ตั้งเป้าปี ' + by + ' แล้ว</span>' : '<button class="btn sm" id="nyGoal">🎯 ตั้งเป้าปี ' + by + '</button>') +
      (S.budget > 0 ? '<span class="tiplink">✓ มีงบรายเดือนแล้ว</span>' : '<button class="btn sm line" data-go="set">💰 ตั้งงบเดือนแรก</button>') +
      '<button class="btn sm gold" id="nyYir">📸 สรุปปีของฉัน</button></div>';
    $('nyClose').onclick = () => { S.celebrated[key] = todayStr(); save(); renderNewYear(); };
    if ($('nyGoal')) $('nyGoal').onclick = () => goalForm({ name: gName, emoji: '🎯' });
    $('nyYir').onclick = () => { showTab('sum'); setTimeout(() => yirSheet(), 250); };
  }
  function yirYear() { const n = new Date(); return n.getMonth() === 0 ? n.getFullYear() - 1 : n.getFullYear(); }
  function yearStats(y) {
    const pre = y + '-';
    const list = S.entries.filter(e => e.date.startsWith(pre));
    const days = new Set(list.map(e => e.date)); S.noSpend.forEach(x => { if (x.startsWith(pre)) days.add(x); });
    const by = {};
    let exp = 0, saved = 0, debtPaid = 0;
    list.forEach(e => {
      if (e.type === 'expense') { exp += e.amount; by[e.cat] = (by[e.cat] || 0) + e.amount; if (e.cat === 'debt') debtPaid += e.amount; }
      if (e.type === 'save') saved += e.amount;
    });
    const top = Object.entries(by).filter(([c]) => c !== 'other' && c !== 'debt').sort((a, b) => b[1] - a[1])[0];
    const noSpend = S.noSpend.filter(x => x.startsWith(pre)).length;
    return { y, n: list.length, days: days.size, exp, saved, debtPaid, top: top ? top[0] : '', noSpend, badges: Object.keys(S.badges).length, best: bestStreak() };
  }
  function renderYir() {
    const card = $('yirCard');
    const n = new Date(), show = (n.getMonth() === 11 && n.getDate() >= 15) || n.getMonth() === 0;
    const st = yearStats(yirYear());
    if (!show || st.n < 5) { card.classList.add('hidden'); return; }
    card.classList.remove('hidden');
    card.innerHTML = '<h2>📸 สรุปปี ' + (st.y + 543) + ' ของฉัน</h2><p class="small" style="margin:0 0 8px">จดไป ' + st.days + ' วัน ' + st.n + ' รายการ' + (st.top ? ' · จ่ายกับ' + esc(CAT[st.top].name) + 'มากสุด' : '') + '</p><button class="btn sm gold" id="yirBtn">ทำรูปไว้แชร์</button>';
    $('yirBtn').onclick = () => yirSheet();
  }
  async function yirCanvas(st, showMoney) {
    const W = 1080, H = 1350, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d');
    try { await Promise.all(['600 64px Kanit', '500 40px Kanit', '400 36px Sarabun'].map(f => document.fonts.load(f, 'ก'))); } catch (e) { /* system font fallback */ }
    const bg = x.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#307E82'); bg.addColorStop(1, '#1F5457');
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    x.fillStyle = '#F4BE50'; x.beginPath(); x.arc(W - 120, 140, 70, 0, 7); x.fill();
    const img = new Image(); img.src = 'fon.webp';
    await new Promise(r => { img.onload = r; img.onerror = r; });
    x.fillStyle = '#FBF7EE'; roundRect(x, 70, 300, W - 140, H - 420, 40); x.fill();
    if (img.naturalWidth) { x.save(); x.beginPath(); x.arc(W / 2, 300, 110, 0, 7); x.closePath(); x.fillStyle = '#fff'; x.fill(); x.clip(); x.drawImage(img, W / 2 - 110, 190, 220, 220); x.restore(); }
    x.textAlign = 'center'; x.fillStyle = '#fff';
    x.font = '600 66px Kanit, sans-serif'; x.fillText('ปี ' + (st.y + 543) + ' ของฉัน', W / 2, 120);
    x.font = '400 36px Sarabun, sans-serif'; x.fillText('สมุดเงินพี่ฝน', W / 2, 175);
    const rows = [['✅', 'จดเงินไป', st.days + ' วัน'], ['📝', 'จำนวนรายการ', st.n + ' รายการ'], ['🔥', 'จดต่อเนื่องสูงสุด', st.best + ' วัน']];
    if (st.noSpend) rows.push(['🌿', 'วันไม่ใช้เงิน', st.noSpend + ' วัน']);
    if (st.top) rows.push([CAT[st.top].emoji, 'จ่ายกับอะไรมากสุด', CAT[st.top].name]);
    if (showMoney && st.saved) rows.push(['🐷', 'เก็บ/ลงทุนไป', fmt0(st.saved)]);
    if (showMoney && st.debtPaid) rows.push(['🕊️', 'จ่ายหนี้ไป', fmt0(st.debtPaid)]);
    if (st.badges) rows.push(['🏅', 'เหรียญที่ได้', st.badges + ' เหรียญ']);
    let yy = 470;
    rows.slice(0, 7).forEach(([e, k, v]) => {
      x.textAlign = 'left'; x.fillStyle = '#6B7C80'; x.font = '400 38px Sarabun, sans-serif'; x.fillText(e + '  ' + k, 130, yy);
      x.textAlign = 'right'; x.fillStyle = '#1F5457'; x.font = '600 44px Kanit, sans-serif'; x.fillText(v, W - 130, yy);
      yy += 92;
    });
    x.textAlign = 'center'; x.fillStyle = '#B8861F'; x.font = '500 40px Kanit, sans-serif';
    x.fillText('รู้ทันเงินตัวเอง ทีละวัน 💛', W / 2, H - 175);
    x.fillStyle = '#fff'; x.font = '400 34px Sarabun, sans-serif';
    x.fillText('แอปฟรีจากช่อง ' + C.channelName + ' · YouTube ' + C.handle, W / 2, H - 50);
    return cv;
  }
  function roundRect(x, l, t, w, h, r) { x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath(); }
  async function yirSheet() {
    const st = yearStats(yirYear());
    let showMoney = false, blob = null;
    openSheet('<h2>สรุปปี ' + (st.y + 543) + ' ของฉัน</h2><div id="yirPrev" class="empty">กำลังวาดรูป…</div>' +
      '<label class="row small" style="gap:8px;margin:10px 0"><input type="checkbox" id="yirMoney"> แสดงยอดเงิน (ปกติซ่อนไว้ เพื่อความเป็นส่วนตัว)</label>' +
      '<div class="row"><button class="btn line grow" id="yirClose">ปิด</button><button class="btn grow" id="yirShare">แชร์ / บันทึกรูป</button></div>', () => {
      const draw = async () => {
        const cv = await yirCanvas(st, showMoney);
        blob = await new Promise(r => cv.toBlob(r, 'image/png'));
        if (!$('yirPrev')) return;
        const url = URL.createObjectURL(blob);
        $('yirPrev').className = ''; $('yirPrev').innerHTML = '<img class="yirimg" alt="สรุปปีของฉัน" src="' + url + '">';
      };
      draw();
      $('yirMoney').onchange = () => { showMoney = $('yirMoney').checked; draw(); };
      $('yirClose').onclick = closeSheet;
      $('yirShare').onclick = async () => {
        if (!blob) return;
        const file = new File([blob], 'สรุปปี-' + (st.y + 543) + '.png', { type: 'image/png' });
        try {
          if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], text: 'ปีนี้ฉันจดเงินไป ' + st.days + ' วัน กับสมุดเงินพี่ฝน 💛' }); return; }
        } catch (e) { if (e && e.name === 'AbortError') return; }
        download(file.name, blob, 'image/png');
      };
    });
  }

  // ---------------- พี่ฝนพูด: เลือกบทตามสถานการณ์ (ลำดับความสำคัญ) ----------------
  const dayIndex = () => Math.floor(parseD(todayStr()).getTime() / 864e5);
  const hashStr = (x) => { let h = 0; for (const c of x) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };
  let nameToday = null;  // the name is said on the first greeting of the day only
  function callName() {
    const p = S.profile;
    return p.name ? (p.prefix + p.name) : '';
  }
  function fillLine(tpl, vars, useName) {
    const nm = useName ? callName() : '';
    return tpl.replace(/\{(\w+)\}/g, (m, k) => {
      if (k === 'name') return nm ? ' ' + esc(nm) + ' ' : '';
      return vars[k] != null ? esc(String(vars[k])) : '';
    }).replace(/ +(?=[ ,!?.])/g, '').replace(/ {2,}/g, ' ');
  }
  function lastActiveBefore(t) {
    let best = '';
    activeDays().forEach(d => { if (d < t && d > best) best = d; });
    return best;
  }
  function daysBetween(a, b) { return Math.round((parseD(b) - parseD(a)) / 864e5); }
  function mainGoal() { return S.goals.find(g => g.saved < g.target) || null; }
  function lineContext() {
    const t = todayStr(), now = new Date(), h = now.getHours(), day = now.getDate(), wd = now.getDay();
    const todays = S.entries.filter(e => e.date === t);
    const todayN = todays.length;
    const incToday = todays.filter(e => e.type === 'income').reduce((a, e) => a + e.amount, 0);
    const last = lastActiveBefore(t);
    const gap = last ? daysBetween(last, t) : 0;
    const st = streak();
    const g = mainGoal();
    const near = S.goals.find(x => x.target > 0 && x.saved / x.target >= 0.8 && x.saved < x.target);
    // daily earners would hear the payday line every day, so only an actual income entry counts for them
    const isPayday = incToday > 0 || (S.profile.payType !== 'daily' && payInfo(t).is);
    let over = false;
    if (S.budget > 0) {
      const ms = monthStats(now.getFullYear(), now.getMonth());
      const spentToday = todays.filter(e => e.type === 'expense').reduce((a, e) => a + e.amount, 0);
      const allow = (S.budget - (ms.expense - spentToday)) / (ms.days - day + 1);
      over = spentToday > 0 && spentToday > Math.max(0, allow);
    }
    const alt = dayIndex() % 2 === 0;  // long-running moods (end of month, goal near) alternate with daily lines
    const amt = incToday > 0 ? fmt0(Math.max(100, Math.round(incToday * 0.1 / 100) * 100)) : 'สัก 10%';
    // [key, condition, vars]
    return [
      ['welcome', !S.entries.length && !S.noSpend.length, {}],
      ['back15', todayN === 0 && gap >= 15, {}],
      ['back7', todayN === 0 && gap >= 7, {}],
      ['back3', todayN === 0 && gap >= 3, {}],
      ['newyear', now.getMonth() === 0 && day <= 7 && todayN === 0, { y: now.getFullYear() + 543 }],
      ['payday', isPayday && !!g, { amt, goal: g && g.name }],
      ['paydayNoGoal', isPayday && !g, {}],
      ['overToday', over, {}],
      ['goalNear', !!near && alt, near ? { goal: near.name, pct: Math.floor(near.saved / near.target * 100) } : {}],
      ['streak', todayN > 0 && [3, 7, 14, 21, 30, 60, 100, 200, 365].includes(st), { n: st }],
      ['endmonth', day >= 25 && alt, {}],
      ['monthstart', day <= 3 && todayN === 0, {}],
      ['doneToday', todayN > 0, { n: todayN }],
      ['late', h >= 22 || h < 4, {}],
      ['friday', wd === 5 && h >= 16, {}],
      ['weekend', wd === 0 || wd === 6, {}],
      ['morning', h < 11, {}],
      ['noon', h >= 11 && h < 14, {}],
      ['evening', true, {}]
    ];
  }
  const NAME_KEYS = ['welcome', 'back15', 'back7', 'back3', 'newyear', 'payday', 'paydayNoGoal', 'streak', 'goalNear', 'morning', 'noon', 'evening', 'late', 'friday', 'weekend', 'monthstart', 'endmonth'];
  function greeting() {
    const L = C.lines || {};
    const t = todayStr();
    if (nameToday === null) { nameToday = S.greetedOn !== t; if (nameToday) { S.greetedOn = t; save(); } }
    const hit = lineContext().find(([k, ok]) => ok && Array.isArray(L[k]) && L[k].length);
    if (!hit) return 'วันนี้จ่ายอะไรไปบ้างคะ พูดสั้นๆ ก็พอค่ะ';
    const [k, , vars] = hit;
    const pool = L[k];
    const tpl = pool[(dayIndex() + hashStr(k)) % pool.length];
    // name: first greeting of the day, comebacks and milestones; otherwise plain
    const useName = NAME_KEYS.includes(k) && (nameToday || ['welcome', 'back15', 'back7', 'back3', 'streak', 'newyear'].includes(k));
    return fillLine(tpl, vars, useName);
  }
  function ackLine() {
    const pool = (C.lines && C.lines.ack) || ['จดแล้วค่ะ ✓'];
    return pool[Math.floor(Math.random() * pool.length)];
  }

  // ---------------- ทิป: เลือกให้ตรงกับพฤติกรรม ไม่ซ้ำใน 20 วัน ----------------
  function userTags() {
    const t = todayStr(), from = addDays(t, -14);
    const by = {};
    S.entries.forEach(e => { if (e.date >= from && e.type === 'expense') by[e.cat] = (by[e.cat] || 0) + e.amount; });
    const top = Object.entries(by).filter(([c]) => c !== 'other').sort((a, b) => b[1] - a[1]).slice(0, 2).map(([c]) => c);
    const tags = new Set(['general']);
    top.forEach(c => tags.add(c === 'fun' ? 'shop' : c === 'travel' ? 'general' : c));
    if (by.sub) tags.add('sub');
    const hasDebt = S.debts.some(d => d.balance > 0);
    if (hasDebt || S.profile.focus === 'debt') tags.add('debt');
    if (S.profile.focus === 'save' || S.goals.length) tags.add('save');
    if (S.entries.some(e => e.type === 'income')) tags.add('income');
    if (!hasDebt) tags.add('invest');
    return { tags, hasDebt };
  }
  let tipCache = null;
  function tipToday() {
    const t = todayStr();
    if (tipCache && tipCache.date === t && tipCache.off === S.tipOffset) return tipCache.tip;
    const { tags, hasDebt } = userTags();
    const ok = (tp) => !(hasDebt && (tp.tags || []).includes('invest'));  // no investing nudges while carrying debt
    const fresh = (tp, i) => { const seen = S.tipSeen['t' + i]; return !seen || daysBetween(seen, t) >= 20; };
    const all = C.tips.map((tp, i) => ({ tp, i })).filter(x => ok(x.tp));
    let pool = all.filter(x => fresh(x.tp, x.i) && (x.tp.tags || ['general']).some(g => tags.has(g)));
    if (!pool.length) pool = all.filter(x => fresh(x.tp, x.i));
    if (!pool.length) pool = all;
    const pick = pool[(dayIndex() + S.tipOffset) % pool.length];
    if (S.tipSeen['t' + pick.i] !== t) { S.tipSeen['t' + pick.i] = t; save(); }
    tipCache = { date: t, off: S.tipOffset, tip: Object.assign({ idx: pick.i }, pick.tp) };
    return tipCache.tip;
  }
  function publishedVideos() { const now = Date.now(); return C.videos.filter(v => new Date(v.publish).getTime() <= now); }
  function isNewVideo(v) { const age = Date.now() - new Date(v.publish).getTime(); return age >= 0 && age < 3 * 864e5; }
  function renderTip() {
    const tip = tipToday();
    const vid = tip.video && publishedVideos().find(v => v.id === tip.video);
    const doneKey = 'tipdone_' + tip.idx + '_' + todayStr();
    const done = !!S.celebrated[doneKey];
    $('tipBox').innerHTML = '<div class="small"><b>💡 ทิปวันนี้</b> ' + esc(tip.t) + '</div>' +
      (tip.a ? '<div class="small tipact">⏱️ <b>ลองทำ 1 นาที:</b> ' + esc(tip.a) + '</div>' : '') +
      '<div class="row wrapf" style="gap:6px">' +
      (tip.a ? (done ? '<span class="tiplink" style="cursor:default">✓ ทำแล้ว</span>' : '<button class="tiplink" id="tipDone" style="cursor:pointer">✓ ทำแล้ว</button>') : '') +
      (vid ? '<a class="tiplink" href="' + esc(vid.url) + '" target="_blank" rel="noopener noreferrer">▶ ฟังเรื่องนี้ในคลิป</a>' : '') +
      '<button class="tiplink" id="nextTip" style="cursor:pointer">🔄 ทิปถัดไป</button></div>';
    $('nextTip').onclick = () => { S.tipOffset = (S.tipOffset + 1) % 10000; save(); renderTip(); };
    if ($('tipDone')) $('tipDone').onclick = () => {
      S.celebrated[doneKey] = 1; S.tipsDone++; save(); renderTip();
      const n = S.tipsDone;
      toast(n === 1 ? 'เก่งมากค่ะ! ลงมือทำจริงแล้ว 1 อย่าง 💚' : 'ทำไปแล้ว ' + n + ' ทิป ค่อยๆ ทีละนิดแบบนี้แหละค่ะ 💚');
      checkBadges();
    };
  }
  // ---------------- แนะนำคลิปให้ตรงจังหวะ ----------------
  function videoFor(tag) {
    const pub = publishedVideos();
    const tagged = pub.filter(v => (v.tags || []).includes(tag));
    const list = tagged.length ? tagged : pub;
    if (!list.length) return null;
    const fresh = list.filter(isNewVideo);
    return fresh.length ? fresh[fresh.length - 1] : list[dayIndex() % list.length];
  }
  function videoCard(v, why) {
    if (!v) return '';
    return '<div class="vidrec"><div class="tiny muted">' + esc(why) + (isNewVideo(v) ? ' <span class="newpill">ใหม่</span>' : '') + '</div>' +
      '<a href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer"><b>▶ ' + esc(v.title) + '</b></a>' +
      (v.hook ? '<div class="tiny muted">' + esc(v.hook) + '</div>' : '') + '</div>';
  }

  // ---------------- entries ----------------
  function addEntries(items) {
    const added = items.map(it => ({ id: uid(), item: it.item, amount: +it.amount, cat: it.cat, type: CAT[it.cat].type, date: it.date, ts: Date.now() }));
    S.entries.push(...added);
    // ถ้าจดรายจ่ายในวันที่เคยกด "ไม่ใช้เงิน" → เอาออก
    added.forEach(a => { if (a.type === 'expense') S.noSpend = S.noSpend.filter(d => d !== a.date); });
    save();
    renderAll();
    const total = added.reduce((s, a) => s + (a.type === 'expense' ? a.amount : 0), 0);
    toast(ackLine().replace(/\s*✓$/, '') + ' ' + added.length + ' รายการ' + (total ? ' (' + fmt(total) + ')' : '') + ' ✓', {
      label: 'เลิกทำ', fn: () => { const ids = new Set(added.map(a => a.id)); S.entries = S.entries.filter(e => !ids.has(e.id)); save(); renderAll(); }
    });
    afterAdd(added);
  }
  function afterAdd(added) {
    checkBadges();
    // เตือนงบ
    if (S.budget > 0 && added.some(a => a.type === 'expense')) {
      const d = new Date(); const ms = monthStats(d.getFullYear(), d.getMonth());
      const pct = ms.expense / S.budget * 100;
      if (pct >= 100 && !S.celebrated['over_' + ms.key]) { S.celebrated['over_' + ms.key] = 1; save(); setTimeout(() => toast('เดือนนี้ใช้เกินงบแล้วนะคะ ไม่เป็นไร ลองดูหน้า "สรุป" ว่าหมวดไหนพอลดได้'), 3100); }
      else if (pct >= 80 && !S.celebrated['80_' + ms.key]) { S.celebrated['80_' + ms.key] = 1; save(); setTimeout(() => toast('ใช้ไป 80% ของงบเดือนนี้แล้วค่ะ ค่อยๆ ประคองนะ'), 3100); }
    }
    maybeFollowAsk();
  }
  function learn(itemName, cat) {
    const k = String(itemName || '').toLowerCase().replace(/\s+/g, '');
    if (k.length >= 2 && k.length <= 30 && !['__proto__', 'constructor', 'prototype'].includes(k) && Object.prototype.hasOwnProperty.call(CAT, cat)) { S.learned[k] = cat; }
  }

  // confirm sheet for parsed items (editable)
  function confirmItems(res, heard) {
    if (res.error && !res.items.length) {
      openSheet('<div class="fon"><img src="fon.webp" alt=""><div class="bubble grow">' + esc(res.error) + (heard ? '<br><span class="small muted">ได้ยินว่า: "' + esc(heard) + '"</span>' : '') + '</div></div>' +
        '<div class="row" style="margin-top:12px"><button class="btn line grow" id="cxClose">ปิด</button><button class="btn grow" id="cxManual">จดเอง</button></div>', () => {
        $('cxClose').onclick = closeSheet;
        $('cxManual').onclick = () => confirmItems({ items: [{ item: heard || '', amount: '', cat: 'other', date: todayStr() }] }, '');
      });
      return;
    }
    let items = res.items.map(x => Object.assign({}, x));
    const draw = (sheet) => {
      const rows = items.map((it, i) => '<div class="erow" data-i="' + i + '">' +
        '<input class="input" data-k="item" value="' + esc(it.item) + '" placeholder="รายการ">' +
        '<input class="input num" data-k="amount" type="number" inputmode="decimal" value="' + esc(it.amount) + '" placeholder="บาท">' +
        '<div class="full ctl"><select class="input" data-k="cat">' + catOptions(it.cat) + '</select>' +
        '<input class="input" data-k="date" type="date" value="' + esc(it.date) + '" max="' + addDays(todayStr(), 400) + '">' +
        '<button class="btn danger x" data-del="' + i + '" aria-label="ลบรายการนี้">🗑</button></div></div>').join('');
      sheet.innerHTML = '<div class="grab"></div><h2>ตรวจก่อนบันทึกนะคะ</h2>' +
        (heard ? '<p class="small muted" style="margin:0 0 4px">ได้ยินว่า: "' + esc(heard) + '"</p>' : '') +
        (res.future ? '<div class="banner warn small">วันที่เป็นวันในอนาคต ถ้าไม่ใช่ แก้วันที่ได้เลยค่ะ</div>' : '') +
        rows +
        '<button class="btn sm ghost" id="cxAdd">+ เพิ่มอีกรายการ</button>' +
        '<div class="row" style="margin-top:14px"><button class="btn line grow" id="cxCancel">ยกเลิก</button><button class="btn grow" id="cxSave">บันทึก ' + items.length + ' รายการ</button></div>';
      sheet.querySelectorAll('.erow').forEach(row => {
        const i = +row.dataset.i;
        row.querySelectorAll('[data-k]').forEach(inp => inp.addEventListener('input', () => {
          const k = inp.dataset.k; items[i][k] = inp.value;
          if (k === 'cat') items[i].userCat = true;
        }));
      });
      sheet.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { items.splice(+b.dataset.del, 1); if (!items.length) closeSheet(); else draw(sheet); });
      $('cxAdd').onclick = () => { items.push({ item: '', amount: '', cat: 'other', date: items[0] ? items[0].date : todayStr() }); draw(sheet); };
      $('cxCancel').onclick = closeSheet;
      $('cxSave').onclick = () => {
        const bad = items.find(it => !(parseFloat(it.amount) > 0) || parseFloat(it.amount) > MAX_AMT || !okDate(it.date));
        if (bad) { toast('ใส่จำนวนเงินและวันที่ให้ครบทุกรายการนะคะ'); return; }
        items.forEach(it => {
          it.amount = Math.round(parseFloat(it.amount) * 100) / 100;
          it.item = String(it.item || '').trim().slice(0, 60) || CAT[it.cat].name;
          if (it.userCat) learn(it.item, it.cat);
        });
        closeSheet();
        addEntries(items);
      };
    };
    openSheet('', draw);
  }

  function handleText(text, heard) {
    const res = P.parse(text, { learned: S.learned });
    confirmItems(res, heard);
  }

  function editEntry(id) {
    const e = S.entries.find(x => x.id === id);
    if (!e) return;
    openSheet('<h2>แก้ไขรายการ</h2>' +
      '<label class="field"><span>รายการ</span><input class="input" id="edItem" value="' + esc(e.item) + '"></label>' +
      '<label class="field"><span>จำนวนเงิน (บาท)</span><input class="input num" id="edAmt" type="number" inputmode="decimal" value="' + esc(e.amount) + '"></label>' +
      '<label class="field"><span>หมวด</span><select class="input" id="edCat">' + catOptions(e.cat) + '</select></label>' +
      '<label class="field"><span>วันที่</span><input class="input" id="edDate" type="date" value="' + esc(e.date) + '"></label>' +
      '<div class="row" style="margin-top:12px"><button class="btn danger" id="edDel">ลบ</button><button class="btn line grow" id="edCancel">ยกเลิก</button><button class="btn grow" id="edSave">บันทึก</button></div>', () => {
      $('edCancel').onclick = closeSheet;
      $('edDel').onclick = () => {
        const backup = Object.assign({}, e);
        S.entries = S.entries.filter(x => x.id !== id); save(); closeSheet(); renderAll();
        toast('ลบแล้ว', { label: 'เลิกทำ', fn: () => { S.entries.push(backup); save(); renderAll(); } });
      };
      $('edSave').onclick = () => {
        const amt = parseFloat($('edAmt').value);
        if (!(amt > 0) || amt > MAX_AMT || !okDate($('edDate').value)) { toast('ใส่จำนวนเงินและวันที่ให้ถูกต้องนะคะ'); return; }
        const newCat = $('edCat').value;
        if (newCat !== e.cat) learn($('edItem').value, newCat);
        Object.assign(e, { item: $('edItem').value.trim().slice(0, 60) || CAT[newCat].name, amount: Math.round(amt * 100) / 100, cat: newCat, type: CAT[newCat].type, date: $('edDate').value });
        save(); closeSheet(); renderAll(); toast('แก้ไขแล้วค่ะ');
      };
    });
  }

  function entryRow(e, showDate) {
    return '<li class="item" data-id="' + e.id + '" role="button" tabindex="0">' + iconFor(e.cat) +
      '<div class="grow"><div class="nm">' + esc(e.item) + '</div><div class="tiny muted">' + esc((CAT[e.cat] || CAT.other).name) + (showDate ? ' · ' + dayLabel(e.date) : '') + '</div></div>' +
      '<div class="amt ' + amtClass(e.type) + '">' + sign(e.type) + fmt(e.amount) + '</div></li>';
  }
  function bindRows(root) {
    root.querySelectorAll('.item[data-id]').forEach(li => {
      li.onclick = () => editEntry(li.dataset.id);
      li.onkeydown = (ev) => { if (ev.key === 'Enter') editEntry(li.dataset.id); };
    });
  }

  // ---------------- month stats ----------------
  function monthStats(y, m) {
    const key = monthKey(y, m);
    const list = S.entries.filter(e => e.date.slice(0, 7) === key);
    const sum = (t) => list.filter(e => e.type === t).reduce((s, e) => s + e.amount, 0);
    const income = sum('income'), expense = sum('expense'), saved = sum('save');
    const byCat = {};
    list.filter(e => e.type === 'expense').forEach(e => { byCat[e.cat] = (byCat[e.cat] || 0) + e.amount; });
    const days = new Date(y, m + 1, 0).getDate();
    const daily = Array(days).fill(0);
    list.filter(e => e.type === 'expense').forEach(e => { daily[+e.date.slice(8) - 1] += e.amount; });
    const saveRate = income > 0 ? (saved + Math.max(0, income - expense - saved)) / income * 100 : 0;
    return { key, list, income, expense, saved, left: income - expense - saved, byCat, daily, days, saveRate };
  }

  // ---------------- render: log tab ----------------
  function renderLog() {
    $('greeting').innerHTML = greeting();
    renderNewYear();
    const t = todayStr();
    $('todayDate').textContent = 'วัน' + P.WEEKDAY_NAMES[new Date().getDay()] + ' ' + thaiDate(t);
    const todays = S.entries.filter(e => e.date === t).sort((a, b) => b.ts - a.ts);
    const spent = todays.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
    $('todaySpent').textContent = fmt(spent);
    const d = new Date();
    if (S.budget > 0) {
      const ms = monthStats(d.getFullYear(), d.getMonth());
      const spentBeforeToday = ms.expense - spent;
      const daysLeft = ms.days - d.getDate() + 1;
      const allow = (S.budget - spentBeforeToday) / daysLeft;
      $('allowLabel').textContent = 'งบของวันนี้';
      $('todayAllow').textContent = allow > 0 ? fmt0(allow) : 'เกินงบแล้ว';
      $('todayAllow').style.color = allow > 0 && spent <= allow ? 'var(--teal-d)' : 'var(--red)';
    } else {
      // no budget: show the user's own recent average instead of asking for setup
      const days7 = [];
      for (let i = 1; i <= 7; i++) days7.push(addDays(t, -i));
      const past = S.entries.filter(e => e.type === 'expense' && days7.includes(e.date));
      const nDays = new Set(past.map(e => e.date)).size;
      if (nDays >= 2) {
        $('allowLabel').textContent = 'ปกติใช้วันละ (7 วันก่อน)';
        $('todayAllow').textContent = '≈' + fmt0(past.reduce((a, e) => a + e.amount, 0) / nDays);
        $('todayAllow').style.color = 'var(--teal-d)';
      } else {
        $('allowLabel').textContent = 'งบของวันนี้';
        $('todayAllow').innerHTML = '<button class="btn sm ghost" data-go="set">ตั้งงบ (ไม่บังคับ)</button>';
      }
    }
    $('todayList').innerHTML = todays.length ? todays.map(e => entryRow(e)).join('') : '<li class="empty">ยังไม่มีรายการวันนี้ค่ะ</li>';
    bindRows($('todayList'));
    const isNoSpend = S.noSpend.includes(t);
    const hasExp = todays.some(e => e.type === 'expense');
    $('noSpendBox').innerHTML = hasExp ? '' : isNoSpend
      ? '<div class="banner info small">🧘 วันนี้เป็น "วันไม่ใช้เงิน" เก่งมากค่ะ <button class="x" id="undoNoSpend">ยกเลิก</button></div>'
      : '<button class="btn sm line block" id="noSpendBtn">🧘 วันนี้ไม่ได้ใช้เงินเลย</button>';
    if ($('noSpendBtn')) $('noSpendBtn').onclick = () => {
      S.noSpend.push(t); save(); renderAll(); checkBadges();
      const weekNo = S.noSpend.filter(x => x > addDays(t, -7)).length;
      celebrate('วันไม่ใช้เงิน!', weekNo >= 2 ? 'สัปดาห์นี้ทำได้ ' + weekNo + ' วันแล้ว เงินเก็บยิ้มเลยค่ะ' : 'วันแบบนี้ช่วยให้เงินเก็บโตเงียบๆ เลยค่ะ ภูมิใจในตัวเองได้เลยนะ', 'ns_' + t);
    };
    if ($('undoNoSpend')) $('undoNoSpend').onclick = () => { S.noSpend = S.noSpend.filter(x => x !== t); save(); renderAll(); };
    const st = streak();
    $('streakChip').textContent = st > 0 ? '🔥 ' + st + ' วัน' : '🌱 เริ่มวันนี้';
    $('streakChip').title = 'จดต่อเนื่อง ' + st + ' วัน (สูงสุด ' + bestStreak() + ' วัน)';
  }

  // ---------------- render: summary tab ----------------
  let viewY = new Date().getFullYear(), viewM = new Date().getMonth();
  function donutSVG(parts, total) {
    const R = 52, CIR = 2 * Math.PI * R;
    let off = 0;
    const segs = parts.map(p => {
      const len = total ? p.v / total * CIR : 0;
      const s = '<circle cx="68" cy="68" r="' + R + '" fill="none" stroke="' + p.color + '" stroke-width="22" stroke-dasharray="' + len + ' ' + (CIR - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 68 68)"/>';
      off += len; return s;
    }).join('');
    return '<svg class="donut" viewBox="0 0 136 136" role="img" aria-label="สัดส่วนรายจ่าย"><circle cx="68" cy="68" r="' + R + '" fill="none" stroke="#EEF3F2" stroke-width="22"/>' + segs +
      '<text x="68" y="64" text-anchor="middle" font-family="Kanit" font-size="11" fill="#6B7C80">รวม</text><text x="68" y="81" text-anchor="middle" font-family="Kanit" font-size="14" fill="#1F5457">' + fmt0(total) + '</text></svg>';
  }
  function renderSummary() {
    const ms = monthStats(viewY, viewM);
    const pm = viewM === 0 ? monthStats(viewY - 1, 11) : monthStats(viewY, viewM - 1);
    const now = new Date();
    const isCur = viewY === now.getFullYear() && viewM === now.getMonth();
    $('monthTitle').textContent = P.MONTH_FULL[viewM] + ' ' + (viewY + 543);
    // expense-only users (no income logged) get spending figures instead of a red "remaining"
    const noInc = ms.income === 0;
    const daysSoFar = isCur ? now.getDate() : ms.days;
    const loggedDays = new Set(ms.list.filter(e => e.type === 'expense').map(e => e.date)).size;
    // average from the first day this month the user started logging, so a mid-month start is not diluted
    const expDates = ms.list.filter(e => e.type === 'expense').map(e => +e.date.slice(8, 10));
    const firstDay = expDates.length ? Math.min(...expDates) : 1;
    const avgDay = ms.expense / Math.max(1, daysSoFar - firstDay + 1);
    const kInc = $('mIncome').previousElementSibling, kLeft = $('mLeft').previousElementSibling;
    if (noInc) {
      kInc.textContent = 'เฉลี่ยต่อวัน';
      $('mIncome').textContent = fmt0(avgDay);
      kLeft.textContent = isCur ? 'ถ้าใช้แบบนี้ทั้งเดือน' : 'วันที่จด';
      $('mLeft').textContent = isCur ? '≈' + fmt0(avgDay * ms.days) : loggedDays + ' วัน';
      $('mLeft').style.color = 'var(--teal-d)';
    } else {
      kInc.textContent = 'รายรับ'; kLeft.textContent = 'คงเหลือ';
      $('mIncome').textContent = fmt0(ms.income);
      $('mLeft').textContent = fmt0(ms.left);
      $('mLeft').style.color = ms.left < 0 ? 'var(--red)' : 'var(--teal-d)';
    }
    $('mExpense').textContent = fmt0(ms.expense);
    $('mSave').textContent = fmt0(ms.saved);
    $('nextMonth').disabled = isCur; $('nextMonth').style.opacity = isCur ? .3 : 1;

    // budget
    if (S.budget > 0) {
      const pct = Math.min(100, ms.expense / S.budget * 100);
      const color = pct >= 100 ? 'var(--red)' : pct >= 80 ? 'var(--gold-d)' : 'var(--teal)';
      let extra = '';
      if (isCur) {
        const daysLeft = ms.days - now.getDate() + 1;
        const rem = S.budget - ms.expense;
        extra = rem > 0 ? 'เหลือ ' + fmt0(rem) + ' · ใช้ได้อีกวันละประมาณ ' + fmt0(rem / daysLeft) + ' (' + daysLeft + ' วัน)' : 'เกินงบไป ' + fmt0(-rem) + ' ไม่เป็นไรนะคะ เดือนหน้าลองใหม่';
      } else extra = ms.expense <= S.budget ? 'อยู่ในงบ เยี่ยมมากค่ะ 🎉' : 'เกินงบ ' + fmt0(ms.expense - S.budget);
      $('budgetBox').innerHTML = '<div class="row between small"><span>งบ ' + fmt0(S.budget) + '</span><span class="num">' + Math.round(ms.expense / S.budget * 100) + '%</span></div>' +
        '<div class="bar" style="margin:5px 0"><i style="width:' + pct + '%;background:' + color + '"></i></div><div class="small muted">' + extra + '</div>';
      if (!isCur && ms.expense > 0 && ms.expense <= S.budget) celebrate('เดือน' + P.MONTH_FULL[viewM] + ' อยู่ในงบ!', 'ใช้ไป ' + fmt0(ms.expense) + ' จากงบ ' + fmt0(S.budget) + ' คุมได้อยู่หมัดเลยค่ะ', 'bud_' + ms.key);
    } else {
      $('budgetBox').innerHTML = '<button class="btn sm ghost" data-go="set">ตั้งงบรายเดือน แล้วพี่ฝนจะบอกว่าใช้ได้อีกวันละเท่าไร</button>';
    }

    // health message
    let hm;
    if (!ms.list.length) hm = 'เดือนนี้ยังไม่มีข้อมูลค่ะ เริ่มจดวันนี้ สิ้นเดือนพี่ฝนสรุปให้ดูแบบชัดๆ';
    else if (noInc) {
      hm = (isCur ? 'เดือนนี้จดไปแล้ว <b>' + loggedDays + ' วัน</b> ใช้ไปเฉลี่ยวันละ <b>' + fmt0(avgDay) + '</b> ค่ะ ' : 'เดือนนี้ใช้ไปเฉลี่ยวันละ <b>' + fmt0(avgDay) + '</b> ค่ะ ') +
        'จดแค่รายจ่ายก็เห็นภาพแล้วนะคะ 💚';
      // one soft, optional mention of income, only after a habit has formed
      if (activeDays().size >= 7) hm += '<br><span class="small muted">ถ้าวันไหนสะดวก พูดว่า "เงินเดือนเข้า 18000" พี่ฝนจะบอกได้ด้วยว่าเหลือเก็บเท่าไร ไม่ใส่ก็ไม่เป็นไรค่ะ</span>';
    }
    else {
      const r = Math.round(ms.saveRate);
      if (ms.left < 0) hm = 'เดือนนี้รายจ่ายมากกว่ารายรับ ' + fmt0(-ms.left) + ' ค่ะ ไม่ต้องตกใจนะ ลองดูหมวดที่สูงสุดข้างล่าง แล้วเลือกลดแค่หมวดเดียวก่อน';
      else if (isCur) hm = 'ตอนนี้เงินที่ออมไว้ + เงินที่ยังเหลือ คิดเป็น <b>' + r + '%</b> ของรายรับค่ะ ' + (ms.saved > 0 ? 'ออมไปแล้ว ' + fmt0(ms.saved) + ' เก่งมาก 💚 ' : '') + 'ถ้าประคองแบบนี้ถึงสิ้นเดือน ส่วนที่เหลือย้ายไปเก็บได้เลยนะคะ';
      else if (r >= 20) hm = 'เก็บได้ประมาณ <b>' + r + '%</b> ของรายรับ เก่งมากเลยค่ะ 💚 เงินส่วนนี้คือเมล็ดพันธุ์ของอนาคตเรา';
      else if (r >= 10) hm = 'เก็บได้ประมาณ <b>' + r + '%</b> ของรายรับ มาถูกทางแล้วค่ะ ลองขยับทีละนิดเป็น 15–20% ดูไหม';
      else hm = 'เก็บได้ประมาณ <b>' + r + '%</b> ของรายรับ ยังมีเงินเหลือ ดีแล้วค่ะ ลองตั้ง "จ่ายให้ตัวเองก่อน" ตอนเงินเดือนออกดูนะ';
    }
    // mostly lump-sum totals: suggest a micro-step, never require splitting
    const lump = ms.list.filter(e => e.type === 'expense' && (e.item === 'ใช้จ่ายรวม' || e.item === 'ใช้จ่ายอื่นๆ (จากยอดรวม)')).reduce((a, e) => a + e.amount, 0);
    if (ms.expense > 0 && lump / ms.expense > 0.6) hm += '<br><span class="small muted">จดยอดรวมแบบนี้ดีแล้วค่ะ ถ้าอยากรู้ว่าเงินไปไหน ลองแยกแค่ <b>1 รายการที่ใหญ่สุดของวัน</b> ก็พอ เช่น "ใช้ไป 450 ค่าข้าว 200" แล้วพี่ฝนแยกให้เองค่ะ</span>';
    $('healthMsg').innerHTML = hm;

    // donut + categories
    const parts = Object.entries(ms.byCat).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ c, v, color: CAT[c].color }));
    if (!parts.length) { $('donutWrap').innerHTML = '<div class="empty grow">ยังไม่มีรายจ่ายเดือนนี้</div>'; $('catTable').innerHTML = ''; }
    else {
      $('donutWrap').innerHTML = donutSVG(parts, ms.expense) + '<div class="legend">' + parts.slice(0, 6).map(p => '<div class="lg"><i style="background:' + p.color + '"></i><span>' + CAT[p.c].emoji + ' ' + esc(CAT[p.c].name) + '</span><span class="p">' + Math.round(p.v / ms.expense * 100) + '%</span></div>').join('') + '</div>';
      $('catTable').innerHTML = parts.map(p => {
        const prev = pm.byCat[p.c] || 0;
        let delta = '';
        if (prev > 0) { const ch = Math.round((p.v - prev) / prev * 100); if (Math.abs(ch) >= 5) delta = '<span class="delta ' + (ch > 0 ? 'up' : 'down') + '">' + (ch > 0 ? '▲' : '▼') + Math.abs(ch) + '%</span>'; }
        return '<div class="catrow">' + iconFor(p.c) + '<div class="grow">' + esc(CAT[p.c].name) + ' ' + delta + '<div class="bar" style="height:6px;margin-top:4px"><i style="width:' + (p.v / parts[0].v * 100) + '%;background:' + p.color + '"></i></div></div><div class="amt exp">' + fmt0(p.v) + '</div></div>';
      }).join('') + (pm.expense > 0 ? '<p class="tiny muted" style="margin:6px 0 0">▲▼ เทียบกับเดือนก่อน</p>' : '');
    }

    // daily bars
    const mx = Math.max(1, ...ms.daily);
    const tD = isCur ? now.getDate() : -1;
    $('dailyBars').innerHTML = ms.daily.map((v, i) => '<div class="' + (i + 1 === tD ? 'today' : v === 0 ? 'zero' : '') + '" style="height:' + Math.max(2, v / mx * 100) + '%" title="' + (i + 1) + ': ' + fmt0(v) + '"></div>').join('');
    $('dailyAxis').innerHTML = '<span>1</span><span>' + Math.ceil(ms.days / 2) + '</span><span>' + ms.days + '</span>';

    // insights
    const ins = [];
    const exp = ms.list.filter(e => e.type === 'expense');
    if (exp.length) {
      const elapsed = isCur ? now.getDate() : ms.days;
      const avg = ms.expense / elapsed;
      ins.push(['📅', 'เฉลี่ยใช้วันละ <b>' + fmt0(avg) + '</b>' + (isCur ? ' ถ้าเป็นแบบนี้ทั้งเดือน จะใช้ประมาณ <b>' + fmt0(avg * ms.days) + '</b>' : '')]);
      const top = parts.find(x => x.c !== 'other');  // "อื่นๆ" is mostly lump totals: nothing to act on
      if (top && parts.length > 1) {
        const cut = top.v * 0.1 / elapsed * 365;
        ins.push(['🔍', 'จ่ายกับ <b>' + esc(CAT[top.c].name) + '</b> มากที่สุด (' + Math.round(top.v / ms.expense * 100) + '%) ถ้าลดหมวดนี้ลงแค่ 10% ทั้งปีจะเหลือเพิ่มประมาณ <b>' + fmt0(cut) + '</b>']);
      }
      const big = exp.slice().sort((a, b) => b.amount - a.amount)[0];
      ins.push(['💸', 'รายการใหญ่สุด: <b>' + esc(big.item) + '</b> ' + fmt0(big.amount) + ' (' + dayLabel(big.date) + ')']);
      const sub = ms.byCat.sub || 0;
      if (sub > 0) ins.push(['📱', 'ค่ามือถือ เน็ต & สมาชิก ' + fmt0(sub) + ' ต่อเดือน = ' + fmt0(sub * 12) + ' ต่อปี ลองเช็กว่ามีอันไหนไม่ได้ใช้แล้วไหมคะ']);
      let we = 0, wd = 0, weN = 0, wdN = 0;
      for (let i = 0; i < elapsed; i++) { const dow = new Date(viewY, viewM, i + 1).getDay(); if (dow === 0 || dow === 6) { we += ms.daily[i]; weN++; } else { wd += ms.daily[i]; wdN++; } }
      if (weN && wdN && we / weN > (wd / wdN) * 1.4) ins.push(['🎈', 'วันหยุดใช้มากกว่าวันธรรมดาประมาณ ' + Math.round((we / weN) / (wd / wdN || 1) * 10) / 10 + ' เท่า ลองวางแผนกิจกรรมวันหยุดแบบประหยัดดูไหมคะ']);
      const nsd = S.noSpend.filter(d => d.slice(0, 7) === ms.key).length;
      if (nsd) ins.push(['🧘', 'มี "วันไม่ใช้เงิน" ' + nsd + ' วัน เยี่ยมมากค่ะ']);
      if (pm.expense > 0) {
        const diff = ms.expense - pm.expense;
        if (!isCur) ins.push([diff <= 0 ? '🌿' : '📈', diff <= 0 ? 'ใช้น้อยกว่าเดือนก่อน ' + fmt0(-diff) + ' เก่งมากค่ะ' : 'ใช้มากกว่าเดือนก่อน ' + fmt0(diff) + ' ลองดูหมวดที่มี ▲ ข้างบนนะคะ']);
      }
    }
    $('insights').innerHTML = ins.length ? ins.map(i => '<div class="insight"><span class="e">' + i[0] + '</span><div>' + i[1] + '</div></div>').join('') : '<div class="empty">จดสักสองสามวัน แล้วพี่ฝนจะเริ่มเห็นอะไรน่าสนใจค่ะ</div>';
    // one clip for this month, never investing clips while the user is paying off debt
    let rec = '';
    if (isCur && ms.list.length && !S.debts.some(d => d.balance > 0)) {
      const goodMonth = ms.saved > 0 || (ms.income > 0 && ms.left > 0);
      rec = videoCard(videoFor(goodMonth ? 'start-invest' : 'index'), goodMonth ? 'คลิปแนะนำ: มีเงินเก็บแล้ว ไปต่อยังไงดี' : 'คลิปแนะนำสำหรับเดือนนี้');
    }
    $('vidRec').innerHTML = rec;
    renderYir();

    renderMonthList();
  }
  function renderMonthList() {
    const ms = monthStats(viewY, viewM);
    const q = ($('searchInput').value || '').trim().toLowerCase();
    let list = ms.list.slice();
    if (q) list = list.filter(e => e.item.toLowerCase().includes(q) || CAT[e.cat].name.includes(q));
    list.sort((a, b) => b.date.localeCompare(a.date) || b.ts - a.ts);
    if (!list.length) { $('monthList').innerHTML = '<div class="empty">' + (q ? 'ไม่พบรายการที่ค้นหา' : 'ยังไม่มีรายการ') + '</div>'; return; }
    const groups = {};
    list.forEach(e => { (groups[e.date] = groups[e.date] || []).push(e); });
    let qsum = '';
    if (q) { const tot = list.filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0); qsum = '<p class="small" style="margin:8px 0 0">พบ ' + list.length + ' รายการ รวมรายจ่าย <b>' + fmt(tot) + '</b></p>'; }
    const keys = Object.keys(groups);
    const shown = (q || showAllDays) ? keys : keys.slice(0, 7);
    $('monthList').innerHTML = qsum + shown.map(d => {
      const tot = groups[d].filter(e => e.type === 'expense').reduce((s, e) => s + e.amount, 0);
      return '<div class="dayhead"><span>' + dayLabel(d) + '</span><span>' + (tot ? '−' + fmt(tot) : '') + '</span></div><ul class="list">' + groups[d].map(e => entryRow(e)).join('') + '</ul>';
    }).join('') + (shown.length < keys.length ? '<button class="btn sm line block" id="moreDays" style="margin-top:10px">แสดงอีก ' + (keys.length - shown.length) + ' วัน</button>' : '');
    if ($('moreDays')) $('moreDays').onclick = () => { showAllDays = true; renderMonthList(); };
    bindRows($('monthList'));
  }
  let showAllDays = false;

  // ---------------- goals ----------------
  function avgMonthlyExpense() {
    const now = new Date(); const vals = [];
    for (let i = 1; i <= 3; i++) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); const ms = monthStats(d.getFullYear(), d.getMonth()); if (ms.expense > 0) vals.push(ms.expense); }
    if (!vals.length) { const ms = monthStats(now.getFullYear(), now.getMonth()); if (ms.expense > 0 && now.getDate() >= 7) vals.push(ms.expense / now.getDate() * ms.days); }
    return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  }
  function renderGoals() {
    const avg = avgMonthlyExpense();
    const hasEF = S.goals.some(g => /ฉุกเฉิน/.test(g.name));
    $('efHint').innerHTML = !hasEF ? '<div class="banner info small" style="margin-top:10px"><div>🛟 <b>เงินสำรองฉุกเฉิน</b> คือเป้าแรกที่หลายคนแนะนำ' + (avg ? ' จากที่จดไว้ คุณใช้ประมาณเดือนละ ' + fmt0(avg) + ' เป้า 3 เดือน ≈ <b>' + fmt0(avg * 3) + '</b>' : ' (ประมาณค่าใช้จ่าย 3–6 เดือน)') +
      '<br><button class="btn sm" id="efBtn" style="margin-top:6px">สร้างเป้านี้</button></div></div>' : '';
    if ($('efBtn')) $('efBtn').onclick = () => goalForm({ name: 'เงินสำรองฉุกเฉิน', emoji: '🛟', target: avg ? Math.round(avg * 3 / 100) * 100 : '' });
    $('goalList').innerHTML = S.goals.length ? S.goals.map(g => {
      const pct = Math.min(100, g.saved / g.target * 100);
      let plan = '';
      if (g.saved < g.target && g.deadline) {
        const days = Math.max(1, Math.round((parseD(g.deadline) - parseD(todayStr())) / 864e5));
        const need = g.target - g.saved;
        plan = days > 0 ? 'อีก ' + days + ' วัน · ต้องเก็บเดือนละ ~' + fmt0(need / Math.max(1, days / 30.4)) + ' (วันละ ~' + fmt0(need / days) + ')' : '';
      }
      return '<div class="goal ' + (pct >= 100 ? 'done' : '') + '"><div class="row between"><b>' + esc(g.emoji || '🎯') + ' ' + esc(g.name) + '</b><button class="iconbtn" data-gedit="' + g.id + '" aria-label="แก้ไข">✎</button></div>' +
        '<div class="row between small" style="margin:4px 0"><span class="num">' + fmt0(g.saved) + ' / ' + fmt0(g.target) + '</span><span class="num">' + Math.floor(pct) + '%</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div>' +
        (pct >= 100 ? '<p class="small" style="margin:6px 0 0">🏆 สำเร็จแล้ว! ภูมิใจในตัวเองได้เต็มที่เลยค่ะ</p>' : '<p class="tiny muted" style="margin:6px 0 0">' + (plan || 'เหลืออีก ' + fmt0(g.target - g.saved)) + '</p>') +
        '<div class="row" style="margin-top:8px"><button class="btn sm grow" data-gadd="' + g.id + '">+ หยอดเงิน</button><button class="btn sm line" data-gsub="' + g.id + '">ถอนออก</button></div></div>';
    }).join('') : '<div class="empty">ยังไม่มีเป้าหมาย ลองเริ่มจากเป้าเล็กๆ เช่น 1,000 บาทแรกก็ได้ค่ะ</div>';
    document.querySelectorAll('[data-gadd]').forEach(b => b.onclick = () => goalMoney(b.dataset.gadd, 1));
    document.querySelectorAll('[data-gsub]').forEach(b => b.onclick = () => goalMoney(b.dataset.gsub, -1));
    document.querySelectorAll('[data-gedit]').forEach(b => b.onclick = () => goalForm(S.goals.find(g => g.id === b.dataset.gedit)));
  }
  function goalForm(g) {
    const isNew = !g || !g.id;
    g = g || {};
    const emojis = ['🎯', '🛟', '✈️', '🏠', '🎓', '📱', '🚗', '💍', '👶', '🌴', '🐷', '📈'];
    let em = g.emoji || '🎯';
    openSheet('<h2>' + (isNew ? 'เป้าหมายใหม่' : 'แก้ไขเป้าหมาย') + '</h2>' +
      '<div class="row wrapf" id="emPick" style="gap:6px">' + emojis.map(e => '<button class="chip" data-em="' + e + '" style="font-size:1.2rem;' + (e === em ? 'border-color:var(--teal);background:var(--teal-l)' : '') + '">' + e + '</button>').join('') + '</div>' +
      '<label class="field"><span>ชื่อเป้าหมาย</span><input class="input" id="gName" value="' + esc(g.name || '') + '" placeholder="เช่น เที่ยวญี่ปุ่น"></label>' +
      '<label class="field"><span>ยอดเป้าหมาย (บาท)</span><input class="input num" id="gTarget" type="number" inputmode="decimal" value="' + esc(g.target || '') + '"></label>' +
      (isNew ? '<label class="field"><span>มีอยู่แล้ว (บาท)</span><input class="input num" id="gSaved" type="number" inputmode="decimal" value="' + esc(g.saved || '') + '" placeholder="0"></label>' : '') +
      '<label class="field"><span>อยากได้ภายในวันที่ (ไม่ใส่ก็ได้)</span><input class="input" id="gDead" type="date" value="' + esc(g.deadline || '') + '"></label>' +
      '<div class="row" style="margin-top:12px">' + (isNew ? '' : '<button class="btn danger" id="gDel">ลบ</button>') + '<button class="btn line grow" id="gCancel">ยกเลิก</button><button class="btn grow" id="gSave">บันทึก</button></div>', (sh) => {
      sh.querySelectorAll('[data-em]').forEach(b => b.onclick = () => { em = b.dataset.em; sh.querySelectorAll('[data-em]').forEach(x => { x.style.borderColor = ''; x.style.background = ''; }); b.style.borderColor = 'var(--teal)'; b.style.background = 'var(--teal-l)'; });
      $('gCancel').onclick = closeSheet;
      if ($('gDel')) $('gDel').onclick = () => { S.goals = S.goals.filter(x => x.id !== g.id); save(); closeSheet(); renderAll(); };
      $('gSave').onclick = () => {
        const name = $('gName').value.trim().slice(0, 40), target = parseFloat($('gTarget').value);
        if (!name || !(target > 0) || target > MAX_AMT) { toast('ใส่ชื่อและยอดเป้าหมายด้วยนะคะ'); return; }
        if (isNew) S.goals.push({ id: uid(), name, emoji: em, target, saved: Math.max(0, parseFloat($('gSaved').value) || 0), deadline: okDate($('gDead').value) ? $('gDead').value : '', created: todayStr(), ms: [] });
        else Object.assign(S.goals.find(x => x.id === g.id), { name, emoji: em, target, deadline: okDate($('gDead').value) ? $('gDead').value : '' });
        save(); closeSheet(); renderAll(); checkBadges();
        if (isNew) toast('สร้างเป้าแล้ว ก้าวแรกสำคัญที่สุดค่ะ 🌱');
      };
    });
  }
  function goalMoney(id, dir) {
    const g = S.goals.find(x => x.id === id);
    openSheet('<h2>' + (dir > 0 ? '+ หยอดเงินเข้า' : 'ถอนออกจาก') + ' "' + esc(g.name) + '"</h2>' +
      '<label class="field"><span>จำนวน (บาท)</span><input class="input num" id="gmAmt" type="number" inputmode="decimal" autofocus></label>' +
      (dir > 0 ? '<label class="row small" style="gap:8px;margin:6px 0"><input type="checkbox" id="gmLog" checked> จดเป็นรายการ "ออม & ลงทุน" ด้วย</label>' : '') +
      '<div class="row" style="margin-top:12px"><button class="btn line grow" id="gmCancel">ยกเลิก</button><button class="btn grow" id="gmOk">ตกลง</button></div>', () => {
      $('gmCancel').onclick = closeSheet;
      $('gmOk').onclick = () => {
        const a = parseFloat($('gmAmt').value);
        if (!(a > 0) || a > MAX_AMT) { toast('ใส่จำนวนเงินด้วยนะคะ'); return; }
        const before = g.saved / g.target * 100;
        g.saved = Math.max(0, g.saved + dir * a);
        const logIt = dir > 0 && $('gmLog') && $('gmLog').checked;
        if (logIt) S.entries.push({ id: uid(), item: 'หยอด: ' + g.name, amount: a, cat: 'save', type: 'save', date: todayStr(), ts: Date.now() });
        save(); closeSheet(); renderAll(); checkBadges();
        const after = g.saved / g.target * 100;
        g.ms = g.ms || [];
        const hit = [25, 50, 75, 100].filter(m => before < m && after >= m && !g.ms.includes(m));
        if (hit.length) {
          const m = hit[hit.length - 1]; g.ms.push(...hit); save();
          if (m === 100) celebrate('ถึงเป้า "' + g.name + '" แล้ว!', (callName() ? callName() + ' ' : '') + 'เก็บครบ ' + fmt0(g.target) + ' ด้วยตัวเองเลยนะคะ นี่คือหลักฐานว่าทำได้จริงๆ 🏆', null,
            S.debts.some(d => d.balance > 0) ? '' : videoCard(videoFor('start-invest'), 'อยากให้เงินก้อนต่อไปงอกเงย ลองฟังคลิปนี้ของพี่ฝนดูค่ะ'));
          else celebrate('มาได้ ' + m + '% แล้ว!', m === 50 ? 'ครึ่งทางแล้วค่ะ ส่วนที่ยากที่สุดคือการเริ่ม ซึ่งคุณผ่านมาแล้ว' : m === 75 ? 'อีกนิดเดียวเอง พี่ฝนเชียร์อยู่นะคะ' : 'ก้าวแรกที่มั่นคง ไปต่อแบบสบายๆ ค่ะ');
        } else if (dir > 0) toast('หยอดแล้ว ' + fmt0(a) + ' 🐷');
      };
    });
  }

  // ---------------- debts ----------------
  function simulate(debts, extra, strategy) {
    let ds = debts.filter(d => d.balance > 0).map(d => ({ id: d.id, name: d.name, bal: d.balance, r: (d.rate || 0) / 100 / 12, min: d.minPay || 0 }));
    if (!ds.length) return { months: 0, interest: 0, order: [] };
    const order = ds.slice().sort((a, b) => strategy === 'avalanche' ? (b.r - a.r) || (a.bal - b.bal) : (a.bal - b.bal) || (b.r - a.r)).map(d => d.id);
    const budget = ds.reduce((s, d) => s + d.min, 0) + (extra || 0);
    let month = 0, interest = 0; const done = {};
    while (ds.some(d => d.bal > 0.5) && month < 600) {
      month++;
      ds.forEach(d => { if (d.bal > 0) { const i = d.bal * d.r; d.bal += i; interest += i; } });
      let pool = budget;
      ds.forEach(d => { if (d.bal > 0) { const p = Math.min(d.min, d.bal); d.bal -= p; pool -= p; } });
      for (const id of order) { const d = ds.find(x => x.id === id); if (d.bal > 0 && pool > 0) { const p = Math.min(pool, d.bal); d.bal -= p; pool -= p; } }
      ds.forEach(d => { if (d.bal <= 0.5 && !done[d.id]) { d.bal = 0; done[d.id] = month; } });
    }
    return { months: month >= 600 ? Infinity : month, interest, order, done };
  }
  function monthsToText(m) {
    if (!isFinite(m)) return 'ยังไม่หมด (ยอดผ่อนน้อยกว่าดอกเบี้ย)';
    const y = Math.floor(m / 12), mm = m % 12;
    const d = new Date(); d.setMonth(d.getMonth() + m);
    return (y ? y + ' ปี ' : '') + (mm ? mm + ' เดือน' : '') + ' (ประมาณ ' + P.MONTH_FULL[d.getMonth()] + ' ' + (d.getFullYear() + 543) + ')';
  }
  function renderDebts() {
    const ds = S.debts;
    $('debtList').innerHTML = ds.length ? ds.map(d => {
      const paid = Math.max(0, (d.original || d.balance) - d.balance);
      const pct = d.original ? Math.min(100, paid / d.original * 100) : 0;
      const warn = d.balance > 0 && d.minPay > 0 && d.balance * d.rate / 1200 >= d.minPay;
      return '<div class="goal debt ' + (d.balance <= 0 ? 'done' : '') + '"><div class="row between"><b>' + (d.balance <= 0 ? '🕊️ ' : '💳 ') + esc(d.name) + '</b><button class="iconbtn" data-dedit="' + d.id + '" aria-label="แก้ไข">✎</button></div>' +
        '<div class="row between small" style="margin:4px 0"><span>คงเหลือ <b class="num">' + fmt0(d.balance) + '</b></span><span class="muted">' + (d.rate || 0) + '%/ปี · ผ่อน ' + fmt0(d.minPay) + '/ด.</span></div>' +
        '<div class="bar"><i style="width:' + pct + '%"></i></div><div class="tiny muted" style="margin-top:4px">จ่ายไปแล้ว ' + fmt0(paid) + ' (' + Math.floor(pct) + '%)</div>' +
        (warn ? '<div class="banner warn tiny" style="margin:6px 0 0">ยอดผ่อนน้อยกว่าดอกเบี้ยต่อเดือน (~' + fmt0(d.balance * d.rate / 1200) + ') หนี้จะไม่ลด ลองคุยกับเจ้าหนี้เรื่องปรับโครงสร้างหนี้ได้ค่ะ</div>' : '') +
        (d.balance > 0 ? '<button class="btn sm block" style="margin-top:8px" data-dpay="' + d.id + '">บันทึกการจ่าย</button>' : '<p class="small" style="margin:6px 0 0">ปิดหนี้ก้อนนี้แล้ว! 🎉</p>') + '</div>';
    }).join('') : '<div class="empty">ไม่มีหนี้? ยอดเยี่ยมเลยค่ะ ถ้ามี ใส่ไว้ให้พี่ฝนช่วยวางแผนได้นะ</div>';
    document.querySelectorAll('[data-dpay]').forEach(b => b.onclick = () => debtPay(b.dataset.dpay));
    document.querySelectorAll('[data-dedit]').forEach(b => b.onclick = () => debtForm(S.debts.find(x => x.id === b.dataset.dedit)));

    const active = ds.filter(d => d.balance > 0);
    if (!active.length) { $('debtPlan').innerHTML = ''; return; }
    const strat = S.strategy;
    const a = simulate(ds, +S.extra || 0, strat);
    const other = simulate(ds, +S.extra || 0, strat === 'snowball' ? 'avalanche' : 'snowball');
    const base = simulate(ds, 0, strat);
    const nameOf = (id) => esc((ds.find(d => d.id === id) || {}).name || '');
    $('debtPlan').innerHTML = '<div style="margin-top:12px"><div class="seg" id="stratSeg"><button data-s="snowball" class="' + (strat === 'snowball' ? 'on' : '') + '">⛄ ก้อนเล็กก่อน</button><button data-s="avalanche" class="' + (strat === 'avalanche' ? 'on' : '') + '">🏔️ ดอกสูงก่อน</button></div>' +
      '<p class="tiny muted" style="margin:6px 2px">' + (strat === 'snowball' ? 'ปิดก้อนเล็กสุดก่อน เห็นผลไว มีกำลังใจ' : 'โปะก้อนที่ดอกเบี้ยสูงสุดก่อน ประหยัดดอกเบี้ยที่สุด') + '</p>' +
      '<label class="field"><span>โปะเพิ่มต่อเดือนได้อีก (บาท)</span><input class="input num" id="extraInput" type="number" inputmode="decimal" value="' + esc(S.extra || '') + '" placeholder="0"></label>' +
      '<div class="stat sav" style="margin-top:8px"><div class="k">ถ้าทำตามแผนนี้ จะหมดหนี้ใน</div><div class="v">' + monthsToText(a.months) + '</div><div class="small">ดอกเบี้ยรวมโดยประมาณ ' + fmt0(a.interest) + '</div></div>' +
      (S.extra > 0 && isFinite(base.months) && base.months > a.months ? '<p class="small" style="margin:8px 0 0">✨ โปะเพิ่มเดือนละ ' + fmt0(S.extra) + ' ช่วยให้หมดหนี้เร็วขึ้น <b>' + (base.months - a.months) + ' เดือน</b> และประหยัดดอกเบี้ย <b>' + fmt0(base.interest - a.interest) + '</b></p>' : '') +
      (isFinite(other.months) && Math.abs(other.interest - a.interest) >= 1 ? '<p class="tiny muted" style="margin:6px 0 0">อีกวิธี: ' + monthsToText(other.months) + ' · ดอกเบี้ย ' + fmt0(other.interest) + '</p>' : '') +
      '<p class="small" style="margin:10px 0 4px"><b>ลำดับที่ควรโปะ:</b></p><ol class="small" style="margin:0;padding-left:20px">' + a.order.map(id => '<li>' + nameOf(id) + (a.done && a.done[id] ? ' <span class="muted">— หมดในเดือนที่ ' + a.done[id] + '</span>' : '') + '</li>').join('') + '</ol>' +
      '<p class="tiny muted" style="margin:8px 0 0">ตัวเลขเป็นการคำนวณคร่าวๆ ด้วยดอกเบี้ยคงที่ ยอดจริงขึ้นกับสัญญาและวิธีคิดดอกเบี้ยของเจ้าหนี้แต่ละราย</p></div>';
    document.querySelectorAll('#stratSeg [data-s]').forEach(b => b.onclick = () => { S.strategy = b.dataset.s; save(); renderDebts(); });
    $('extraInput').onchange = () => { S.extra = Math.max(0, parseFloat($('extraInput').value) || 0); save(); renderDebts(); };
  }
  function debtForm(d) {
    const isNew = !d;
    d = d || {};
    openSheet('<h2>' + (isNew ? 'เพิ่มหนี้' : 'แก้ไขหนี้') + '</h2>' +
      '<label class="field"><span>ชื่อ</span><input class="input" id="dName" value="' + esc(d.name || '') + '" placeholder="เช่น บัตรเครดิต A, ผ่อนรถ"></label>' +
      '<label class="field"><span>ยอดคงเหลือตอนนี้ (บาท)</span><input class="input num" id="dBal" type="number" inputmode="decimal" value="' + esc(d.balance != null ? d.balance : '') + '"></label>' +
      '<label class="field"><span>ดอกเบี้ยต่อปี (%) ดูในใบแจ้งหนี้</span><input class="input num" id="dRate" type="number" inputmode="decimal" step="0.01" value="' + esc(d.rate != null ? d.rate : '') + '" placeholder="เช่น 16"></label>' +
      '<label class="field"><span>ยอดที่จ่ายต่อเดือน (บาท)</span><input class="input num" id="dMin" type="number" inputmode="decimal" value="' + esc(d.minPay || '') + '"></label>' +
      '<div class="row" style="margin-top:12px">' + (isNew ? '' : '<button class="btn danger" id="dDel">ลบ</button>') + '<button class="btn line grow" id="dCancel">ยกเลิก</button><button class="btn grow" id="dSave">บันทึก</button></div>', () => {
      $('dCancel').onclick = closeSheet;
      if ($('dDel')) $('dDel').onclick = () => { S.debts = S.debts.filter(x => x.id !== d.id); save(); closeSheet(); renderAll(); };
      $('dSave').onclick = () => {
        const name = $('dName').value.trim().slice(0, 40), bal = parseFloat($('dBal').value), rate = parseFloat($('dRate').value) || 0, min = parseFloat($('dMin').value) || 0;
        if (!name || !(bal >= 0) || bal > MAX_AMT || rate < 0 || rate > 100 || min < 0 || min > MAX_AMT) { toast('ใส่ชื่อและยอดคงเหลือด้วยนะคะ'); return; }
        if (isNew) S.debts.push({ id: uid(), name, balance: bal, original: bal, rate, minPay: min, created: todayStr() });
        else Object.assign(S.debts.find(x => x.id === d.id), { name, balance: bal, original: Math.max(d.original || 0, bal), rate, minPay: min });
        save(); closeSheet(); renderAll(); checkBadges();
        if (isNew) toast('การเขียนหนี้ออกมาให้เห็นคือความกล้าค่ะ เริ่มแล้วนะ 💪');
      };
    });
  }
  function debtPay(id) {
    const d = S.debts.find(x => x.id === id);
    openSheet('<h2>จ่าย "' + esc(d.name) + '"</h2>' +
      '<label class="field"><span>จ่ายไป (บาท)</span><input class="input num" id="dpAmt" type="number" inputmode="decimal" value="' + esc(d.minPay || '') + '"></label>' +
      '<label class="field"><span>ยอดคงเหลือหลังจ่าย (ดูจากแอปเจ้าหนี้ ถ้ารู้)</span><input class="input num" id="dpBal" type="number" inputmode="decimal" placeholder="ไม่ใส่ = ลดตามยอดที่จ่าย"></label>' +
      '<label class="row small" style="gap:8px;margin:6px 0"><input type="checkbox" id="dpLog" checked> จดเป็นรายจ่าย "ผ่อน & จ่ายหนี้" ด้วย</label>' +
      '<div class="row" style="margin-top:12px"><button class="btn line grow" id="dpCancel">ยกเลิก</button><button class="btn grow" id="dpOk">บันทึก</button></div>', () => {
      $('dpCancel').onclick = closeSheet;
      $('dpOk').onclick = () => {
        const a = parseFloat($('dpAmt').value);
        if (!(a > 0) || a > MAX_AMT) { toast('ใส่ยอดที่จ่ายด้วยนะคะ'); return; }
        const nb = parseFloat($('dpBal').value);
        const before = d.balance;
        d.balance = Math.max(0, isFinite(nb) && nb >= 0 ? nb : d.balance - a);
        if ($('dpLog').checked) S.entries.push({ id: uid(), item: 'จ่ายหนี้: ' + d.name, amount: a, cat: 'debt', type: 'expense', date: todayStr(), ts: Date.now() });
        save(); closeSheet(); renderAll(); checkBadges();
        if (before > 0 && d.balance <= 0) celebrate('ปิดหนี้ "' + d.name + '" แล้ว!', (callName() ? callName() + ' ' : '') + 'หนี้ก้อนนี้หายไปจากชีวิตแล้วค่ะ เงินที่เคยผ่อนก้อนนี้ เอาไปโปะก้อนถัดไปได้เลย 🕊️');
        else {
          const half = d.original && before > d.original / 2 && d.balance <= d.original / 2;
          if (half) celebrate('จ่ายไปครึ่งทางแล้ว!', '"' + d.name + '" เหลืออีกครึ่งเดียว เก่งมากค่ะ ค่อยๆ ไปต่อนะ', 'half_' + d.id);
          else toast('บันทึกแล้ว เหลือ ' + fmt0(d.balance) + ' สู้ๆ ค่ะ');
        }
      };
    });
  }

  function renderBadges() {
    $('badgeGrid').innerHTML = BADGES.map(b => '<div class="badge ' + (S.badges[b.id] ? 'got' : '') + '" title="' + esc(b.name) + '"><span class="e">' + b.e + '</span>' + esc(b.name) + '</div>').join('');
  }

  // ---------------- settings ----------------
  function renderSettings() {
    const p = S.profile;
    $('profileText').innerHTML = (p.name ? '<b>' + esc(p.prefix + p.name) + '</b>' : 'ยังไม่ได้บอกชื่อ (พี่ฝนเรียกว่า "คุณ")') +
      ' · เงินเข้า: ' + esc(describePay()) + (p.focus ? ' · ' + FOCUS_TXT[p.focus] : '');
    $('budgetInput').value = S.budget || '';
    $('remTime').value = S.reminder.time;
    $('remNotify').checked = !!S.reminder.notify;
    $('lastBackupText').textContent = S.lastBackup ? 'สำรองล่าสุด: ' + dayLabel(S.lastBackup) : 'ยังไม่เคยสำรองข้อมูล';
    $('gcalBtn').href = gcalLink();
    const socHtml = C.socials.map(s => '<a class="soc" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer"><i style="background:' + s.color + '"></i>' + esc(s.name) + '</a>').join('');
    $('setSocials').innerHTML = socHtml;
    $('footSocials').innerHTML = socHtml;
    const vids = publishedVideos().slice().reverse();
    $('videoList').innerHTML = vids.map(v => '<a class="vid" href="' + esc(v.url) + '" target="_blank" rel="noopener noreferrer"><span class="play">▶</span><span class="small">' + esc(v.title) + '</span></a>').join('');
  }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function nextReminderStart() {
    const [h, m] = S.reminder.time.split(':').map(Number);
    const d = new Date(); d.setHours(h, m, 0, 0);
    if (d < new Date()) d.setDate(d.getDate() + 1);
    return d;
  }
  function icsDate(d) { return d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + pad2(d.getMinutes()) + '00'; }
  function makeICS() {
    const st = nextReminderStart(); const en = new Date(st.getTime() + 5 * 60000);
    const url = location.href.split('#')[0].split('?')[0];
    return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DoiMaiKlua//MoneyBook//TH', 'CALSCALE:GREGORIAN', 'BEGIN:VEVENT',
      'UID:' + uid() + '@doimaiklua', 'DTSTAMP:' + icsDate(new Date()), 'DTSTART;TZID=Asia/Bangkok:' + icsDate(st), 'DTEND;TZID=Asia/Bangkok:' + icsDate(en),
      'RRULE:FREQ=DAILY', 'SUMMARY:📝 จดรายจ่ายวันนี้กับพี่ฝน', 'DESCRIPTION:แตะไมค์แล้วพูดสั้นๆ 1 นาที ' + url, 'URL:' + url,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:จดรายจ่ายวันนี้กับพี่ฝน', 'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  }
  function gcalLink() {
    const st = nextReminderStart(); const en = new Date(st.getTime() + 5 * 60000);
    const url = location.href.split('#')[0].split('?')[0];
    return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent('📝 จดรายจ่ายวันนี้กับพี่ฝน') +
      '&dates=' + icsDate(st) + '/' + icsDate(en) + '&ctz=Asia/Bangkok&recur=' + encodeURIComponent('RRULE:FREQ=DAILY') +
      '&details=' + encodeURIComponent('แตะไมค์แล้วพูดสั้นๆ 1 นาที ' + url);
  }
  function download(name, text, type) {
    const blob = new Blob([text], { type });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function csv(list) {
    // กันสูตรอันตรายใน Excel (CSV injection): ข้อความที่ขึ้นต้นด้วย = + - @ ให้ใส่ ' นำหน้า
    const q = (s) => { let t = String(s); if (typeof s === 'string' && /^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
    const rows = [['วันที่', 'รายการ', 'หมวด', 'ประเภท', 'จำนวนเงิน']].concat(list.slice().sort((a, b) => a.date.localeCompare(b.date)).map(e =>
      [e.date, e.item, CAT[e.cat].name, e.type === 'income' ? 'รายรับ' : e.type === 'save' ? 'ออม/ลงทุน' : 'รายจ่าย', e.amount]));
    return '\uFEFF' + rows.map(r => r.map(q).join(',')).join('\r\n');
  }
  function maybeNotify() {
    const t = todayStr();
    const [h, m] = S.reminder.time.split(':').map(Number);
    const now = new Date(); const due = new Date(); due.setHours(h, m, 0, 0);
    const done = S.entries.some(e => e.date === t) || S.noSpend.includes(t);
    if (now >= due && !done) {
      $('reminderBanner').classList.remove('hidden');
      if (S.reminder.notify && S.reminder.lastShown !== t && 'Notification' in window && Notification.permission === 'granted') {
        S.reminder.lastShown = t; save();
        const opt = { body: 'วันนี้ยังไม่ได้จดเลยนะคะ แตะไมค์พูดสั้นๆ ได้เลย', icon: 'icons/icon-192.png', tag: 'dmk-daily' };
        if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r => r.showNotification('สมุดเงินพี่ฝน', opt)).catch(() => {});
        else try { new Notification('สมุดเงินพี่ฝน', opt); } catch (e) {}
      }
    } else $('reminderBanner').classList.add('hidden');
  }
  function maybeBackupNudge() {
    const n = S.entries.length;
    const last = S.lastBackup;
    const stale = !last || (parseD(todayStr()) - parseD(last)) / 864e5 > 30;
    const dismissed = S.celebrated['bkdismiss'] && (parseD(todayStr()) - parseD(S.celebrated['bkdismiss'])) / 864e5 < 14;
    $('backupBanner').classList.toggle('hidden', !(n >= 20 && stale && !dismissed));
  }
  function maybeFollowAsk() {
    const days = activeDays().size;
    const show = S.followAsk === 'pending' && days >= 3;
    $('followCard').classList.toggle('hidden', !show);
    if (show) $('followSocials').innerHTML = C.socials.slice(0, 2).map(s => '<a class="soc" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer" data-follow="1"><i style="background:' + s.color + '"></i>' + esc(s.name) + '</a>').join('');
    document.querySelectorAll('[data-follow]').forEach(a => a.addEventListener('click', () => { S.followAsk = 'clicked'; save(); setTimeout(() => $('followCard').classList.add('hidden'), 400); }));
  }

  // ---------------- speech ----------------
  let rec = null, listening = false, finalText = '';
  function initSpeech() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      $('micBtn').classList.add('hidden');
      $('liveText').textContent = 'เบราว์เซอร์นี้ยังใช้ไมค์ในแอปไม่ได้ค่ะ';
      $('micHint').innerHTML = 'พิมพ์ด้านล่างได้เลย หรือกดไมค์บน<b>คีย์บอร์ดมือถือ</b>แล้วพูดแทนการพิมพ์ก็ได้นะคะ (แนะนำ Chrome หรือ Safari)';
      return;
    }
    rec = new SR();
    rec.lang = 'th-TH'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onstart = () => { listening = true; finalText = ''; $('micBtn').classList.add('on'); $('liveText').textContent = 'กำลังฟังค่ะ... พูดได้เลย'; };
    rec.onresult = (ev) => {
      let interim = '', fin = '';
      for (let i = 0; i < ev.results.length; i++) { const r = ev.results[i]; if (r.isFinal) fin += r[0].transcript; else interim += r[0].transcript; }
      finalText = fin || interim;
      $('liveText').textContent = '"' + (fin || interim) + '"';
    };
    rec.onerror = (ev) => {
      const msg = ev.error === 'not-allowed' || ev.error === 'service-not-allowed' ? 'ยังไม่ได้อนุญาตไมค์ค่ะ กดรูปแม่กุญแจข้างแถบที่อยู่ แล้วอนุญาตไมโครโฟนนะคะ'
        : ev.error === 'no-speech' ? 'ไม่ได้ยินเสียงเลยค่ะ ลองใหม่อีกครั้งนะ'
          : ev.error === 'network' ? 'ต้องต่อเน็ตเพื่อแปลงเสียงค่ะ หรือพิมพ์แทนก็ได้นะ' : 'ไมค์มีปัญหานิดหน่อย ลองใหม่หรือพิมพ์แทนได้ค่ะ';
      $('liveText').textContent = msg;
    };
    rec.onend = () => {
      listening = false; $('micBtn').classList.remove('on');
      if (finalText.trim()) { const t = finalText.trim(); $('liveText').textContent = 'แตะไมค์ แล้วพูดได้เลยค่ะ'; handleText(t, t); }
      else if (/กำลังฟัง/.test($('liveText').textContent)) $('liveText').textContent = 'แตะไมค์ แล้วพูดได้เลยค่ะ';
    };
    $('micBtn').onclick = () => {
      if (listening) { rec.stop(); return; }
      try { rec.start(); } catch (e) { rec.stop(); }
    };
  }

  // ---------------- tabs & misc ----------------
  let curTab = 'log';
  function showTab(name) {
    curTab = name;
    ['log', 'sum', 'goal', 'set'].forEach(t => $('tab-' + t).classList.toggle('hidden', t !== name));
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === name));
    renderTab();
    scrollTo({ top: 0, behavior: 'smooth' });
  }
  function renderTab() {
    if (curTab === 'log') renderLog();
    if (curTab === 'sum') renderSummary();
    if (curTab === 'goal') { renderGoals(); renderDebts(); renderBadges(); }
    if (curTab === 'set') renderSettings();
  }
  function renderAll() { renderLog(); renderTab(); maybeNotify(); maybeBackupNudge(); maybeFollowAsk(); maybeInstallBanner(); }

  function detectInApp() {
    const ua = navigator.userAgent || '';
    if (/Line\//i.test(ua)) return 'LINE';
    if (/Instagram/i.test(ua)) return 'Instagram';
    if (/FBAN|FBAV|FB_IAB/i.test(ua)) return 'Facebook';
    if (/TikTok|musical_ly|BytedanceWebview|Bytedance/i.test(ua)) return 'TikTok';
    return '';
  }


  // ---------------- install guide ----------------
  const INSTALL_HIDE = 'dmk-install-later';
  let installEvt = null;
  function isStandalone() {
    return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  }
  function platformInfo() {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const android = /Android/i.test(ua);
    let browser = 'other';
    if (ios) browser = /CriOS/.test(ua) ? 'chrome' : /FxiOS|EdgiOS|OPiOS/.test(ua) ? 'other' : 'safari';
    else if (android) browser = /SamsungBrowser/.test(ua) ? 'samsung' : /Chrome\//.test(ua) && !/EdgA|OPR|Firefox/.test(ua) ? 'chrome' : 'other';
    const m = ua.match(/Version\/(\d+)/);
    return { os: ios ? 'ios' : android ? 'android' : 'desktop', browser, ver: m ? +m[1] : 0, inApp: detectInApp() };
  }
  // small line icons drawn like the buttons people will look for
  const ICO = {
    share: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="M7.5 7.5 12 3l4.5 4.5"/><path d="M6 11H5v10h14V11h-1"/></svg>',
    dots: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>',
    kebab: '<svg viewBox="0 0 24 24" width="26" height="26" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
    plus: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M12 8v8M8 12h8"/></svg>',
    burger: '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg>',
    home: '<img src="icons/icon-192.png" alt="" width="34" height="34" style="border-radius:9px">'
  };
  function installSteps(p) {
    // [icon, text] per step; text is our own fixed copy (no user data)
    if (p.inApp) {
      const line = p.inApp === 'LINE';
      return { title: 'ขั้นแรก: ออกไปเปิดใน Chrome หรือ Safari ก่อนนะคะ', note: 'ตอนนี้เปิดอยู่ใน ' + p.inApp + ' ซึ่งใส่ไว้หน้าจอไม่ได้ และถ้าจดในนี้ ข้อมูลจะไม่ตามไปอยู่ในแอปค่ะ', steps: [
        [line ? 'kebab' : 'dots', line ? 'กดปุ่ม <b>⋮</b> (จุดสามจุด) <b>มุมขวาล่าง</b>' : 'กดปุ่ม <b>⋯</b> หรือ <b>⋮</b> ที่มุมจอ (บางแอปอยู่มุมขวาบน บางแอปอยู่ล่าง)'],
        ['share', line ? 'เลือก <b>"เปิดด้วยเบราว์เซอร์เริ่มต้น"</b><br><span class="tiny muted">บางเครื่องเขียนว่า "เปิดใน Safari" หรือ "เปิดในเบราว์เซอร์อื่น"</span>' : 'เลือก <b>"เปิดในเบราว์เซอร์"</b> หรือ <b>"เปิดใน Safari / Chrome"</b>'],
        ['home', 'พอเปิดหน้าใหม่แล้ว กดปุ่ม <b>"วิธีใส่ไว้หน้าจอ"</b> อีกครั้งค่ะ']] };
    }
    if (p.os === 'ios' && p.browser === 'chrome') return { title: 'iPhone (Chrome) ทำ 3 ขั้นค่ะ', steps: [
      ['share', 'กดปุ่ม <b>แชร์</b> (สี่เหลี่ยมมีลูกศรชี้ขึ้น) ข้างช่องที่อยู่เว็บด้านบน'],
      ['plus', 'เลื่อนหา <b>"เพิ่มไปยังหน้าจอโฮม"</b> แล้วกด'],
      ['home', 'กด <b>"เพิ่ม"</b> มุมขวาบน จะได้ไอคอนพี่ฝนบนหน้าจอค่ะ']] };
    if (p.os === 'ios' && p.browser === 'safari' && p.ver >= 26) return { title: 'iPhone (Safari) ทำ 4 ขั้นค่ะ', steps: [
      ['dots', 'กดปุ่ม <b>⋯</b> (จุดสามจุด) ข้างช่องที่อยู่เว็บ ด้านล่างของจอ<br><span class="tiny muted">ถ้าเห็นปุ่มแชร์ (สี่เหลี่ยมมีลูกศรขึ้น) อยู่แล้ว กดปุ่มนั้นได้เลย</span>'],
      ['share', 'กด <b>"แชร์"</b>'],
      ['plus', 'เลื่อนลงหา <b>"เพิ่มไปยังหน้าจอโฮม"</b> แล้วกด<br><span class="tiny muted">ไม่เห็น? กด "ดูเพิ่มเติม" ก่อนค่ะ</span>'],
      ['home', 'ให้ <b>"เปิดเป็นแอปหน้าเว็บ"</b> เปิดไว้ (สีเขียว) แล้วกด <b>"เพิ่ม"</b> ค่ะ']] };
    if (p.os === 'ios' && p.browser === 'safari') return { title: 'iPhone (Safari) ทำ 3 ขั้นค่ะ', steps: [
      ['share', 'กดปุ่ม <b>แชร์</b> (สี่เหลี่ยมมีลูกศรชี้ขึ้น) ที่แถบล่างตรงกลาง'],
      ['plus', 'เลื่อนลงหา <b>"เพิ่มไปยังหน้าจอโฮม"</b> แล้วกด'],
      ['home', 'กด <b>"เพิ่ม"</b> มุมขวาบน จะได้ไอคอนพี่ฝนบนหน้าจอค่ะ']] };
    if (p.os === 'ios') return { title: 'iPhone: เปิดใน Safari ก่อนนะคะ', note: 'เบราว์เซอร์นี้อาจใส่ไว้หน้าจอไม่ได้', steps: [
      ['share', 'กดปุ่ม <b>คัดลอกลิงก์</b> ด้านล่าง แล้วไปวางในแอป <b>Safari</b>'],
      ['home', 'ใน Safari กด <b>"วิธีใส่ไว้หน้าจอ"</b> อีกครั้งค่ะ']] };
    if (p.os === 'android' && p.browser === 'samsung') return { title: 'Samsung Internet ทำ 3 ขั้นค่ะ', steps: [
      ['burger', 'กดปุ่ม <b>≡</b> (สามขีด) ที่แถบล่างขวา'],
      ['plus', 'กด <b>"เพิ่มหน้าเว็บไปที่"</b> แล้วเลือก <b>"หน้าจอหลัก"</b>'],
      ['home', 'กด <b>"เพิ่ม"</b> จะได้ไอคอนพี่ฝนบนหน้าจอค่ะ']] };
    if (p.os === 'android') return { title: 'Android (Chrome) ทำ 3 ขั้นค่ะ', steps: [
      ['kebab', 'กดปุ่ม <b>⋮</b> (จุดสามจุดแนวตั้ง) มุมขวาบน'],
      ['plus', 'เลื่อนเมนูลงไป กด <b>"ติดตั้งและสร้างทางลัด"</b><br><span class="tiny muted">บางเครื่องเขียนว่า "ติดตั้งแอป" หรือ "เพิ่มลงในหน้าจอหลัก"</span>'],
      ['home', 'ถ้ามีให้เลือก กด <b>"ติดตั้ง"</b> แล้วกด <b>"ติดตั้ง"</b> อีกครั้ง จะได้ไอคอนพี่ฝนบนหน้าจอค่ะ']] };
    return { title: 'บนคอมพิวเตอร์', note: 'ใช้บนมือถือจะสะดวกที่สุดค่ะ', steps: [
      ['plus', 'ใน Chrome / Edge กดไอคอน <b>ติดตั้ง</b> ท้ายช่องที่อยู่เว็บ หรือเมนู ⋮ → "ติดตั้ง"'],
      ['home', 'บนมือถือ เปิด <b>doimaiklua.github.io</b> แล้วกด "วิธีใส่ไว้หน้าจอ" ค่ะ']] };
  }
  function installSheet(opts) {
    const p = platformInfo();
    if (isStandalone()) { toast('เปิดจากไอคอนบนหน้าจออยู่แล้วค่ะ 🎉'); return; }
    const g = installSteps(p);
    const oneTap = installEvt && !p.inApp && p.os !== 'ios';
    const list = g.steps.map((st, i) => '<li class="istep"><span class="inum">' + (i + 1) + '</span><span class="iico">' + ICO[st[0]] + '</span><span class="itxt">' + st[1] + '</span></li>').join('');
    openSheet('<h3 style="margin:4px 0 6px">📲 ใส่พี่ฝนไว้บนหน้าจอ</h3>' +
      '<p class="small muted" style="margin:0 0 10px">ครั้งหน้ากดไอคอนเดียวก็เปิดได้ เหมือนแอปทั่วไป ไม่ต้องโหลดจาก Store ไม่ต้องสมัคร</p>' +
      (oneTap ? '<button class="btn gold" id="isOneTap" style="width:100%;font-size:1.1rem;padding:14px">👉 กดตรงนี้ ติดตั้งเลย</button><p class="tiny muted" style="margin:6px 0 12px;text-align:center">แล้วกด "ติดตั้ง" อีกครั้งในกล่องที่เด้งขึ้นมา</p><p class="small" style="margin:0 0 6px"><b>หรือทำเองตามนี้ก็ได้ค่ะ</b></p>' : '') +
      '<p style="margin:0 0 4px"><b>' + g.title + '</b></p>' + (g.note ? '<p class="small muted" style="margin:0 0 6px">' + g.note + '</p>' : '') +
      (p.inApp === 'LINE' ? '<a class="btn gold" id="isExt" style="display:block;text-align:center;text-decoration:none;margin:4px 0 8px;padding:12px" href="' + location.origin + location.pathname + '?openExternalBrowser=1" rel="noopener">👉 ลองกดตรงนี้ เปิดในเบราว์เซอร์ให้เลย</a>' : '') +
      '<ol class="isteps">' + list + '</ol>' +
      (C.howto ? '<a class="btn sm" style="display:block;text-align:center;text-decoration:none;margin:6px 0 8px" href="' + esc(p.os === 'ios' ? C.howto.iphone : C.howto.android) + '" target="_blank" rel="noopener noreferrer">▶ ดูคลิปสอนทำตามทีละขั้น</a>' : '') +
      ((p.inApp || (p.os === 'ios' && p.browser === 'other')) ? '<button class="btn sm gold" id="isCopy" style="margin-top:4px">คัดลอกลิงก์</button> ' : '') +
      '<button class="btn sm ghost" id="isClose" style="margin-top:4px">' + (opts && opts.thenOnboard ? 'ใช้ในนี้ไปก่อน' : 'ปิด') + '</button>', () => {
      $('isClose').onclick = () => { closeSheet(); if (opts && opts.thenOnboard) setTimeout(() => profileSheet(true), 250); };
      if ($('isCopy')) $('isCopy').onclick = () => $('copyLinkBtn').click();
      if ($('isOneTap')) $('isOneTap').onclick = async () => {
        const ev = installEvt; if (!ev) return;
        ev.prompt(); try { await ev.userChoice; } catch (e) {} installEvt = null; closeSheet();
      };
    });
  }
  function maybeInstallBanner() {
    let hide = '';
    try { hide = localStorage.getItem(INSTALL_HIDE) || ''; } catch (e) {}
    const recent = /^\d{4}-\d{2}-\d{2}$/.test(hide) && daysBetween(hide, todayStr()) < 3;
    $('installBanner').classList.toggle('hidden', isStandalone() || recent || !S.onboarded || detectInApp());
  }

  function bind() {
    document.querySelectorAll('.tab').forEach(b => b.onclick = () => showTab(b.dataset.tab));
    document.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]');
      if (go) { const g = go.dataset.go; showTab(g === 'backup' ? 'set' : g); if (g === 'backup') setTimeout(() => $('backupCard').scrollIntoView({ behavior: 'smooth' }), 200); }
      const cl = e.target.closest('[data-close]');
      if (cl) { $(cl.dataset.close).classList.add('hidden'); if (cl.dataset.close === 'backupBanner') { S.celebrated['bkdismiss'] = todayStr(); save(); } }
    });
    $('typeForm').onsubmit = (e) => { e.preventDefault(); const v = $('typeInput').value.trim(); if (!v) return; $('typeInput').value = ''; $('typeInput').blur(); handleText(v, ''); };
    const ex = ['กาแฟ 65', 'วันนี้ใช้ไปทั้งหมด 450', 'ข้าวมันไก่ 50 ชานม 45', 'เมื่อวาน ค่าน้ำมัน 500', 'ค่าเน็ต 599'];
    $('exampleChips').innerHTML = ex.map(x => '<button class="chip" data-ex="' + esc(x) + '">"' + esc(x) + '"</button>').join('');
    document.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => handleText(b.dataset.ex, ''));
    $('prevMonth').onclick = () => { showAllDays = false; viewM--; if (viewM < 0) { viewM = 11; viewY--; } renderSummary(); };
    $('nextMonth').onclick = () => { const n = new Date(); if (viewY === n.getFullYear() && viewM === n.getMonth()) return; viewM++; if (viewM > 11) { viewM = 0; viewY++; } renderSummary(); };
    $('searchInput').oninput = renderMonthList;
    $('csvBtn').onclick = () => { const ms = monthStats(viewY, viewM); download('สมุดเงิน_' + ms.key + '.csv', csv(ms.list), 'text/csv;charset=utf-8'); };
    $('csvAllBtn').onclick = () => download('สมุดเงิน_ทั้งหมด.csv', csv(S.entries), 'text/csv;charset=utf-8');
    $('addGoalBtn').onclick = () => goalForm(null);
    $('addDebtBtn').onclick = () => debtForm(null);
    $('saveBudget').onclick = () => { S.budget = Math.max(0, parseFloat($('budgetInput').value) || 0); save(); renderAll(); checkBadges(); toast(S.budget ? 'ตั้งงบเดือนละ ' + fmt0(S.budget) + ' แล้วค่ะ' : 'ปิดการตั้งงบแล้ว'); };
    $('remTime').onchange = () => { S.reminder.time = $('remTime').value || '20:00'; S.reminder.lastShown = ''; save(); renderSettings(); maybeNotify(); };
    $('remNotify').onchange = async () => {
      if ($('remNotify').checked) {
        if (!('Notification' in window)) { toast('เบราว์เซอร์นี้ไม่รองรับการแจ้งเตือน ใช้ปฏิทินแทนนะคะ'); $('remNotify').checked = false; return; }
        const p = await Notification.requestPermission();
        if (p !== 'granted') { toast('ยังไม่ได้อนุญาตการแจ้งเตือนค่ะ'); $('remNotify').checked = false; return; }
      }
      S.reminder.notify = $('remNotify').checked; save();
      toast(S.reminder.notify ? 'เปิดแล้ว (จะเด้งตอนเปิดแอป) แนะนำเพิ่มลงปฏิทินด้วยนะคะ' : 'ปิดแจ้งเตือนในแอปแล้ว');
    };
    $('icsBtn').onclick = () => { download('เตือนจดรายจ่าย.ics', makeICS(), 'text/calendar;charset=utf-8'); toast('เปิดไฟล์ที่ดาวน์โหลด แล้วกด "เพิ่มลงปฏิทิน" นะคะ'); };
    $('backupBtn').onclick = () => {
      S.lastBackup = todayStr(); save();
      download('สมุดเงินพี่ฝน_สำรอง_' + todayStr() + '.json', JSON.stringify(S), 'application/json');
      renderSettings(); maybeBackupNudge(); checkBadges(); toast('ดาวน์โหลดไฟล์สำรองแล้ว เก็บไว้ใน Google Drive / iCloud / LINE Keep ได้ค่ะ');
    };
    $('restoreInput').onchange = (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 20 * 1024 * 1024) { toast('ไฟล์ใหญ่เกินไป ไม่ใช่ไฟล์สำรองของแอปนี้ค่ะ'); e.target.value = ''; return; }
      const r = new FileReader();
      r.onload = () => {
        try {
          const data = JSON.parse(r.result);
          if (!isObj(data) || !Array.isArray(data.entries)) throw new Error('bad');
          const n = sanitize(data).entries.length;
          openSheet('<h2>นำเข้าข้อมูล?</h2><p>ไฟล์นี้มี ' + n + ' รายการ ข้อมูลในเครื่องตอนนี้ (' + S.entries.length + ' รายการ) จะถูกแทนที่ค่ะ</p><div class="row"><button class="btn line grow" id="rsNo">ยกเลิก</button><button class="btn grow" id="rsYes">นำเข้า</button></div>', () => {
            $('rsNo').onclick = closeSheet;
            $('rsYes').onclick = () => { S = sanitize(data); save(); closeSheet(); renderAll(); toast('นำเข้าข้อมูลเรียบร้อยค่ะ ' + S.entries.length + ' รายการ'); };
          });
        } catch (err) { toast('ไฟล์นี้ไม่ใช่ไฟล์สำรองของสมุดเงินพี่ฝนค่ะ'); }
      };
      r.readAsText(f); e.target.value = '';
    };
    $('profileBtn').onclick = () => profileSheet(false);
    $('wipeBtn').onclick = () => openSheet('<h2>ลบข้อมูลทั้งหมด?</h2><p>รายการ เป้าหมาย และหนี้ทั้งหมดในเครื่องนี้จะหายไป และกู้คืนไม่ได้ (ยกเว้นมีไฟล์สำรอง)</p><div class="row"><button class="btn line grow" id="wpNo">ไม่ลบ</button><button class="btn danger grow" id="wpYes">ลบทั้งหมด</button></div>', () => {
      $('wpNo').onclick = closeSheet;
      $('wpYes').onclick = () => { localStorage.removeItem(KEY); load(); save(); closeSheet(); renderAll(); toast('ลบข้อมูลแล้วค่ะ'); };
    });
    $('shareBtn').onclick = async () => {
      const url = location.href.split('#')[0].split('?')[0];
      const data = { title: 'สมุดเงินพี่ฝน', text: 'แอปจดรายจ่ายด้วยเสียง ฟรี ไม่ต้องสมัคร ข้อมูลอยู่ในเครื่องเรา ลองดูสิ', url };
      if (navigator.share) { try { await navigator.share(data); } catch (e) {} }
      else { try { await navigator.clipboard.writeText(data.text + ' ' + url); toast('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลยค่ะ'); } catch (e) { toast(url); } }
    };
    $('copyLinkBtn').onclick = async () => { try { await navigator.clipboard.writeText(location.href); toast('คัดลอกแล้ว ไปวางใน Chrome / Safari ได้เลยค่ะ'); } catch (e) { toast(location.href); } };
    $('followDismiss').onclick = () => { S.followAsk = 'later'; save(); $('followCard').classList.add('hidden'); };
    // install: one-tap prompt where the browser offers it, picture steps everywhere else
    window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
    window.addEventListener('appinstalled', () => { installEvt = null; $('installBanner').classList.add('hidden'); toast('ใส่ไว้หน้าจอแล้วค่ะ ครั้งหน้ากดไอคอนพี่ฝนได้เลย'); });
    $('installBtn').onclick = () => installSheet();
    $('installGo').onclick = () => installSheet();
    $('installLater').onclick = () => { try { localStorage.setItem(INSTALL_HIDE, todayStr()); } catch (e) {} $('installBanner').classList.add('hidden'); };
    document.addEventListener('visibilitychange', () => { if (!document.hidden) renderAll(); });
  }

  // ---------------- boot ----------------
  load(); save();
  bind();
  initSpeech();
  renderTip();
  if (detectInApp()) $('inappBanner').classList.remove('hidden');
  renderAll();
  checkBadges();
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  // เปิดจากลิงก์ที่มี ?tab=sum ได้
  const qp = new URLSearchParams(location.search).get('tab');
  if (qp && ['log', 'sum', 'goal', 'set'].includes(qp)) showTab(qp);
  // first visit: get to know each other (skippable). Existing users with data are not interrupted.
  if (!S.onboarded) { if (S.entries.length) { S.onboarded = true; save(); } else setTimeout(() => { if (!$('modalRoot').innerHTML) { if (detectInApp() && !isStandalone()) installSheet({ thenOnboard: true }); else profileSheet(true); } }, 600); }
  window.__dmk = { get state() { return S; }, simulate, monthStats, greeting };
})();
