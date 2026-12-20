/* ตัวแยกคำพูดภาษาไทย → รายการรายรับ/รายจ่าย
 * ใช้ได้ทั้งในเบราว์เซอร์ (window.DMKParser) และ Node (require) เพื่อทดสอบ
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DMKParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ---------- หมวดหมู่ ----------
  // type: expense | income | save (เงินที่ย้ายไปออม/ลงทุน ไม่นับเป็นการใช้จ่าย)
  const CATEGORIES = [
    { id: 'food', name: 'อาหาร', emoji: '🍚', color: '#E8A838', type: 'expense' },
    { id: 'drink', name: 'เครื่องดื่ม & ขนม', emoji: '☕', color: '#C8875A', type: 'expense' },
    { id: 'travel', name: 'เดินทาง', emoji: '🛵', color: '#307E82', type: 'expense' },
    { id: 'home', name: 'บ้าน & บิล', emoji: '🏠', color: '#6E8898', type: 'expense' },
    { id: 'sub', name: 'มือถือ เน็ต & สมาชิก', emoji: '📱', color: '#7C6FB0', type: 'expense' },
    { id: 'shop', name: 'ช้อปปิ้ง', emoji: '🛍️', color: '#D9776B', type: 'expense' },
    { id: 'health', name: 'สุขภาพ', emoji: '💊', color: '#4FA37A', type: 'expense' },
    { id: 'family', name: 'ครอบครัว & ให้คนอื่น', emoji: '👨‍👩‍👧', color: '#E59BB4', type: 'expense' },
    { id: 'fun', name: 'เที่ยว & บันเทิง', emoji: '🎬', color: '#F08A3C', type: 'expense' },
    { id: 'learn', name: 'การเรียน & พัฒนาตัวเอง', emoji: '📚', color: '#5B8DD6', type: 'expense' },
    { id: 'debt', name: 'ผ่อน & จ่ายหนี้', emoji: '💳', color: '#B5525C', type: 'expense' },
    { id: 'other', name: 'อื่นๆ', emoji: '📦', color: '#94A39B', type: 'expense' },
    { id: 'save', name: 'ออม & ลงทุน', emoji: '🌱', color: '#2E7D5B', type: 'save' },
    { id: 'income', name: 'รายรับ', emoji: '💰', color: '#C9962B', type: 'income' }
  ];
  const CAT_BY_ID = {};
  CATEGORIES.forEach(c => { CAT_BY_ID[c.id] = c; });

  // ใช้ "คำที่ยาวที่สุดที่ตรง" ชนะ เช่น "น้ำมัน" ชนะ "น้ำ", "ค่าน้ำ" ชนะ "น้ำ"
  const KEYWORDS = {
    food: ['ข้าว', 'กับข้าว', 'ก๋วยเตี๋ยว', 'ก๋วยจั๊บ', 'ผัดไทย', 'ส้มตำ', 'หมูกระทะ', 'ชาบู', 'สุกี้', 'บุฟเฟ่ต์', 'อาหาร', 'มื้อเช้า', 'มื้อเที่ยง', 'มื้อเย็น', 'ข้าวเช้า', 'ข้าวเที่ยง', 'ข้าวเย็น', 'ของกิน', 'กะเพรา', 'ข้าวมันไก่', 'ข้าวขาหมู', 'โจ๊ก', 'ไก่ทอด', 'พิซซ่า', 'เบอร์เกอร์', 'ซูชิ', 'ราเมง', 'ปิ้งย่าง', 'ตลาด', 'ผัก', 'ผลไม้', 'หมู', 'ไก่', 'ปลา', 'ไข่', 'แกง', 'ร้านอาหาร', 'grabfood', 'แกร็บฟู้ด', 'ไลน์แมน', 'lineman', 'foodpanda', 'ฟู้ดแพนด้า', 'shopeefood', 'มาม่า', 'บะหมี่', 'เกาเหลา', 'ลูกชิ้น', 'หมูปิ้ง', 'ข้าวเหนียว', 'ขนมจีน', 'เซเว่น', '7-11'],
    drink: ['กาแฟ', 'ลาเต้', 'อเมริกาโน่', 'เอสเพรสโซ่', 'คาปูชิโน่', 'มอคค่า', 'ชาไข่มุก', 'ชานม', 'ชาเย็น', 'ชาเขียว', 'ชา', 'น้ำ', 'น้ำเปล่า', 'น้ำอัดลม', 'โค้ก', 'เป๊ปซี่', 'นม', 'น้ำผลไม้', 'สมูทตี้', 'โกโก้', 'ขนม', 'ขนมหวาน', 'เค้ก', 'ไอติม', 'ไอศกรีม', 'เบเกอรี่', 'โดนัท', 'บิงซู', 'เบียร์', 'เหล้า', 'ไวน์', 'สตาร์บัคส์', 'คาเฟ่', 'ขนมขบเคี้ยว'],
    travel: ['น้ำมัน', 'เติมน้ำมัน', 'ค่าน้ำมัน', 'ค่ารถ', 'ค่าวิน', 'วินมอไซค์', 'มอไซค์รับจ้าง', 'แท็กซี่', 'แท๊กซี่', 'taxi', 'รถเมล์', 'รถตู้', 'รถทัวร์', 'รถไฟ', 'รถไฟฟ้า', 'บีทีเอส', 'bts', 'เอ็มอาร์ที', 'mrt', 'แอร์พอร์ตลิงก์', 'ทางด่วน', 'ค่าทางด่วน', 'ที่จอดรถ', 'ค่าจอดรถ', 'ตั๋วเครื่องบิน', 'เครื่องบิน', 'แกร็บ', 'grab', 'โบลท์', 'bolt', 'เรือ', 'ค่าเรือ', 'ล้างรถ', 'ซ่อมรถ', 'เปลี่ยนยาง', 'ชาร์จรถ', 'ค่าชาร์จ', 'อีวี', 'ev'],
    home: ['ค่าไฟ', 'ค่าน้ำ', 'ค่าน้ำประปา', 'ค่าบ้าน', 'ค่าเช่า', 'ค่าเช่าบ้าน', 'ค่าห้อง', 'ค่าหอ', 'ค่าคอนโด', 'ค่าส่วนกลาง', 'ค่าแก๊ส', 'แก๊ส', 'สบู่', 'ยาสีฟัน', 'แชมพู', 'ทิชชู่', 'ผงซักฟอก', 'น้ำยาล้างจาน', 'ของใช้', 'ของใช้ในบ้าน', 'ซักผ้า', 'ค่าซักผ้า', 'ค่าขยะ', 'ซ่อมบ้าน', 'ช่าง', 'ค่าช่าง', 'เฟอร์นิเจอร์', 'บิล'],
    sub: ['ค่าโทร', 'ais', 'เอไอเอส', 'true move', 'ทรูมูฟ', 'dtac', 'ดีแทค', 'ค่าโทรศัพท์', 'ค่ามือถือ', 'ค่าเน็ต', 'เน็ต', 'อินเทอร์เน็ต', 'อินเตอร์เน็ต', 'ไวไฟ', 'wifi', 'เติมเงินมือถือ', 'เติมเงินโทรศัพท์', 'แพ็กเกจ', 'แพ็คเกจ', 'netflix', 'เน็ตฟลิกซ์', 'spotify', 'สปอติฟาย', 'youtube premium', 'ยูทูบพรีเมียม', 'disney', 'ดิสนีย์', 'icloud', 'ไอคลาวด์', 'chatgpt', 'แชทจีพีที', 'สมาชิก', 'ค่าสมาชิก', 'แอป', 'ค่าแอป'],
    shop: ['เสื้อ', 'เสื้อผ้า', 'กางเกง', 'กระโปรง', 'รองเท้า', 'กระเป๋า', 'เครื่องสำอาง', 'สกินแคร์', 'ลิปสติก', 'ครีม', 'น้ำหอม', 'ช้อปปิ้ง', 'ช็อปปิ้ง', 'shopee', 'ช้อปปี้', 'lazada', 'ลาซาด้า', 'tiktok shop', 'ติ๊กต็อกช็อป', 'ซื้อของ', 'แกดเจ็ต', 'หูฟัง', 'มือถือใหม่', 'โทรศัพท์ใหม่', 'คอมพิวเตอร์', 'โน้ตบุ๊ก', 'ของเล่น', 'เครื่องประดับ', 'นาฬิกา', 'แว่น'],
    health: ['ยา', 'ค่ายา', 'หมอ', 'ค่าหมอ', 'คลินิก', 'โรงพยาบาล', 'ทำฟัน', 'หมอฟัน', 'วิตามิน', 'ฟิตเนส', 'ยิม', 'ค่ายิม', 'นวด', 'ตรวจสุขภาพ', 'ประกันสุขภาพ', 'ร้านยา'],
    family: ['ให้แม่', 'ให้พ่อ', 'ให้พ่อแม่', 'เงินให้แม่', 'เงินให้พ่อ', 'ค่าขนมลูก', 'ค่าเทอมลูก', 'ลูก', 'ของขวัญ', 'ทำบุญ', 'ใส่บาตร', 'บริจาค', 'ซองงานแต่ง', 'ซองงานบวช', 'ใส่ซอง', 'งานศพ', 'ค่าอาหารสัตว์', 'อาหารแมว', 'อาหารหมา', 'สัตว์เลี้ยง', 'แมว', 'หมา'],
    fun: ['หนัง', 'ดูหนัง', 'โรงหนัง', 'คอนเสิร์ต', 'เที่ยว', 'ท่องเที่ยว', 'โรงแรม', 'ที่พัก', 'เกม', 'เติมเกม', 'คาราโอเกะ', 'ปาร์ตี้', 'สังสรรค์', 'ทริป', 'สวนสนุก', 'ตั๋วหนัง'],
    learn: ['หนังสือ', 'คอร์ส', 'คอร์สเรียน', 'ค่าเรียน', 'ค่าเทอม', 'เรียนพิเศษ', 'ติว', 'สัมมนา', 'อุปกรณ์การเรียน', 'เครื่องเขียน'],
    debt: ['ผ่อน', 'ค่าผ่อน', 'ผ่อนรถ', 'ผ่อนบ้าน', 'ผ่อนมือถือ', 'ผ่อนบัตร', 'จ่ายบัตร', 'บัตรเครดิต', 'ค่างวด', 'งวดรถ', 'จ่ายหนี้', 'ใช้หนี้', 'คืนเงินเพื่อน', 'กยศ', 'สินเชื่อ', 'ดอกเบี้ย', 'paylater', 'เพย์เลเตอร์'],
    save: ['ออม', 'ออมเงิน', 'เก็บเงิน', 'หยอดกระปุก', 'ฝากเงิน', 'ฝากออม', 'เงินออม', 'ลงทุน', 'ซื้อหุ้น', 'หุ้น', 'กองทุน', 'ซื้อกองทุน', 'dca', 'ดีซีเอ', 'etf', 'อีทีเอฟ', 'ซื้อทอง', 'ออมทอง', 'ทองคำ', 'ทอง', 'สลากออมสิน', 'สลาก ธกส', 'พันธบัตร', 'ประกันชีวิต', 'ssf', 'rmf', 'thaiesg', 'คริปโต', 'บิตคอยน์'],
    income: ['เงินเดือน', 'รายรับ', 'รายได้', 'โบนัส', 'ได้เงิน', 'รับเงิน', 'ได้รับเงิน', 'เงินเข้า', 'ค่าจ้าง', 'ค่าแรง', 'ค่าคอม', 'คอมมิชชั่น', 'ขายของได้', 'ขายได้', 'กำไร', 'ปันผล', 'เงินปันผล', 'ดอกเบี้ยรับ', 'แม่ให้', 'พ่อให้', 'ได้ค่าขนม', 'ทิป', 'งานเสริม', 'ฟรีแลนซ์', 'ถูกหวย', 'ถูกลอตเตอรี่', 'เงินคืน', 'ได้เงินคืน', 'คืนภาษี', 'ภาษีคืน', 'เงินโอนเข้า', 'ขายหุ้นได้']
  };

  // ---------- ตัวเลขภาษาไทย ----------
  const THAI_DIGIT_CHARS = '๐๑๒๓๔๕๖๗๘๙';
  function normalizeDigits(s) {
    return s.replace(/[๐-๙]/g, ch => String(THAI_DIGIT_CHARS.indexOf(ch)));
  }

  const DIGIT_WORDS = { 'ศูนย์': 0, 'หนึ่ง': 1, 'เอ็ด': 1, 'สอง': 2, 'ยี่': 2, 'สาม': 3, 'สี่': 4, 'ห้า': 5, 'หก': 6, 'เจ็ด': 7, 'แปด': 8, 'เก้า': 9, 'นึง': 1 };
  const UNIT_WORDS = { 'สิบ': 10, 'ร้อย': 100, 'พัน': 1000, 'หมื่น': 10000, 'แสน': 100000, 'ล้าน': 1000000 };
  // ลำดับคำ: ยาวก่อน เพื่อไม่ให้ "หนึ่ง" ถูกอ่านเป็น "นึง"
  const NUM_TOKEN_RE = /(ศูนย์|หนึ่ง|เอ็ด|สอง|ยี่(?=สิบ)|สาม(?!ี)|สี่|ห้า(?!ง)|หก(?!ล้ม)|เจ็ด|แปด|เก้า(?!อี้)|นึง|สิบ|(?<!เรียบ)ร้อย|พัน(?!ธ)|หมื่น|แสน(?!ดี|สิริ)|ล้าน(?!นา)|ครึ่ง)/y;

  function wordsToNumber(tokens) {
    // tokens: array of words
    let total = 0, section = 0, pending = null, lastUnit = 0, sawUnit = false;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      if (t in DIGIT_WORDS) {
        if (pending !== null) { // ตัวเลขติดกัน เช่น "หนึ่ง สอง" ไม่ใช่รูปแบบปกติ → ตัดจบ
          return null;
        }
        pending = DIGIT_WORDS[t];
      } else if (t === 'ครึ่ง') {
        const u = lastUnit || 1;
        section += u / 2;
        pending = null;
      } else if (t in UNIT_WORDS) {
        const u = UNIT_WORDS[t];
        sawUnit = true;
        if (u === 1000000) {
          total = (total + section + (pending === null ? (section === 0 && total === 0 ? 1 : 0) : pending)) * 1000000;
          section = 0; pending = null; lastUnit = 1000000;
          continue;
        }
        section += (pending === null ? 1 : pending) * u;
        pending = null; lastUnit = u;
      }
    }
    if (pending !== null) {
      // ภาษาพูด: "พันห้า" = 1500, "สองร้อยห้า" = 250, "หมื่นสอง" = 12000
      const lastTok = tokens[tokens.length - 1];
      const prevTok = tokens[tokens.length - 2];
      if (lastTok === 'นึง' && prevTok in UNIT_WORDS) {
        // "ร้อยนึง" = 100, "พันนึง" = 1000
      } else if (sawUnit && lastUnit >= 100 && prevTok in UNIT_WORDS && lastTok in DIGIT_WORDS && lastTok !== 'เอ็ด' && lastTok !== 'นึง') {
        section += pending * (lastUnit / 10);
      } else {
        section += pending;
      }
    }
    const val = total + section;
    return val;
  }

  // แปลงลำดับคำตัวเลขไทยในข้อความให้เป็นตัวเลขอารบิก
  function convertThaiNumberWords(text) {
    let out = '';
    let i = 0;
    while (i < text.length) {
      NUM_TOKEN_RE.lastIndex = i;
      let m = NUM_TOKEN_RE.exec(text);
      if (!m) { out += text[i]; i++; continue; }
      const tokens = [];
      let j = i;
      while (true) {
        NUM_TOKEN_RE.lastIndex = j;
        const mm = NUM_TOKEN_RE.exec(text);
        if (!mm) break;
        tokens.push(mm[1]);
        j = NUM_TOKEN_RE.lastIndex;
      }
      const hasUnit = tokens.some(t => t in UNIT_WORDS);
      const okSingle = tokens.length === 1 && (tokens[0] in DIGIT_WORDS) && tokens[0] !== 'นึง' && tokens[0] !== 'เอ็ด';
      if ((hasUnit || okSingle) && !(tokens.length === 1 && tokens[0] === 'ครึ่ง')) {
        const v = wordsToNumber(tokens);
        if (v !== null && v > 0) {
          out += ' ' + v + ' ';
          i = j;
          continue;
        }
      }
      out += text.slice(i, j);
      i = j;
    }
    return out;
  }

  // "2 พัน", "1.5 หมื่น", "2พัน5", "3k", "5 ร้อย", "2 แสน", "พัน 2" (ไม่รองรับ)
  function expandMixedNumbers(text) {
    text = text.replace(/(\d+(?:\.\d+)?)\s*(ล้าน|แสน|หมื่น|พัน(?!ธ)|ร้อย)\s*(ครึ่ง|\d(?!\d))?/g, (all, n, unit, tail) => {
      const u = UNIT_WORDS[unit];
      let v = parseFloat(n) * u;
      if (tail === 'ครึ่ง') v += u / 2;
      else if (tail) v += parseInt(tail, 10) * (u / 10);
      return ' ' + Math.round(v * 100) / 100 + ' ';
    });
    text = text.replace(/(\d+(?:\.\d+)?)\s*[kK](?![a-zA-Z])/g, (a, n) => ' ' + Math.round(parseFloat(n) * 1000) + ' ');
    return text;
  }

  // ---------- วันที่ ----------
  const MONTHS = [
    ['มกราคม', 'มกรา', 'ม.ค.', 'มค'],
    ['กุมภาพันธ์', 'กุมภา', 'ก.พ.', 'กพ'],
    ['มีนาคม', 'มีนา', 'มี.ค.', 'มีค'],
    ['เมษายน', 'เมษา', 'เม.ย.', 'เมย'],
    ['พฤษภาคม', 'พฤษภา', 'พ.ค.', 'พค'],
    ['มิถุนายน', 'มิถุนา', 'มิ.ย.', 'มิย'],
    ['กรกฎาคม', 'กรกฎา', 'ก.ค.', 'กค'],
    ['สิงหาคม', 'สิงหา', 'ส.ค.', 'สค'],
    ['กันยายน', 'กันยา', 'ก.ย.', 'กย'],
    ['ตุลาคม', 'ตุลา', 'ต.ค.', 'ตค'],
    ['พฤศจิกายน', 'พฤศจิกา', 'พ.ย.', 'พย'],
    ['ธันวาคม', 'ธันวา', 'ธ.ค.', 'ธค']
  ];
  const MONTH_FULL = MONTHS.map(m => m[0]);
  const MONTH_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const MONTH_ALT = [];
  MONTHS.forEach((arr, idx) => arr.forEach(name => MONTH_ALT.push([name, idx])));
  MONTH_ALT.sort((a, b) => b[0].length - a[0].length);
  const MONTH_RE_SRC = MONTH_ALT.map(a => a[0].replace(/\./g, '\\.')).join('|');
  const MONTH_LOOKUP = {};
  MONTH_ALT.forEach(([n, i]) => { MONTH_LOOKUP[n] = i; });

  const WEEKDAYS = [['อาทิตย์'], ['จันทร์', 'จันท์'], ['อังคาร'], ['พุธ'], ['พฤหัสบดี', 'พฤหัส', 'พฤหัด'], ['ศุกร์', 'ศุก'], ['เสาร์']];
  const WEEKDAY_NAMES = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

  function pad(n) { return String(n).padStart(2, '0'); }
  function toDateStr(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function addDays(d, n) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; }
  function validDate(y, m, d) { const x = new Date(y, m, d); return x.getFullYear() === y && x.getMonth() === m && x.getDate() === d; }

  function normYear(y, now) {
    y = parseInt(y, 10);
    if (y < 100) { // 69 → 2569 (พ.ศ.) หรือ 26 → 2026
      const be2 = (now.getFullYear() + 543) % 100;
      if (Math.abs(y - be2) <= 2) return 2500 + y - 543;
      return 2000 + y;
    }
    if (y > 2400) return y - 543;
    return y;
  }

  // คืน { date: Date, label, text(ที่ตัดส่วนวันที่ออกแล้ว), future:boolean }
  function extractDate(text, now) {
    now = now || new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let t = text;
    const cut = (re) => { t = t.replace(re, ' '); };

    // 1) วัน/เดือน(/ปี) แบบตัวเลข เช่น 15/12, 15/12/2569
    let m = t.match(/(?:วันที่\s*)?(?<![\d.])(\d{1,2})\s*\/\s*(\d{1,2})(?:\s*\/\s*(\d{2,4}))?(?![\d.])/);
    if (m) {
      const d = +m[1], mo = +m[2] - 1;
      let y = m[3] ? normYear(m[3], now) : today.getFullYear();
      if (mo >= 0 && mo < 12 && validDate(y, mo, d)) {
        let date = new Date(y, mo, d);
        if (!m[3] && date > today) date = new Date(y - 1, mo, d);
        cut(m[0]);
        return { date, label: d + ' ' + MONTH_SHORT[date.getMonth()], text: t };
      }
    }

    // 2) "15 ธันวาคม (2569)" / "วันที่ 3 ธ.ค."
    const dmRe = new RegExp('(?:เมื่อ)?(?:วันที่\\s*)?(\\d{1,2})\\s*(?:เดือน\\s*)?(' + MONTH_RE_SRC + ')(?:\\s*(?:พ\\.ศ\\.|ปี)?\\s*(\\d{4}|\\d{2}(?!\\d)))?');
    m = t.match(dmRe);
    if (m) {
      const d = +m[1], mo = MONTH_LOOKUP[m[2]];
      let y = today.getFullYear();
      let explicitYear = false;
      if (m[3]) {
        const yy = normYear(m[3], now);
        // ปีต้องสมเหตุสมผล ไม่อย่างนั้นตัวเลขนั้นเป็นจำนวนเงิน
        if (yy >= today.getFullYear() - 5 && yy <= today.getFullYear() + 1) { y = yy; explicitYear = true; }
      }
      const dim = new Date(y, mo + 1, 0).getDate();
      if (d >= 1 && d <= 31) {
        let date = new Date(y, mo, Math.min(d, dim));
        if (!explicitYear && date > today) { const pd = new Date(y - 1, mo + 1, 0).getDate(); date = new Date(y - 1, mo, Math.min(d, pd)); }
        if (!explicitYear && date > today) date = new Date(y - 1, mo, d);
        let matched = m[0];
        if (m[3] && !explicitYear) matched = matched.slice(0, matched.lastIndexOf(m[3]));
        t = t.replace(matched, ' ');
        return { date, label: d + ' ' + MONTH_SHORT[date.getMonth()] + (date.getFullYear() !== today.getFullYear() ? ' ' + (date.getFullYear() + 543) : ''), text: t };
      }
    }

    // 3) คำสัมพัทธ์
    const rel = [
      [/เมื่อวานซืน|วานซืน/, -2, 'เมื่อวานซืน'],
      [/เมื่อวานนี้|เมื่อวาน|เมื่อคืนนี้|เมื่อคืน/, -1, 'เมื่อวาน'],
      [/มะรืนนี้|มะรืน/, 2, 'มะรืนนี้'],
      [/พรุ่งนี้/, 1, 'พรุ่งนี้'],
      [/วันนี้|เมื่อเช้านี้|เมื่อเช้า|เมื่อกี้นี้|เมื่อกี้|ตอนเช้า|ตอนเที่ยง|ตอนเย็น|เมื่อตอนเที่ยง/, 0, 'วันนี้']
    ];
    // "3 วันก่อน", "สองวันที่แล้ว" (ตัวเลขไทยถูกแปลงแล้ว)
    m = t.match(/(\d{1,3})\s*วัน(?:ก่อน|ที่แล้ว|ที่ผ่านมา)/);
    if (m) {
      const n = +m[1];
      cut(m[0]);
      return { date: addDays(today, -n), label: n + ' วันก่อน', text: t };
    }
    m = t.match(/(?:อาทิตย์|สัปดาห์)ที่แล้ว|(?:อาทิตย์|สัปดาห์)ก่อน/);
    const lastWeekHint = !!m;

    // 4) วันในสัปดาห์ "วันจันทร์", "วันศุกร์ที่แล้ว"
    for (let wd = 0; wd < 7; wd++) {
      for (const name of WEEKDAYS[wd]) {
        const re = new RegExp('(?:เมื่อ)?วัน' + name + '(?:ที่แล้ว|ก่อน|ที่ผ่านมา)?');
        const wm = t.match(re);
        if (wm) {
          const explicitPast = /ที่แล้ว|ก่อน|ที่ผ่านมา/.test(wm[0]) || lastWeekHint;
          let diff = (today.getDay() - wd + 7) % 7; // 0..6 วันที่ผ่านมา
          if (explicitPast && diff === 0) diff = 7;
          else if (lastWeekHint && diff < 7) diff += 7;
          cut(wm[0]);
          if (lastWeekHint) cut(/(?:อาทิตย์|สัปดาห์)ที่แล้ว|(?:อาทิตย์|สัปดาห์)ก่อน/);
          const date = addDays(today, -diff);
          return { date, label: 'วัน' + WEEKDAY_NAMES[wd] + ' ' + date.getDate() + ' ' + MONTH_SHORT[date.getMonth()], text: t };
        }
      }
    }

    for (const [re, off, label] of rel) {
      if (re.test(t)) {
        cut(new RegExp(re.source, 'g'));
        return { date: addDays(today, off), label, text: t, future: off > 0 };
      }
    }

    // 5) "วันที่ 15" → เดือนนี้ ถ้ายังไม่ถึงให้เป็นเดือนก่อน
    m = t.match(/(?:เมื่อ)?วันที่\s*(\d{1,2})(?!\d)/);
    if (m) {
      const d = +m[1];
      let y = today.getFullYear(), mo = today.getMonth();
      if (d > today.getDate()) { mo -= 1; if (mo < 0) { mo = 11; y -= 1; } }
      if (validDate(y, mo, d)) {
        cut(m[0]);
        const date = new Date(y, mo, d);
        return { date, label: d + ' ' + MONTH_SHORT[date.getMonth()], text: t };
      }
    }
    if (lastWeekHint) cut(/(?:อาทิตย์|สัปดาห์)ที่แล้ว|(?:อาทิตย์|สัปดาห์)ก่อน/);
    return { date: today, label: 'วันนี้', text: t, defaulted: true };
  }

  // ---------- หมวดหมู่ ----------
  function detectCategory(text, learned) {
    const lower = text.toLowerCase().replace(/\s+/g, '');
    if (learned) {
      let best = null;
      for (const k in learned) {
        if (k && lower.includes(k) && (!best || k.length > best.length)) best = k;
      }
      if (best && CAT_BY_ID[learned[best]]) return learned[best];
    }
    let bestCat = null, bestLen = 0;
    for (const cat in KEYWORDS) {
      for (const kw of KEYWORDS[cat]) {
        const k = kw.replace(/\s+/g, '');
        if (k.length > bestLen && lower.includes(k)) { bestCat = cat; bestLen = k.length; }
      }
    }
    // "จ่าย..." บังคับเป็นรายจ่ายเสมอ แม้มีคำว่า ค่าจ้าง/ดอกเบี้ย
    if (bestCat === 'income' && /จ่าย|ให้ช่าง|จ้างช่าง/.test(lower)) {
      bestCat = null; bestLen = 0;
      for (const cat in KEYWORDS) {
        if (cat === 'income') continue;
        for (const kw of KEYWORDS[cat]) {
          const k = kw.replace(/\s+/g, '');
          if (k.length > bestLen && lower.includes(k)) { bestCat = cat; bestLen = k.length; }
        }
      }
    }
    return bestCat || 'other';
  }

  // ---------- แยกหลายรายการ ----------
  const CLASSIFIERS = 'จาน|แก้ว|ชิ้น|อัน|ขวด|ห่อ|กล่อง|ถุง|ตัว|คู่|ลิตร|กิโลกรัม|กิโลเมตร|กิโล|โล|คน|ใบ|เล่ม|ชาม|ถ้วย|เม็ด|แพ็ค|แพ็ก|สลึง|ครั้ง|รอบ|เดือน|ปี|ชั่วโมง|ชม\\.|นาที|โมง|ทุ่ม|นาฬิกา|ลูก|หัว|ไม้|แท่ง|กระป๋อง|ซอง|แผ่น|ดวง|ตั๋ว|เครื่อง|ห้อง|ชุด|เส้น|พวง|มัด|กำ|ฟอง|โหล|สี|ไซส์|นิ้ว|ซม\\.|เมตร|%|เปอร์เซ็นต์|g|ml|gb|GB|ชั้น|แถว|ช่อง|ประตู|สาขา|ข้อ';
  const NUM_RE = /(\d+(?:\.\d{1,2})?)(?!\d)\s*(บาท|บ\.|฿|\.-)?/g;
  const CLASSIFIER_AFTER_RE = new RegExp('^\\s*(?:' + CLASSIFIERS + ')(?!นี้|ที่แล้ว|หน้า|ก่อน|ละ)');

  const FILLER_RE = /(?:^|\s)(?:จ่ายค่า|จ่าย|ซื้อ|เสีย|ไป|หมดไป|หมด|ใช้ไป|ใช้|โอน|เติม(?!น้ำมัน|เงินมือถือ|เงินโทรศัพท์|เกม)|ค่า(?=\s|$)|ราคา|ประมาณ|ราวๆ|ราว|เกือบ|นะ|ครับ|ค่ะ|คะ|จ้า|จ้ะ|น่ะ|อะ|ละ|แล้ว|แล้วก็|และ|กับ|ด้วย|ต่อด้วย|อีก|บันทึก|จด|รายจ่าย|รายรับ|รายการ|อันนี้|นี้|เดือนนี้|ของเดือนนี้|เรียบร้อย|โอเค)(?=\s|$)/g;

  const LUMP_NAME = 'ใช้จ่ายรวม';
  function cleanItemName(s) {
    let x = ' ' + s + ' ';
    x = x.replace(/บาท|บ\.|฿|\.-/g, ' ');
    for (let k = 0; k < 3; k++) x = x.replace(FILLER_RE, ' ');
    x = x.replace(/[,:;!?"'()\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    x = x.replace(/^จ่าย(?=ค่า)/, '').replace(/^(ซื้อ|กิน|สั่ง)(?!ของ)(?=[ก-๙a-zA-Z]{2,})/, '');
    x = x.replace(/^(และ|กับ|แล้วก็|แล้ว|ต่อด้วย)\s*/, '').replace(/\s*(และ|กับ|แล้วก็|แล้ว)$/, '').trim();
    // lump sums with no item ("ทั้งวันใช้ไป 600", "จ่ายไป 1200") are kept as one daily total
    if (/^(ทั้งวัน|วันนี้|รวม|ทั้งหมด)?\s*(ใช้|จ่าย|หมด)(เงิน)?\s*(ไป)?\s*(ทั้งหมด|รวม|ทั้งวัน)?$/.test(x)) x = '';
    return x;
  }

  function prepare(text) {
    let t = ' ' + String(text || '') + ' ';
    t = normalizeDigits(t);
    t = t.replace(/(\d),(\d{3})/g, '$1$2').replace(/(\d),(\d{3})/g, '$1$2');
    t = expandMixedNumbers(t);
    t = convertThaiNumberWords(t);
    t = expandMixedNumbers(t);
    t = t.replace(/\s+/g, ' ');
    return t;
  }

  /**
   * parse(text, {now, learned}) → { items:[{item, amount, cat, type, date, dateLabel}], dateLabel, future, error }
   */
  function parse(text, opts) {
    opts = opts || {};
    const now = opts.now || new Date();
    const raw = String(text || '').trim().slice(0, 300);
    if (!raw) return { items: [], error: 'ยังไม่ได้ยินอะไรเลยค่ะ ลองพูดอีกครั้งนะคะ' };

    let t = prepare(raw);
    const dateInfo = extractDate(t, now);
    t = dateInfo.text;

    // หาจำนวนเงินทั้งหมด
    const nums = [];
    NUM_RE.lastIndex = 0;
    let m;
    while ((m = NUM_RE.exec(t)) !== null) {
      const v = parseFloat(m[1]);
      const end = m.index + m[0].length;
      let isCls = !m[2] && CLASSIFIER_AFTER_RE.test(t.slice(end));
      // "ทอง 1 บาท 45000" → "1 บาท" คือน้ำหนักทอง ไม่ใช่ราคา
      if (m[2] === 'บาท' && /ทอง(?:คำ)?\s*$/.test(t.slice(0, m.index)) && /^\s*\d/.test(t.slice(end))) isCls = true;
      // "7-11" / "7-Eleven" ไม่ใช่จำนวนเงิน
      if (/^-?11|^\s*-\s*(?:11|eleven)/i.test(t.slice(m.index + m[1].length)) && m[1] === '7') isCls = true;
      if (/^7-$/.test(t.slice(Math.max(0, m.index - 2), m.index)) && m[1] === '11') isCls = true;
      if (v > 0 && v < 100000000) nums.push({ v, start: m.index, end, baht: !!m[2], cls: isCls });
    }
    let amounts = nums.filter(n => !n.cls);
    if (!amounts.length && nums.length) amounts = [nums[nums.length - 1]];
    if (!amounts.length) {
      return { items: [], error: 'ไม่เจอจำนวนเงินค่ะ ลองพูดแบบ "กาแฟ 65 บาท" หรือ "ค่าข้าว สองร้อย" นะคะ', dateLabel: dateInfo.label };
    }

    // ตัดเป็นช่วง: [ข้อความก่อนจำนวน] + จำนวน
    let segments = [];
    let cursor = 0;
    amounts.forEach((a, i) => {
      segments.push({ text: t.slice(cursor, a.start), amount: a.v });
      cursor = a.end;
    });
    const trailing = t.slice(cursor);
    // รูปแบบ "65 บาท ค่ากาแฟ" (จำนวนมาก่อน)
    const firstName = cleanItemName(segments[0].text);
    const trailName = cleanItemName(trailing);
    if (!firstName && trailName) {
      // เลื่อนชื่อไปข้างหลังทีละช่อง
      const names = segments.slice(1).map(s => s.text).concat([trailing]);
      segments = segments.map((s, i) => ({ text: names[i], amount: s.amount }));
    } else if (trailName && segments.length) {
      // คำต่อท้าย เช่น "ข้าว 50 ร้านป้า" → เติมให้รายการสุดท้าย
      const last = segments[segments.length - 1];
      last.text = last.text + ' ' + trailing;
    }

    const items = segments.map(s => {
      const name = cleanItemName(s.text);
      const context = name || raw;
      // an unnamed amount among several items is a total, not one of the named things
      const cat = (!name && segments.length > 1) ? 'other' : detectCategory((s.text && name) ? s.text : raw, opts.learned);
      const type = CAT_BY_ID[cat].type;
      return {
        _lump: !name && /ใช้|จ่าย|หมด|รวม/.test(s.text || ''),
        item: name || (type === 'income' ? 'รายรับ' : type === 'save' ? 'เงินออม' : LUMP_NAME),
        amount: Math.round(s.amount * 100) / 100,
        cat, type,
        date: toDateStr(dateInfo.date),
        dateLabel: dateInfo.label
      };
    });
    // "วันนี้ใช้ไป 450 ค่าข้าว 200": 450 is the day's total, so keep 200 for food and 250 as the rest
    const lumps = items.filter(i => i._lump && i.type === 'expense');
    if (lumps.length === 1 && items.length > 1) {
      const rest = items.filter(i => i !== lumps[0] && i.type === 'expense').reduce((a, i) => a + i.amount, 0);
      if (rest > 0 && rest <= lumps[0].amount) {
        lumps[0].amount = Math.round((lumps[0].amount - rest) * 100) / 100;
        lumps[0].item = 'ใช้จ่ายอื่นๆ (จากยอดรวม)';
        if (lumps[0].amount === 0) items.splice(items.indexOf(lumps[0]), 1);
      }
    }
    items.forEach(i => delete i._lump);
    // ถ้าหลายรายการแต่บางรายการไม่มีชื่อ แปลว่าน่าจะแยกผิด → รวมเป็นรายการเดียวไม่ได้ ปล่อยให้ผู้ใช้แก้ในหน้าตรวจ
    return { items, dateLabel: dateInfo.label, future: !!dateInfo.future, date: toDateStr(dateInfo.date) };
  }

  return {
    CATEGORIES, CAT_BY_ID, KEYWORDS, MONTH_FULL, MONTH_SHORT, WEEKDAY_NAMES,
    parse, prepare, extractDate, detectCategory, convertThaiNumberWords, cleanItemName, toDateStr
  };
});
