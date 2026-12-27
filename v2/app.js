'use strict';

/* ================= 基本 ================= */
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const pad2 = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
const fmtDate = (s) => (s ? s.replace(/-/g, '/') : '');
const fmtPct = (v) => (v == null ? '—' : Math.round(v) + '%');
function ageAt(birth, date) {
  if (!birth) return null;
  const [by, bm, bd] = birth.split('-').map(Number);
  const [y, m, d] = (date || today()).split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/* ================= 歯の定義 ================= */
// 画面の左→右（患者の右→左）
const UPPER = [18, 17, 16, 15, 14, 13, 12, 11, 21, 22, 23, 24, 25, 26, 27, 28];
const LOWER = [48, 47, 46, 45, 44, 43, 42, 41, 31, 32, 33, 34, 35, 36, 37, 38];
const ALL = [...UPPER, ...LOWER];
const SITES = ['bd', 'bc', 'bm', 'ld', 'lc', 'lm'];
const PL = ['m', 'd', 'b', 'l'];
const quad = (t) => Math.floor(t / 10);
const isUpper = (t) => quad(t) <= 2;
const isPtRight = (t) => quad(t) === 1 || quad(t) === 4;
const isMid = (t) => t === 21 || t === 31;
const isMolar = (t) => t % 10 >= 6;
const QNAME = { 1: '右上', 2: '左上', 3: '左下', 4: '右下' };
const toothName = (t) => ({ 1: '右上', 2: '左上', 3: '左下', 4: '右下' })[quad(t)] + (t % 10);
const sideName = (t, side) => (side === 'b' ? '頬側' : isUpper(t) ? '口蓋側' : '舌側');
const POS = { d: '遠心', c: '中央', m: '近心' };
const siteName = (t, k) => (k === 'x' ? `${toothName(t)}　いちばん深い所` : `${toothName(t)}　${sideName(t, k[0])} ${POS[k[1]]}`);
// 画面の左→右の順に並べた部位キー
const screenKeys = (t, side) => (isPtRight(t) ? [side + 'd', side + 'c', side + 'm'] : [side + 'm', side + 'c', side + 'd']);

// 根分岐部：上顎大臼歯＝頬側・近心口蓋・遠心口蓋、下顎大臼歯＝頬側・舌側
const FURC_NAME = { b: '頬側', mp: '近心口蓋', dp: '遠心口蓋', l: '舌側' };
const ROMAN = { 1: 'Ⅰ', 2: 'Ⅱ', 3: 'Ⅲ' };
const furcKeys = (t) => (isUpper(t) ? ['b', 'mp', 'dp'] : ['b', 'l']);
function furcAt(t, side, pos) {
  if (!isMolar(t)) return null;
  if (side === 'b') return pos === 'c' ? 'b' : null;
  if (isUpper(t)) return pos === 'm' ? 'mp' : pos === 'd' ? 'dp' : null;
  return pos === 'c' ? 'l' : null;
}

/* ================= 測定順 ================= */
// 順番は「区間」の並び。区間＝ブロック（q：1右上 2左上 3左下 4右下）× 側（b 頬側／l 口蓋・舌側／bl・lb 1歯ずつ）× 向き（in 8→1／out 1→8）。
// 1歯の中は進む向きに沿って（8→1なら遠心→近心）。1歯ずつは、先の側を進む向きに、あとの側を折り返して測る。flip で1歯の中を逆に
const ORDER_PRESETS = {
  z: { label: '列ごと', desc: '上の頬側 → 上の口蓋側 → 下の頬側 → 下の舌側',
    blocks: [[1, 'b', 'in'], [2, 'b', 'out'], [2, 'l', 'in'], [1, 'l', 'out'], [3, 'b', 'in'], [4, 'b', 'out'], [4, 'l', 'in'], [3, 'l', 'out']] },
  loop: { label: '一筆書き', desc: '頬側を一周 → 舌側（口蓋側）を一周',
    blocks: [[1, 'b', 'in'], [2, 'b', 'out'], [3, 'b', 'in'], [4, 'b', 'out'], [4, 'l', 'in'], [3, 'l', 'out'], [2, 'l', 'in'], [1, 'l', 'out']] },
  tooth: { label: '1歯ずつ', desc: '1本ごとに頬側と舌側（口蓋側）を測ってから次の歯へ',
    blocks: [[1, 'bl', 'in'], [2, 'bl', 'out'], [3, 'bl', 'in'], [4, 'bl', 'out']] },
};
const MIRROR_Q = { 1: 2, 2: 1, 3: 4, 4: 3 };
const SIDE_LABEL = { b: '頬側', l: '口蓋・舌側', bl: '1歯ずつ 頬→舌', lb: '1歯ずつ 舌→頬' };
const blockSideName = (q, side) => (side === 'b' ? '頬側' : side === 'l' ? (q <= 2 ? '口蓋側' : '舌側') : '');
const blockLabel = (bl) => `${QNAME[bl.q]}${blockSideName(bl.q, bl.side)}`;
// 順番の決め方 → 区間の並び。spec＝{ preset: 'z'|'loop'|'tooth', first: 'b'|'l', start: 'R'|'L' } または { preset: 'custom', blocks: [...] }
function orderBlocks(spec) {
  if (typeof spec === 'string') spec = { preset: spec };
  spec = spec || { preset: 'z' };
  if (spec.preset === 'custom') return (spec.blocks || []).map((b) => ({ q: b.q, side: b.side, dir: b.dir, flip: !!b.flip }));
  const pr = ORDER_PRESETS[spec.preset] || ORDER_PRESETS.z;
  return pr.blocks.map(([q, side, dir]) => ({
    q: spec.start === 'L' ? MIRROR_Q[q] : q,
    side: spec.preset === 'tooth' && spec.first === 'l' ? 'lb' : side, dir, flip: false,
  }));
}
const quadTeeth = (q, dir) => { const a = [8, 7, 6, 5, 4, 3, 2, 1].map((n) => q * 10 + n); return dir === 'out' ? a.reverse() : a; };
const sweep = (dir, flip) => ((dir === 'in') !== !!flip ? ['d', 'c', 'm'] : ['m', 'c', 'd']);
// 部位の並び。各部位に区間の番号 a と読み上げの名前 al（「右上頬側」）を付ける。音声の区切り・案内は区間で判断する
function seqFromBlocks(blocks) {
  const seq = [];
  blocks.forEach((bl, a) => {
    const al = blockLabel(bl), pos = sweep(bl.dir, bl.flip);
    for (const t of quadTeeth(bl.q, bl.dir)) {
      if (bl.side === 'b' || bl.side === 'l') { for (const p of pos) seq.push({ t, k: bl.side + p, a, al }); continue; }
      const [s1, s2] = bl.side === 'bl' ? ['b', 'l'] : ['l', 'b'];
      for (const p of pos) seq.push({ t, k: s1 + p, a, al });
      for (const p of [...pos].reverse()) seq.push({ t, k: s2 + p, a, al });
    }
  });
  return seq;
}
const buildSeq = (spec) => seqFromBlocks(orderBlocks(spec));
// 区間の並びで、抜けている所・重なっている所（自分で作るときの確認）
function orderProblems(blocks) {
  const n = {};
  for (const s of seqFromBlocks(blocks)) n[`${s.t}${s.k}`] = (n[`${s.t}${s.k}`] || 0) + 1;
  const miss = [], dup = [];
  for (const q of [1, 2, 3, 4]) for (const side of ['b', 'l']) {
    const keys = quadTeeth(q, 'in').flatMap((t) => ['d', 'c', 'm'].map((p) => `${t}${side}${p}`));
    const name = `${QNAME[q]}${blockSideName(q, side)}`;
    if (keys.some((k) => !n[k])) miss.push(name);
    if (keys.some((k) => n[k] > 1)) dup.push(name);
  }
  return { miss, dup };
}
// 基本検査（1歯1点）の歯の並び。'same'＝精密検査の順番で、歯が初めて出てくる順。区間はブロック（右上・左上…）ごと
function basicSeqFrom(basicSpec, preciseSpec) {
  let teeth;
  if (basicSpec && basicSpec.preset === 'custom') teeth = (basicSpec.blocks || []).flatMap((b) => quadTeeth(b.q, b.dir));
  else teeth = buildSeq(preciseSpec).map((s) => s.t);
  const seen = new Set(), seq = [];
  let a = -1, lastQ = 0;
  for (const t of teeth) {
    if (seen.has(t)) continue;
    seen.add(t);
    if (quad(t) !== lastQ) { a++; lastQ = quad(t); }
    seq.push({ t, k: 'x', a, al: QNAME[quad(t)] });
  }
  return seq;
}
// 順番の説明（設定画面・新しい検査の画面）
function orderSummary(spec) {
  if (!spec) return 'いつもの順番';
  if (spec.preset === 'custom') return `自分で作った順番（${(spec.blocks || []).length}区間）`;
  const pr = ORDER_PRESETS[spec.preset] || ORDER_PRESETS.z;
  return `${pr.label}${spec.preset === 'tooth' ? `（${spec.first === 'l' ? '舌側' : '頬側'}から）` : ''}・${spec.start === 'L' ? '左上8' : '右上8'}から`;
}
function basicSummary(spec) {
  if (!spec || spec.preset !== 'custom') return '精密検査と同じ流れ';
  return `自分で作った順番（${spec.blocks.map((b) => `${QNAME[b.q]}${b.dir === 'in' ? '8→1' : '1→8'}`).join('・')}）`;
}
const MOB_SEQ = [...UPPER, ...[...LOWER].reverse()];
const FURC_SEQ = MOB_SEQ.filter(isMolar).flatMap((t) => furcKeys(t).map((f) => ({ t, f })));
// 基本検査：ポケットは1歯1点（いちばん深い所。部位キー 'x'）＋動揺度＋出血。精密検査は6点（kind なし）
const isBasic = (ex) => !!ex && ex.kind === 'basic';
// 検査者（設定で登録した人）ごとの順番。登録していない人・「いつもの順番」の人は settings.orderSpec / basicOrder
const examinerOf = (name) => (settings.examiners || []).find((e) => e.name && e.name === String(name || '').trim()) || null;
const defaultSpec = () => settings.orderSpec || { preset: settings.order || 'z', start: 'R', first: 'b' };
const preciseSpecFor = (name) => { const e = examinerOf(name); return (e && e.order) || defaultSpec(); };
const basicSpecFor = (name) => { const e = examinerOf(name); return e ? (e.order ? e.basicOrder || null : e.basicOrder || settings.basicOrder || null) : settings.basicOrder || null; };
// 4点法（精密検査で ex.pts === 4）：頬側・舌側の近心と遠心だけを測る。中央（bc・lc）は順番では飛ばし（seq の opt）、押せば入れられる。
// 集計・前回比は4点だけで数える。今までの精密検査（pts なし）は6点法
const is4 = (ex) => !!ex && !isBasic(ex) && ex.pts === 4;
const SITES4 = ['bd', 'bm', 'ld', 'lm'];
const isCenter = (k) => k === 'bc' || k === 'lc';
const seqForExam = (ex) => (isBasic(ex) ? basicSeqFrom(basicSpecFor(ex.examiner), preciseSpecFor(ex.examiner))
  : is4(ex) ? buildSeq(preciseSpecFor(ex.examiner)).map((s) => (isCenter(s.k) ? { ...s, opt: true } : s)) : buildSeq(preciseSpecFor(ex.examiner)));
const examSites = (ex) => (isBasic(ex) ? ['x'] : is4(ex) ? SITES4 : SITES); // 数える部位
const storedSites = (ex) => (isBasic(ex) ? ['x'] : SITES); // 値を持てる部位（4点法でも中央は入れられる）
// 集計で数える部位（歯ごと）。4点法は近心・遠心＋数字か出血を入れた中央（2026-12-12 利用者の指定）
const countSites = (ex, th) => (is4(ex) ? [...SITES4, ...['bc', 'lc'].filter((k) => th.ppd[k] != null || th.bop[k])] : examSites(ex));
const kindName = (ex) => (isBasic(ex) ? '基本検査' : is4(ex) ? '精密検査（4点法）' : '精密検査');


/* ================= データベース（IndexedDB） ================= */
const DB = {
  db: null,
  open() {
    return new Promise((res, rej) => {
      const r = indexedDB.open('perio-chart-v2', 1);
      r.onupgradeneeded = () => {
        const d = r.result;
        d.createObjectStore('patients', { keyPath: 'id' });
        d.createObjectStore('exams', { keyPath: 'id' }).createIndex('patientId', 'patientId');
        d.createObjectStore('settings', { keyPath: 'key' });
      };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  store(name, mode = 'readonly') { return this.db.transaction(name, mode).objectStore(name); },
  req(r) { return new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  all(name) { return this.req(this.store(name).getAll()); },
  get(name, key) { return this.req(this.store(name).get(key)); },
  put(name, val) { return this.req(this.store(name, 'readwrite').put(val)); },
  byPatient(pid) { return this.req(this.store('exams').index('patientId').getAll(pid)); },
};

// 音声の案内の初期設定（設定画面で項目ごとにオン・オフ）
const GUIDE_DEFAULTS = {
  enabled: true, fail: true, area: true, start: true, // 全体／聞き取れなかったとき／エリアが変わったとき／始めたとき
  boundary: true, tooth: true, missing: true, done: true, // ポケットの道案内：区切り／歯の番号／欠損歯／全部位の完了
  echo: false, okBeep: false, // 確認：復唱／正しく入ったときの小さな音
  where: true, modeVoice: true, foot: false, // 操作：「今どこ？」／声でモード切り替え／フットスイッチ
  rate: 'mid', // 声の速さ
};
let settings = { key: 'settings', clinicName: '', order: 'z', orderSpec: null, basicOrder: null, examiners: [], lastBackupAt: null, lastExaminer: '', guide: { ...GUIDE_DEFAULTS } };
async function loadSettings() {
  const s = await DB.get('settings', 'settings');
  if (s) settings = { ...settings, ...s };
  settings.guide = { ...GUIDE_DEFAULTS, ...((s && s.guide) || {}) };
  if ((settings.guideVer || 1) < 2) { settings.guide.echo = false; settings.guideVer = 2; if (s) await saveSettings(); } // 2026-10-12 復唱は初期オフに（利用者の判断）
}
const saveSettings = () => DB.put('settings', settings);

/* ================= 検査データ ================= */
const blankTooth = () => ({ missing: false, mob: null, ppd: {}, bop: {}, pus: {}, pl: {}, fur: {} });
function newExam(patientId, date, examiner, prev, carryOver = false, kind = 'precise', pts = 6) {
  const four = kind !== 'basic' && pts === 4;
  const teeth = {};
  if (prev && isBasic(prev) !== (kind === 'basic')) carryOver = false; // 種類が違う検査からは値を写さない（欠損歯だけ）
  const carry = { ppd: {}, bop: {}, pus: {}, mob: {}, fur: {}, pl: {} };
  for (const t of ALL) {
    teeth[t] = blankTooth();
    const pt = prev && prev.teeth[t];
    if (!pt) continue;
    if (pt.missing) { teeth[t].missing = true; continue; }
    if (!carryOver) continue;
    // 前回の値を写し、「引き継ぎ（未確定）」の印を付ける
    const th = teeth[t];
    for (const k of storedSites(prev)) {
      if (four && !is4(prev) && isCenter(k)) continue; // 6点法から4点法へは、中央を写さない
      if (pt.ppd[k] != null) { th.ppd[k] = pt.ppd[k]; carry.ppd[ck(t, k)] = true; }
      if (pt.bop[k]) { th.bop[k] = true; carry.bop[ck(t, k)] = true; }
      if (pt.pus[k]) { th.pus[k] = true; carry.pus[ck(t, k)] = true; }
    }
    if (pt.mob != null) { th.mob = pt.mob; carry.mob[ck(t)] = true; }
    for (const [f, v] of Object.entries(pt.fur || {})) if (v != null) { th.fur[f] = v; carry.fur[ck(t, f)] = true; }
    for (const f of PL) if (pt.pl[f]) { th.pl[f] = true; carry.pl[ck(t, f)] = true; }
  }
  return {
    id: uid(), patientId, date, examiner, note: '', teeth, ...(kind === 'basic' ? { kind: 'basic' } : {}), ...(four ? { pts: 4 } : {}), pcrNone: false, carry, carriedFrom: carryOver && prev ? prev.date : null,
    createdAt: Date.now(), updatedAt: Date.now(), deletedAt: null,
  };
}

// 前回から引き継いで、まだ確定していない値の印（exam.carry[種類]['歯:部位'] = true）
const CARRY_TYPES = ['ppd', 'bop', 'pus', 'mob', 'fur', 'pl'];
const ck = (t, k = '') => `${t}:${k}`;
const isCarried = (ex, type, t, k = '') => !!(ex.carry && ex.carry[type] && ex.carry[type][ck(t, k)]);
function unCarry(ex, type, t, k = '') { if (ex.carry && ex.carry[type]) delete ex.carry[type][ck(t, k)]; }
function carriedCount(ex, types = CARRY_TYPES) {
  if (!ex.carry) return 0;
  let n = 0;
  for (const ty of types) for (const key of Object.keys(ex.carry[ty] || {})) if (!ex.teeth[Number(key.split(':')[0])].missing) n++;
  return n;
}

// 旧データ（pcrDone）にも対応
const plaqueNone = (ex) => (ex.pcrNone !== undefined ? ex.pcrNone : !!ex.pcrDone);
const hasPlaque = (ex) => ALL.some((t) => Object.values(ex.teeth[t].pl).some(Boolean));

function calcStats(ex) {
  let present = 0, sites = 0, sum = 0, ge4 = 0, ge6 = 0, bop = 0, pl = 0, furT = 0, bopAny = 0, denom = 0;
  for (const t of ALL) {
    const th = ex.teeth[t];
    if (th.missing) continue;
    present++;
    const ks = countSites(ex, th);
    denom += ks.length;
    for (const k of ks) {
      const v = th.ppd[k];
      if (v == null) continue;
      sites++; sum += v;
      if (v >= 4) ge4++;
      if (v >= 6) ge6++;
    }
    for (const k of ks) if (th.bop[k]) bopAny++;
    for (const s of PL) if (th.pl[s]) pl++;
    if (Object.values(th.fur || {}).some((v) => v > 0)) furT++;
  }
  return {
    present, sites, basic: isBasic(ex), perTooth: examSites(ex).length, denom,
    mean: sites ? sum / sites : null,
    ge4pct: sites ? (ge4 / sites) * 100 : null,
    ge6: sites ? ge6 : null,
    // BOP％ ＝ 出血部位 ÷（現在歯数×6）。ポケットも出血も未入力なら未検査（—）
    // 紙から取り込んだ検査は出血を取り込んでいないので、記録なし（—）
    boppct: ex.source !== 'paper' && present && (sites || bopAny) ? (bopAny / denom) * 100 : null,
    // プラークが1面でもあれば計算。0面のときは「付着なし」を押した場合だけ0%、それ以外は未検査（—）
    pcr: present && (pl > 0 || plaqueNone(ex)) ? (pl / (present * 4)) * 100 : null,
    furT: ex.kind === 'basic' ? null : furT, // 基本検査は分岐部を測らない
  };
}
function statsHTML(s) {
  const u = s.basic ? '歯' : '部位'; // 基本検査は1歯1点なので「歯」で数える
  return `<span>現在歯数 <b>${s.present}</b></span>
    <span>${s.basic ? '測定した歯' : '測定部位'} <b>${s.sites}</b> / ${s.denom ?? s.present * s.perTooth}</span>
    <span>平均PPD <b>${s.mean == null ? '—' : s.mean.toFixed(1)}</b>${s.mean == null ? '' : 'mm'}</span>
    <span>4mm以上 <b>${fmtPct(s.ge4pct)}</b></span>
    <span>6mm以上 <b>${s.ge6 == null ? '—' : s.ge6}</b>${u}</span>
    <span>BOP <b>${fmtPct(s.boppct)}</b></span>
    ${s.basic ? '' : `<span>PCR <b>${fmtPct(s.pcr)}</b></span>
    <span>分岐部病変 <b>${s.furT}</b>歯</span>`}`;
}

/* ================= チャート描画 ================= */
function pcrSVG(t, th, ex) {
  const up = isUpper(t), r = isPtRight(t);
  const map = { top: up ? 'b' : 'l', bottom: up ? 'l' : 'b', left: r ? 'd' : 'm', right: r ? 'm' : 'd' };
  const pts = { top: '0,0 30,0 15,15', bottom: '0,30 30,30 15,15', left: '0,0 0,30 15,15', right: '30,0 30,30 15,15' };
  return `<svg class="pcrsvg" viewBox="0 0 30 30"${ex ? ' preserveAspectRatio="none"' : ''}>${Object.keys(pts).map((p) => {
    const s = map[p];
    return `<polygon points="${pts[p]}" data-t="${t}" data-surf="${s}" class="${th.pl[s] ? 'on' : ''}${ex && isCarried(ex, 'pl', t, s) ? ' c' : ''}"/>`;
  }).join('')}</svg>`;
}

const DIFF_MIN = 2; // 前回との差を表示する変化の大きさ（mm）
function diffCounts(ex, prev) {
  let better = 0, worse = 0;
  if (!prev) return { better, worse };
  if (isBasic(prev) !== isBasic(ex)) return { better, worse, other: true }; // 基本と精密は測り方が違うので比べない
  for (const t of ALL) {
    const th = ex.teeth[t], pt = prev.teeth[t];
    if (th.missing || !pt || pt.missing) continue;
    for (const k of storedSites(ex)) { // 4点法の中央は、前回と今回の両方に値があるときだけ比べる
      if (th.ppd[k] == null || pt.ppd[k] == null) continue;
      const d = th.ppd[k] - pt.ppd[k];
      if (d >= DIFF_MIN) worse++; else if (d <= -DIFF_MIN) better++;
    }
  }
  return { better, worse };
}
// その検査より前の、いちばん新しい検査
async function findPrevExam(ex, sameKind = false) {
  const list = (await DB.byPatient(ex.patientId))
    .filter((e) => !e.deletedAt && e.id !== ex.id && (e.date < ex.date || (e.date === ex.date && e.createdAt < ex.createdAt)))
    .filter((e) => !sameKind || isBasic(e) === isBasic(ex))
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  return list[0] || null;
}

const examKind = (e) => (isBasic(e) ? 'basic' : 'precise');
const unitOf = (e) => (isBasic(e) ? '歯' : '部位'); // 基本検査は歯で数える
const prevSameKind = (list, i) => list.slice(i + 1).find((x) => examKind(x) === examKind(list[i])) || null; // 新しい順の一覧で、同じ種類の前回
function chartHTML(exam, o = {}) {
  const T = exam.teeth;
  // 引き継いだ値の薄い表示は画面だけ。印刷（o.print）では通常の濃さにする
  const carried = (type, t, k) => !o.print && isCarried(exam, type, t, k);
  const subCells = (row, side, cls, cell) => row.map((t) => screenKeys(t, side).map((k, i) => {
    const c = [cls];
    if (i === 0) c.push('tl');
    if (i === 0 && isMid(t)) c.push('mid');
    if (T[t].missing) { c.push('miss'); return `<td class="${c.join(' ')}"></td>`; }
    return cell(t, T[t], k, c);
  }).join('')).join('');

  const ppdRow = (row, side, label) => `<tr><th class="lab">${label}</th>${subCells(row, side, 's', (t, th, k, c) => {
    const v = th.ppd[k];
    if (v >= 6) c.push('p6'); else if (v >= 4) c.push('p4');
    if (o.toothSel && o.toothSel.t === t && o.toothSel.side === k[0]) { // 歯と側だけ選んだ（近心・中央・遠心はまだ）：3マスをまとめて囲む
      const ks = screenKeys(t, side), j = ks.indexOf(k);
      c.push('ct'); if (j === 0) c.push('ctl'); if (j === ks.length - 1) c.push('ctr');
    } else if (o.cursor && o.cursor.t === t && o.cursor.k === k) c.push('cur');
    if (o.ctx && quad(t) === o.ctx.q && k[0] === o.ctx.side) c.push('ctxrow');
    if (carried('ppd', t, k)) c.push('c');
    if (!o.print && is4(exam) && isCenter(k) && v == null) c.push('opt'); // 4点法の中央（飛ばす。押せば入れられる）
    const dot = (type) => (th[type][k] ? `<i class="${type}${carried(type, t, k) ? ' c' : ''}"></i>` : '');
    // 前回との差（DIFF_MIN mm以上変わった部位だけ）。深くなった＝悪化、浅くなった＝改善
    let dif = '';
    const pt = o.prev && o.prev.teeth[t];
    if (pt && !pt.missing && pt.ppd[k] != null && v != null && Math.abs(v - pt.ppd[k]) >= DIFF_MIN) {
      const d = v - pt.ppd[k];
      dif = `<i class="dif ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</i>`;
    }
    return `<td class="${c.join(' ')}" data-t="${t}" data-k="${k}">${v ?? ''}${dot('bop')}${dot('pus')}${dif}</td>`;
  })}</tr>`;

  const furRow = (row, side) => `<tr><th class="lab">分岐部</th>${subCells(row, side, 'f', (t, th, k, c) => {
    const f = furcAt(t, side, k[1]);
    if (!f) { c.push('fx'); return `<td class="${c.join(' ')}"></td>`; }
    const v = (th.fur || {})[f];
    if (v) c.push('on');
    if (o.furCursor && o.furCursor.t === t && o.furCursor.f === f) c.push('cur');
    if (carried('fur', t, f)) c.push('c');
    return `<td class="${c.join(' ')}" data-t="${t}" data-f="${f}">${v ? ROMAN[v] : ''}</td>`;
  })}</tr>`;

  const toothRow = (row, cls, label, cell) => `<tr><th class="lab">${label}</th>${row.map((t) => {
    const th = T[t];
    const c = [cls];
    if (isMid(t)) c.push('mid');
    if (th.missing) c.push('miss');
    const [inner, attrs] = cell(t, th, c);
    return `<td colspan="3" class="${c.join(' ')}" ${attrs}>${inner}</td>`;
  }).join('')}</tr>`;
  const numRow = (row, label) => toothRow(row, 'num', label, (t) => [String(t % 10), `data-tooth="${t}"`]);
  const mobRow = (row) => toothRow(row, 'mob', '動揺度', (t, th, c) => {
    if (th.missing) return ['', ''];
    if (o.mobCursor === t) c.push('cur');
    if (carried('mob', t)) c.push('c');
    return [th.mob ?? '', `data-mob="${t}"`];
  });
  const pcrRow = (row) => toothRow(row, 'pcr', 'プラーク', (t, th) => (th.missing ? ['', ''] : [pcrSVG(t, th, o.print ? null : exam), '']));
  if (isBasic(exam)) { // 基本検査：1歯1点のポケット（出血・排膿の印つき）と動揺度
    const basicRow = (row) => toothRow(row, 's bx', 'ポケット', (t, th, c) => {
      if (th.missing) return ['', ''];
      const v = th.ppd.x;
      if (v >= 6) c.push('p6'); else if (v >= 4) c.push('p4');
      if (o.cursor && o.cursor.t === t) c.push('cur');
      if (o.ctx && quad(t) === o.ctx.q) c.push('ctxrow'); // 音声の出血モードで今入れているブロック
      if (carried('ppd', t, 'x')) c.push('c');
      const dot = (type) => (th[type].x ? `<i class="${type}${carried(type, t, 'x') ? ' c' : ''}"></i>` : '');
      let dif = '';
      const pt = o.prev && isBasic(o.prev) && o.prev.teeth[t];
      if (pt && !pt.missing && pt.ppd.x != null && v != null && Math.abs(v - pt.ppd.x) >= DIFF_MIN) {
        const d = v - pt.ppd.x;
        dif = `<i class="dif ${d > 0 ? 'up' : 'dn'}">${d > 0 ? '+' : '−'}${Math.abs(d)}</i>`;
      }
      return [`${v ?? ''}${dot('bop')}${dot('pus')}${dif}`, `data-t="${t}" data-k="x"`];
    });
    return `<table class="chart basic${o.mini ? ' compact' : ''}"><colgroup><col class="labc">${'<col>'.repeat(48)}</colgroup>
      ${mobRow(UPPER)}${basicRow(UPPER)}${numRow(UPPER, '上顎')}
      <tr class="gap"><td colspan="49"></td></tr>
      ${numRow(LOWER, '下顎')}${basicRow(LOWER)}${mobRow(LOWER)}
    </table>`;
  }

  return `<table class="chart${o.mini ? ' compact' : ''}"><colgroup><col class="labc">${'<col>'.repeat(48)}</colgroup>
    ${pcrRow(UPPER)}${mobRow(UPPER)}${furRow(UPPER, 'b')}${ppdRow(UPPER, 'b', '頬側')}${numRow(UPPER, '上顎')}${ppdRow(UPPER, 'l', '口蓋側')}${furRow(UPPER, 'l')}
    <tr class="gap"><td colspan="49"></td></tr>
    ${furRow(LOWER, 'l')}${ppdRow(LOWER, 'l', '舌側')}${numRow(LOWER, '下顎')}${ppdRow(LOWER, 'b', '頬側')}${furRow(LOWER, 'b')}${mobRow(LOWER)}${pcrRow(LOWER)}
  </table>`;
}

/* ================= 画面共通 ================= */
const app = () => $('#app');
let view = { name: 'list' };
function openDialog(html, wide = false) {
  const d = $('#dlg');
  d.onclose = null;
  d.classList.toggle('wide', wide);
  // 「閉じる」がある画面は、右上にも閉じるボタンを置き（スクロールしても見える）、画面の外を押しても閉じる（2026-11-15 iPhone横で下の「閉じる」が見えなかった）
  const closable = /data-close/.test(html);
  d.classList.toggle('closable', closable);
  d.innerHTML = (closable ? '<div class="dlg-xbar"><button class="dlg-x" data-close aria-label="閉じる">✕</button></div>' : '') + html;
  d.querySelectorAll('[data-close]').forEach((b) => (b.onclick = closeDialog));
  if (!d.dataset.outside) {
    d.dataset.outside = '1';
    d.addEventListener('click', (e) => { // 画面の外（暗い所）を押したとき
      if (e.target !== d || !d.classList.contains('closable')) return;
      const r = d.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeDialog();
    });
  }
  if (!d.open) d.showModal();
}
function closeDialog() { const d = $('#dlg'); if (d.open) d.close(); }
// ブラウザ標準の confirm/alert は環境によって表示されないため、アプリ内の画面で聞く
function askConfirm(msg, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    openDialog(`<div class="dlg-body"><p class="dlg-msg">${esc(msg).replace(/\n/g, '<br>')}</p>
      <div class="dlg-actions"><button class="btn" data-ans="0">キャンセル</button>
      <button class="btn ${danger ? 'danger-fill' : 'primary'}" data-ans="1">${esc(okLabel)}</button></div></div>`);
    const d = $('#dlg');
    d.onclose = () => resolve(false);
    d.querySelectorAll('[data-ans]').forEach((b) => (b.onclick = () => { d.onclose = null; closeDialog(); resolve(b.dataset.ans === '1'); }));
  });
}
function notify(msg) {
  return new Promise((resolve) => {
    openDialog(`<div class="dlg-body"><p class="dlg-msg">${esc(msg).replace(/\n/g, '<br>')}</p>
      <div class="dlg-actions"><button class="btn primary" data-ok>OK</button></div></div>`);
    const d = $('#dlg');
    d.onclose = () => resolve();
    $('[data-ok]', d).onclick = closeDialog;
  });
}

document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]');
  if (g) { if (g.dataset.go === 'list') showList(); else if (g.dataset.go === 'settings') openSettingsFrom(); return; }
  if (e.target.closest('[data-act="backup"]')) exportBackup();
});

function backupBanner(n) {
  if (!n) return '';
  const last = settings.lastBackupAt;
  const days = last ? Math.floor((Date.now() - last) / 86400000) : null;
  if (days !== null && days < 7) return '';
  return `<div class="banner">${days === null ? 'まだバックアップがありません。' : `最後のバックアップから${days}日経っています。`}
    端末の故障・紛失に備えて、パソコンや iCloud Drive などへ保存してください。<button class="btn" data-act="backup">今すぐバックアップ</button></div>`;
}

// 設定マーク（どの画面からでも設定を開き、戻ると元の画面へ）
const GEAR_SVG = '<svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22"><path fill="currentColor" d="M19.4 13a7.6 7.6 0 0 0 0-2l2.1-1.6-2-3.5-2.5 1a7.4 7.4 0 0 0-1.7-1l-.4-2.6h-4l-.4 2.6a7.4 7.4 0 0 0-1.7 1l-2.5-1-2 3.5L4.6 11a7.6 7.6 0 0 0 0 2l-2.1 1.6 2 3.5 2.5-1a7.4 7.4 0 0 0 1.7 1l.4 2.6h4l.4-2.6a7.4 7.4 0 0 0 1.7-1l2.5 1 2-3.5L19.4 13ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z"/></svg>';
const gearBtn = (label = true) => `<button class="btn ghost gear" data-go="settings" aria-label="設定" title="設定">${GEAR_SVG}${label ? '<span>設定</span>' : ''}</button>`;

/* ================= 患者一覧 ================= */
async function showList() {
  view = { name: 'list' };
  const [patients, exams] = await Promise.all([DB.all('patients'), DB.all('exams')]);
  const info = {};
  for (const e of exams) {
    if (e.deletedAt) continue;
    const i = (info[e.patientId] ||= { n: 0, last: '', list: [] });
    i.n++;
    i.list.push(e);
    if (e.date > i.last) i.last = e.date;
  }
  // 最新の検査の要点（BOP・4mm以上）と、前回からの変化
  const KEY = [['boppct', 'BOP'], ['ge4pct', '4mm以上']];
  for (const i of Object.values(info)) {
    i.list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const p1 = i.list.slice(1).find((e) => isBasic(e) === isBasic(i.list[0])); // 前回比は同じ種類の検査と
    const s0 = calcStats(i.list[0]), s1 = p1 ? calcStats(p1) : null;
    i.keys = KEY.map(([k, l]) => {
      const v = s0[k], pv = s1 ? s1[k] : null;
      const d = v == null || pv == null ? 0 : Math.round(v) - Math.round(pv);
      return `<span class="kchip">${l} <b>${fmtPct(v)}</b>${d ? `<i class="${d > 0 ? 'bad' : 'good'}">${d > 0 ? '▲' : '▼'}${Math.abs(d)}</i>` : ''}</span>`;
    }).join('');
  }
  const byKana = (a, b) => (a.kana || a.name).localeCompare(b.kana || b.name, 'ja');
  const sortPatients = () => patients.sort(settings.patientSort === 'recent'
    ? (a, b) => ((info[b.id] || {}).last || '').localeCompare((info[a.id] || {}).last || '') || byKana(a, b)
    : byKana);
  sortPatients();
  app().innerHTML = `
    <header class="bar brandbar"><img class="logo" src="icon.png" alt="" aria-hidden="true"><h1>ペリオチャート</h1><div class="grow"></div>${gearBtn()}</header>
    <main class="wrap">
      ${backupBanner(patients.length)}
      <div class="row-tools">
        <label class="searchbox"><svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M15.5 15.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><input id="q" class="search" type="search" placeholder="氏名・ふりがな・カルテ番号で検索" autocomplete="off"></label>
        <button class="btn big" id="clipp" title="ショートカット「ペリオに取り込む」などでコピーした読み取りデータを読み込む">📋 コピーから取り込み</button>
        <button class="btn big" id="paperp">📷 紙から取り込み</button>
        <button class="btn primary big" id="addp">＋ 新規患者</button>
      </div>
      ${patients.length > 1 ? `<div class="sortbar"><span class="sub">並べ方</span><div class="segtabs"><button class="seg${settings.patientSort === 'recent' ? '' : ' on'}" data-sort="kana">50音順</button><button class="seg${settings.patientSort === 'recent' ? ' on' : ''}" data-sort="recent">最近の検査順</button></div><span class="sub grow" id="pcount"></span></div>` : ''}
      <div class="card list" id="plist"></div>
    </main>`;
  const draw = () => {
    const q = $('#q').value.trim().toLowerCase();
    const rows = patients.filter((p) => !q || [p.name, p.kana, p.chartNo].some((v) => (v || '').toLowerCase().includes(q)));
    if ($('#pcount')) $('#pcount').textContent = q ? `${rows.length}人 / 全${patients.length}人` : `全${patients.length}人`;
    $('#plist').innerHTML = rows.length
      ? rows.map((p) => {
        const i = info[p.id] || { n: 0, last: '' };
        return `<button class="prow" data-pid="${esc(p.id)}"><span class="avatar" aria-hidden="true">${esc((p.name || '？').trim().charAt(0))}</span>
          <span class="pname">${esc(p.name)}<small>${p.chartNo ? `No.${esc(p.chartNo)}　` : ''}${esc(p.kana || '')}</small></span>
          ${i.n ? `<span class="pkeys">${i.keys}</span>` : ''}
          <span class="pmeta">${i.n ? `${fmtDate(i.last)}<small>検査 全${i.n}回</small>` : '<small>検査なし</small>'}</span><span class="chev">›</span></button>`;
      }).join('')
      : patients.length ? '<p class="empty">該当する患者がいません</p>'
        : `<div class="empty first"><b>まだ患者が登録されていません</b><p>「＋ 新規患者」から登録してください。試しに使うときは、架空の患者で始められます。</p>
          <div class="row-tools center"><button class="btn" id="demo1">見本の患者を追加して試す</button><button class="btn" data-go="settings">バックアップから読み込む</button></div></div>`;
    if ($('#demo1')) $('#demo1').onclick = async () => {
      const { patient, exams } = makeDemo();
      await DB.put('patients', patient);
      for (const ex of exams) await DB.put('exams', ex);
      showPatient(patient.id);
    };
  };
  draw();
  $('#q').addEventListener('input', draw);
  document.querySelectorAll('[data-sort]').forEach((b) => (b.onclick = () => {
    settings.patientSort = b.dataset.sort; saveSettings(); sortPatients(); draw();
    document.querySelectorAll('[data-sort]').forEach((x) => x.classList.toggle('on', x === b));
  }));
  $('#addp').onclick = () => patientDialog(null, (p) => showPatient(p.id));
  $('#paperp').onclick = () => showPaperList();
  $('#clipp').onclick = () => paperFromClipboard();
  $('#plist').onclick = (e) => { const b = e.target.closest('[data-pid]'); if (b) showPatient(b.dataset.pid); };
}

function patientDialog(p, onSaved) {
  const isNew = !p;
  p = p ? { ...p } : { id: uid(), chartNo: '', name: '', kana: '', birth: '', note: '', createdAt: Date.now() };
  openDialog(`<form class="dlg-body" id="pf"><h2>${isNew ? '新規患者' : '患者情報の編集'}</h2>
    <label class="field"><span>カルテ番号</span><input name="chartNo" value="${esc(p.chartNo)}" inputmode="numeric" autocomplete="off"></label>
    <label class="field"><span>氏名 <em>必須</em></span><input name="name" value="${esc(p.name)}" required autocomplete="off"></label>
    <label class="field"><span>ふりがな</span><input name="kana" value="${esc(p.kana)}" autocomplete="off"></label>
    <label class="field"><span>生年月日</span><input name="birth" type="date" value="${esc(p.birth)}"></label>
    <label class="field"><span>メモ</span><input name="note" value="${esc(p.note)}" autocomplete="off"></label>
    <div class="dlg-actions"><button type="button" class="btn" data-close>キャンセル</button><button class="btn primary" type="submit">保存</button></div></form>`);
  $('#pf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    for (const k of ['chartNo', 'name', 'kana', 'birth', 'note']) p[k] = (f.get(k) || '').trim();
    if (!p.name) return;
    p.updatedAt = Date.now();
    await DB.put('patients', p);
    closeDialog();
    onSaved(p);
  };
}

/* ================= 患者ごとの検査一覧（時系列） ================= */
let patientTab = 'chart'; // 経過の表示：'chart'（過去のチャートを新しい順に）／'graph'（推移のグラフ）
// 経過のチャート1回分：検査日・チャート（前回との差の印つき）・数値のまとめ
function historyCardHTML(e, prev) {
  const s = calcStats(e);
  // ポケットの深さの内訳（測った部位に対する割合）
  const ge6pct = s.sites ? (s.ge6 / s.sites) * 100 : null;
  const le3 = s.sites ? 100 - s.ge4pct : null;
  const mid = s.sites ? s.ge4pct - ge6pct : null;
  const dc = diffCounts(e, prev);
  return `<section class="hcard">
    <div class="hhead"><b>${fmtDate(e.date)}</b>${isBasic(e) ? '<span class="kindtag">基本検査</span>' : is4(e) ? '<span class="kindtag">4点法</span>' : ''}${e.examiner ? `<span class="sub">検査者：${esc(e.examiner)}</span>` : ''}
      ${!prev ? '<span class="sub">初回の検査</span>' : dc.other ? `<span class="sub">前回 ${fmtDate(prev.date)} は${kindName(prev)}（測り方が違うので差は出しません）</span>` : `<span class="sub">前回 ${fmtDate(prev.date)} との差：<i class="dif dn">−</i>改善 ${dc.better}${isBasic(e) ? '歯' : '部位'}　<i class="dif up">+</i>悪化 ${dc.worse}${isBasic(e) ? '歯' : '部位'}</span>`}
      <div class="grow"></div><button class="btn" data-open="${esc(e.id)}">開く</button><button class="btn" data-print="${esc(e.id)}">印刷</button></div>
    <div class="hchart" data-hx="${e.id}">${chartHTML(e, { prev, mini: true })}</div><p class="sub hzoomhint">チャートを押すと、大きくして見られます（指で拡大）</p>
    <div class="hstats">
      ${s.basic ? '' : `<span>PCR <b>${fmtPct(s.pcr)}</b></span>`}<span>BOP <b>${fmtPct(s.boppct)}</b></span>
      <span>PPD 〜3mm <b>${fmtPct(le3)}</b>・4〜5mm <b>${fmtPct(mid)}</b>・6mm以上 <b>${fmtPct(ge6pct)}</b></span>
      <span>平均PPD <b>${s.mean == null ? '—' : s.mean.toFixed(1)}</b>${s.mean == null ? '' : 'mm'}</span>
      <span>現在歯数 <b>${s.present}</b>本</span>${s.basic ? '' : `<span>分岐部病変 <b>${s.furT}</b>歯</span>`}
    </div>
  </section>`;
}
// 患者画面の上の要点：最新の検査の4つの数値と、前回からの変化（改善＝青▼、悪化＝橙▲）
function kpiHTML(live) {
  if (!live.length) return '';
  const p1 = live.slice(1).find((e) => isBasic(e) === isBasic(live[0])); // 前回比は同じ種類の検査と
  const s0 = calcStats(live[0]), s1 = p1 ? calcStats(p1) : null;
  const tiles = ['boppct', 'ge4pct', 'pcr', 'mean'].map((k) => {
    const m = TRENDS.find((x) => x.key === k);
    const v = s0[k], pv = s1 ? s1[k] : null;
    let d = '';
    if (v != null && pv != null) {
      const diff = m.pct ? Math.round(v) - Math.round(pv) : Math.round((v - pv) * 10) / 10;
      if (diff) { const good = diff < 0; d = `<i class="${good ? 'good' : 'bad'}">${diff < 0 ? '▼' : '▲'}${m.pct ? Math.abs(diff) : Math.abs(diff).toFixed(1)}</i>`; }
      else d = '<i class="same">＝</i>';
    }
    return `<div class="kpi"><span>${m.label}</span><b>${fmtTrend(m, v)}</b>${d}</div>`;
  }).join('');
  return `<div class="kpis"><div class="kpicap">最新 ${fmtDate(live[0].date)}${isBasic(live[0]) ? '（基本検査）' : ''}${p1 ? `<small>前回 ${fmtDate(p1.date)} と比べて</small>` : ''}</div>${tiles}</div>`;
}
// iPhone：経過のチャートを画面いっぱいに開き、ピンチと −＋ で拡大して見る（入力画面の拡大と同じく transform: scale）
function openChartViewer(html, title) {
  const ov = document.createElement('div');
  ov.className = 'chview';
  ov.innerHTML = `<div class="chvbar"><b>${esc(title)}</b><div class="grow"></div>
      <button class="tool" data-cv="-" aria-label="縮小">−</button><button class="tool" data-cv="1">全体</button><button class="tool" data-cv="+" aria-label="拡大">＋</button>
      <button class="btn primary" data-cv="x">閉じる</button></div>
    <div class="chvp"><div class="chsz"><div class="chin">${html}</div></div></div>`;
  document.body.append(ov);
  const vp = ov.querySelector('.chvp'), sz = ov.querySelector('.chsz'), ch = ov.querySelector('.chin');
  let z = 1;
  const layout = () => {
    const w = vp.clientWidth;
    ch.style.width = w + 'px';
    ch.style.transform = z === 1 ? '' : `scale(${z})`;
    sz.style.width = w * z + 'px';
    sz.style.height = ch.offsetHeight * z + 'px';
  };
  const setZ = (nz, cx = vp.clientWidth / 2, cy = vp.clientHeight / 2) => {
    nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, nz));
    const px = (vp.scrollLeft + cx) / z, py = (vp.scrollTop + cy) / z;
    z = nz; layout();
    vp.scrollLeft = px * z - cx; vp.scrollTop = py * z - cy;
  };
  const close = () => { window.removeEventListener('resize', layout); ov.remove(); };
  ov.querySelector('.chvbar').onclick = (e) => {
    const a = e.target.closest('[data-cv]')?.dataset.cv;
    if (a === 'x') close();
    else if (a === '1') setZ(1);
    else if (a) setZ((a === '+' ? ZOOM_STEPS.find((v) => v > z + 0.01) : [...ZOOM_STEPS].reverse().find((v) => v < z - 0.01)) ?? z);
  };
  let pinch = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  vp.addEventListener('touchstart', (e) => { if (e.touches.length === 2) pinch = { d: dist(e.touches), z }; }, { passive: true });
  vp.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const r = vp.getBoundingClientRect(), t = e.touches;
    setZ(pinch.z * dist(t) / pinch.d, (t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top);
  }, { passive: false });
  vp.addEventListener('touchend', (e) => { if (e.touches.length < 2) pinch = null; });
  vp.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    setZ(z * Math.exp(-e.deltaY / 150), e.clientX - r.left, e.clientY - r.top);
  }, { passive: false });
  window.addEventListener('resize', layout); // 縦横を変えたとき
  layout();
}

async function showPatient(pid, showDeleted = false) {
  const p = await DB.get('patients', pid);
  if (!p) return showList();
  view = { name: 'patient', pid, showDeleted };
  const exams = (await DB.byPatient(pid)).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  const live = exams.filter((e) => !e.deletedAt), dead = exams.filter((e) => e.deletedAt);
  const rows = (showDeleted ? dead : live).map((e) => {
    const s = calcStats(e);
    // data-l は iPhone でカードにしたときの見出し（o1〜o7 はカードの中の並び順）
    return `<tr><td class="d">${fmtDate(e.date)}${isBasic(e) ? '<span class="kindtag">基本</span>' : ''}</td><td class="o6" data-l="現在歯数">${s.present}</td><td class="o3" data-l="平均PPD">${s.mean == null ? '—' : s.mean.toFixed(1)}</td>
      <td class="o2" data-l="4mm以上">${fmtPct(s.ge4pct)}</td><td class="o5" data-l="6mm以上">${s.ge6 == null ? '—' : s.ge6}</td><td class="o1" data-l="BOP">${fmtPct(s.boppct)}</td><td class="o4" data-l="PCR">${s.basic ? '—' : fmtPct(s.pcr)}</td><td class="o7" data-l="分岐部">${s.basic ? '—' : s.furT}</td>
      <td class="ex">${e.examiner ? `<span>検査者：</span>${esc(e.examiner)}` : ''}</td>
      <td class="acts">${showDeleted
        ? `<button class="btn" data-restore="${e.id}">元に戻す</button>`
        : `<button class="btn primary" data-open="${esc(e.id)}">開く</button><button class="btn" data-print="${esc(e.id)}">印刷</button><button class="btn danger" data-del="${esc(e.id)}">削除</button>`}</td></tr>`;
  }).join('');
  app().innerHTML = `
    <header class="bar"><button class="btn ghost" data-go="list">‹ 患者一覧</button><div class="grow"></div>${gearBtn()}<button class="btn" id="editp">患者情報を編集</button></header>
    <main class="wrap">
      <div class="card pinfo"><div class="pn">${esc(p.name)} <small>様</small></div><div class="pk">${esc(p.kana || '')}</div>
        <dl><div><dt>カルテ番号</dt><dd>${esc(p.chartNo || '—')}</dd></div>
        <div><dt>生年月日</dt><dd>${p.birth ? `${fmtDate(p.birth)}（${ageAt(p.birth)}歳）` : '—'}</dd></div>
        ${p.note ? `<div><dt>メモ</dt><dd>${esc(p.note)}</dd></div>` : ''}</dl>${kpiHTML(live)}</div>
      <div class="row-tools"><h2>${showDeleted ? '削除した検査' : '検査の記録（新しい順）'}</h2><div class="grow"></div>
        ${showDeleted ? '<button class="btn" id="tglDel">‹ 検査の記録に戻る</button>' : '<button class="btn primary big" id="newx">＋ 新しい検査を始める</button>'}</div>
      <div class="card tablewrap">${rows
        ? `<table class="xt"><thead><tr><th>検査日</th><th>現在歯数</th><th>平均PPD</th><th>4mm以上</th><th>6mm以上</th><th>BOP</th><th>PCR</th><th>分岐部</th><th>検査者</th><th></th></tr></thead><tbody>${rows}</tbody></table>`
        : `<p class="empty">${showDeleted ? '削除した検査はありません。' : 'まだ検査がありません。「＋ 新しい検査を始める」から入力してください。'}</p>`}</div>
      ${!showDeleted && dead.length ? `<p><button class="btn ghost" id="tglDel">削除した検査（${dead.length}件）を表示</button></p>` : ''}
      ${!showDeleted && live.length ? `<div class="row-tools trendhead"><h2>経過</h2>
          <div class="segtabs"><button class="seg${patientTab === 'chart' ? ' on' : ''}" data-ptab="chart">チャート</button><button class="seg${patientTab === 'graph' ? ' on' : ''}" data-ptab="graph">グラフ</button></div>
          <div class="grow"></div><button class="btn" id="prtTrend">経過を印刷（患者さん用）</button></div>
        ${patientTab === 'chart'
          ? `<div class="hist">${live.map((e, i) => historyCardHTML(e, prevSameKind(live, i))).join('')}</div>`
          : `<div class="tgrid-cards">${trendCardsHTML([...live].reverse())}</div>${live.length < 2 ? '<p class="sub">2回目の検査から、推移と前回からの変化が出ます。</p>' : ''}`}` : ''}
    </main>`;
  $('#editp').onclick = () => patientDialog(p, () => showPatient(pid));
  if ($('#prtTrend')) $('#prtTrend').onclick = () => printTrend(p, [...live].reverse());
  document.querySelectorAll('[data-ptab]').forEach((b) => (b.onclick = () => { patientTab = b.dataset.ptab; showPatient(pid); }));
  if ($('#newx')) $('#newx').onclick = () => newExamDialog(p, live[0]);
  if ($('#tglDel')) $('#tglDel').onclick = () => showPatient(pid, !showDeleted);
  $('main').onclick = async (e) => {
    const hx = e.target.closest('[data-hx]');
    if (hx && isPhone()) {
      const i = live.findIndex((x) => x.id === hx.dataset.hx);
      if (i >= 0) openChartViewer(chartHTML(live[i], { prev: prevSameKind(live, i), mini: true }), fmtDate(live[i].date));
      return;
    }
    const b = e.target.closest('button');
    if (!b) return;
    const find = (id) => exams.find((x) => x.id === id);
    if (b.dataset.open) openEditor(b.dataset.open);
    else if (b.dataset.print) choosePrint(p, find(b.dataset.print));
    else if (b.dataset.del) {
      const ex = find(b.dataset.del);
      if (!(await askConfirm(`${fmtDate(ex.date)} の検査を削除しますか？\n（「削除した検査」からいつでも元に戻せます）`, '削除する', true))) return;
      ex.deletedAt = Date.now();
      await DB.put('exams', ex);
      showPatient(pid);
    } else if (b.dataset.restore) {
      const ex = find(b.dataset.restore);
      ex.deletedAt = null;
      await DB.put('exams', ex);
      showPatient(pid, true);
    }
  };
}

function newExamDialog(p, prev) {
  const kind0 = settings.lastKind === 'basic' ? 'basic' : 'precise';
  const pts0 = settings.lastPts === 6 ? 6 : 4; // 前回選んだ測り方（最初は4点法）
  const ptsOpt = (v, l, d) => `<label class="kindopt${pts0 === v ? ' on' : ''}"><input type="radio" name="pts" value="${v}" ${pts0 === v ? 'checked' : ''}><span><b>${l}</b><small>${d}</small></span></label>`;
  const kindOpt = (v, l, d) => `<label class="kindopt${kind0 === v ? ' on' : ''}"><input type="radio" name="kind" value="${v}" ${kind0 === v ? 'checked' : ''}><span><b>${l}</b><small>${d}</small></span></label>`;
  openDialog(`<form class="dlg-body" id="nf"><h2>新しい検査</h2>
    <div class="field"><span>検査の種類</span><div class="kindopts">
      ${kindOpt('precise', '精密検査', 'ポケット・出血・排膿・動揺度・分岐部・プラーク')}
      ${kindOpt('basic', '基本検査', '1歯1点（いちばん深い所）。ポケット・出血・排膿・動揺度')}</div></div>
    <div class="field" id="ptsfield"><span>測り方（精密検査）</span><div class="kindopts">
      ${ptsOpt(4, '4点法', '頬側・舌側の近心と遠心。中央は飛ばします（深い所は中央のマスを押せば入れられます）')}
      ${ptsOpt(6, '6点法', '近心・中央・遠心をすべて測ります')}</div></div>
    <label class="field"><span>検査日</span><input type="date" name="date" value="${today()}" required></label>
    <div class="field"><span>検査者</span>
      ${(settings.examiners || []).length ? `<div class="exchips">${settings.examiners.map((x) => `<button type="button" class="exchip" data-ex="${esc(x.name)}">${esc(x.name)}</button>`).join('')}</div>` : ''}
      <input name="examiner" value="${esc(settings.lastExaminer)}" autocomplete="off" placeholder="${(settings.examiners || []).length ? 'ほかの人は名前を入力' : '名前'}">
      <small class="exhow" id="exhow"></small></div>
    ${prev ? `<label class="check" id="carryopt"><input type="checkbox" name="carry"><span>前回（${fmtDate(prev.date)}・${kindName(prev)}）のデータを引き継ぐ
        <small id="carrywhat"></small></span></label>
      <p class="hint" id="carryhint">欠損歯は前回から自動で引き継ぎます。</p>` : ''}
    <div class="dlg-actions"><button type="button" class="btn" data-close>キャンセル</button><button class="btn primary">入力を始める</button></div></form>`);
  // 前回と種類が違うときは、値は引き継がない（欠損歯だけ）
  const syncCarry = () => {
    if (!prev) return;
    const basic = $('#nf').kind.value === 'basic', same = isBasic(prev) === basic;
    $('#carryopt').hidden = !same;
    if (!same) $('#nf').carry.checked = false;
    $('#carrywhat').textContent = `${basic ? 'ポケット・出血・排膿・動揺度' : 'ポケット・出血・排膿・動揺度・分岐部・プラーク'}。引き継いだ値は薄い色で表示され、確定するまで「未確定」になります`;
    $('#carryhint').textContent = same ? '欠損歯は前回から自動で引き継ぎます。' : `前回は${kindName(prev)}なので、欠損歯だけ引き継ぎます。`;
  };
  // 選んだ検査者の入れ方を見せる
  const syncEx = () => {
    const f = $('#nf'), name = f.examiner.value.trim(), basic = f.kind.value === 'basic';
    f.querySelectorAll('[data-ex]').forEach((b) => b.classList.toggle('on', b.dataset.ex === name));
    const who = examinerOf(name);
    $('#exhow').textContent = `入れ方：${basic ? basicSummary(basicSpecFor(name)) : orderSummary(preciseSpecFor(name))}${who ? `（${who.name}の設定）` : '（いつもの順番）'}`;
  };
  $('#nf').querySelectorAll('[data-ex]').forEach((b) => (b.onclick = () => { $('#nf').examiner.value = b.dataset.ex; syncEx(); }));
  $('#nf').examiner.oninput = syncEx;
  const syncPts = () => { $('#ptsfield').hidden = $('#nf').kind.value === 'basic'; };
  $('#nf').querySelectorAll('input[name=kind], input[name=pts]').forEach((r) => (r.onchange = () => { $('#nf').querySelectorAll('.kindopt').forEach((l) => l.classList.toggle('on', l.querySelector('input').checked)); syncCarry(); syncEx(); syncPts(); }));
  syncCarry(); syncEx(); syncPts();
  $('#nf').onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(e.target);
    const kind = f.get('kind') === 'basic' ? 'basic' : 'precise';
    const pts = f.get('pts') === '6' ? 6 : 4;
    const ex = newExam(p.id, f.get('date') || today(), (f.get('examiner') || '').trim(), prev, f.get('carry') === 'on', kind, pts);
    settings.lastKind = kind;
    if (kind !== 'basic') settings.lastPts = pts;
    settings.lastExaminer = ex.examiner;
    await saveSettings();
    await DB.put('exams', ex);
    closeDialog();
    openEditor(ex.id);
  };
}

/* ================= 入力画面 ================= */
const ed = {
  exam: null, patient: null, mode: 'ppd', cur: 0, mob: 0, fur: 0, seq: [], saveTimer: null,
  plRange: 'all', plFaces: new Set(), // プラーク一括入力の選択
  flash: '', undo: null, // 直前の一括操作のお知らせと取り消し用データ
  bulkVal: 3, // 「空欄を全部◯に」の数字（開くたびに3から）
  mobBulk: 0, // 動揺度の一括入力の数字（開くたびに0から）
};
const PL_RANGES = [['all', '全顎'], ['U', '上顎'], ['L', '下顎'], ['1', '右上'], ['2', '左上'], ['3', '左下'], ['4', '右下']];
const PL_FACES = [['m', '近心'], ['d', '遠心'], ['b', '頬側'], ['l', '舌側']]; // 舌側は上顎では口蓋側
const MODES = [['ppd', 'ポケット'], ['bop', '出血'], ['mob', '動揺度'], ['fur', '分岐部'], ['pcr', 'プラーク']];
const edModes = () => (isBasic(ed.exam) ? MODES.filter(([m]) => ['ppd', 'bop', 'mob'].includes(m)) : MODES);

function nextOpen(list, i, dir, toothOf) {
  for (let j = i + dir; j >= 0 && j < list.length; j += dir) if (!ed.exam.teeth[toothOf(list[j])].missing && !list[j].opt) return j; // 4点法の中央（opt）は飛ばす
  return i;
}
const stepPPD = (dir) => nextOpen(ed.seq, ed.cur, dir, (s) => s.t);
const stepMob = (dir) => nextOpen(MOB_SEQ, ed.mob, dir, (t) => t);
const stepFur = (dir) => nextOpen(FURC_SEQ, ed.fur, dir, (s) => s.t);
function firstEmpty(list, toothOf, isEmpty) {
  const T = ed.exam.teeth;
  let i = list.findIndex((x) => !T[toothOf(x)].missing && !x.opt && isEmpty(x));
  if (i < 0) i = list.findIndex((x) => !T[toothOf(x)].missing && !x.opt);
  return Math.max(i, 0);
}
const ppdComplete = () => ed.seq.every((s) => s.opt || ed.exam.teeth[s.t].missing || (ed.exam.teeth[s.t].ppd[s.k] != null && !isCarried(ed.exam, 'ppd', s.t, s.k)));

async function openEditor(examId) {
  const exam = await DB.get('exams', examId);
  const patient = await DB.get('patients', exam.patientId);
  view = { name: 'editor', examId };
  voiceStop(true);
  for (const t of ALL) exam.teeth[t].fur ||= {};
  if (exam.pcrNone === undefined) { exam.pcrNone = !!exam.pcrDone && !hasPlaque(exam); delete exam.pcrDone; }
  Object.assign(ed, { exam, patient, mode: 'ppd', seq: seqForExam(exam), flash: '', undo: null, bulkVal: 3, mobBulk: 0, plRange: 'all', plFaces: new Set() });
  ed.cur = firstEmpty(ed.seq, (s) => s.t, (s) => exam.teeth[s.t].ppd[s.k] == null);
  ed.mob = firstEmpty(MOB_SEQ, (t) => t, (t) => exam.teeth[t].mob == null);
  ed.fur = firstEmpty(FURC_SEQ, (s) => s.t, (s) => exam.teeth[s.t].fur[s.f] == null);
  // 音声の入れ方：ほぼ入力済み（9割以上）の検査は「飛び飛び」、空に近い検査は「順に」
  const liveSites = ed.seq.filter((s) => !s.opt && !exam.teeth[s.t].missing);
  ed.jumpPick = null;
  ed.jumpAuto = !isBasic(exam) && liveSites.length > 0 && liveSites.filter((s) => exam.teeth[s.t].ppd[s.k] != null).length / liveSites.length >= 0.9;
  app().innerHTML = `<div class="editor">
    <header class="bar">
      <button class="btn ghost" id="back">‹ ${esc(patient.name)} 様</button>
      ${isBasic(exam) ? '<span class="kindtag">基本検査</span>' : is4(exam) ? '<span class="kindtag">4点法</span>' : ''}
      <label class="mini"><span class="lt">検査日</span> <input type="date" id="exdate" value="${esc(exam.date)}"></label>
      <label class="mini"><span class="lt">検査者</span> <input id="exby" value="${esc(exam.examiner || '')}" autocomplete="off" list="exlist" placeholder="検査者"></label>
      <datalist id="exlist">${(settings.examiners || []).map((x) => `<option value="${esc(x.name)}">`).join('')}</datalist>
      <div class="grow"></div>
      ${gearBtn(false)}
      <span id="savest" class="savest">保存済み</span>
      <span class="brk"></span>
      <button class="btn" id="difbtn" hidden></button>
      <button class="btn mic" id="mic">🎤 ポケット</button>
      <button class="btn mic" id="micbop">🎤 出血</button>
      <button class="btn" id="prt">印刷</button>
      <button class="btn primary" id="done">完了</button>
    </header>
    <div class="ed-main"><div id="stats" class="stats"></div>
      <div class="chartbox"><div class="chartvp" id="chartvp"><div class="chartsz" id="chartsz"><div id="chart"></div></div></div><div class="zoomctl" id="zoomctl"></div><div class="boptag" id="boptag" hidden></div></div></div>
    <div class="voicebar" id="voicebar" hidden></div>
    <div class="pad" id="pad"></div>
    <button class="padshow" id="padshow">▲ 入力ボタン</button>
  </div>`;
  setPadFold(padFoldSaved()); // iPhone で下の欄をたたんだ状態を覚えておく（iPad では CSS で効かない）
  $('#padshow').onclick = () => setPadFold(false);
  $('#chartvp').addEventListener('scroll', () => placeBopTag(), { passive: true }); // チャートを動かしたら、出血のエリアの札がポケットの数字に重ならない所へ
  ed.prev = await findPrevExam(exam, true); // 前回比は同じ種類の検査と
  ed.showDiff = !!ed.prev;
  const difbtn = $('#difbtn');
  difbtn.hidden = !ed.prev;
  difbtn.onclick = () => { ed.showDiff = !ed.showDiff; refresh(); };
  const leave = async () => { voiceStop(true); await flushSave(); showPatient(patient.id); };
  $('#mic').onclick = () => voiceToggle('ppd');
  $('#micbop').onclick = () => voiceToggle('bop');
  $('#back').onclick = leave;
  $('#done').onclick = async () => { await flushSave(); if (await finishCheck(exam)) { await offerMyFix(exam); leave(); } };
  $('#prt').onclick = async () => { await flushSave(); choosePrint(patient, exam); };
  $('#exdate').onchange = (e) => { if (e.target.value) { exam.date = e.target.value; touch(false); } };
  $('#exby').oninput = (e) => { exam.examiner = e.target.value.trim(); touch(false); };
  $('#exby').onchange = () => { // 登録した検査者なら、その人の順番に並べ直す（今の部位はそのまま）
    const c = ed.seq[ed.cur];
    ed.seq = seqForExam(exam);
    const i = ed.seq.findIndex((x) => x.t === c.t && x.k === c.k);
    ed.cur = i >= 0 ? i : 0; voice.endedSite = null;
    refresh();
  };
  $('#chart').onclick = onChartTap;
  $('#pad').onclick = onPadTap;
  loadZoom(); zm.smooth = false; zm.touching = false;
  voice.marks = null; voice.recent = null; // 前の検査で光らせた印・最近の入力を持ち越さない
  setupChartZoom();
  if (!$('#chart').plBound) { setupPlChartPaint(); $('#chart').plBound = true; } // チャートの枠ごとに1回だけ
  refresh();
  zm.smooth = true;
}

// 「完了」のときの入力漏れの確認。漏れがなければそのまま終える。項目を押すと、その入力に戻る
async function finishCheck(ex) {
  const T = ex.teeth, present = ALL.filter((t) => !T[t].missing);
  const gaps = [];
  const ppdLeft = present.reduce((n, t) => n + examSites(ex).filter((k) => T[t].ppd[k] == null).length, 0);
  if (ppdLeft) gaps.push(['ppd', `ポケット：<b>${ppdLeft}${isBasic(ex) ? '歯' : '部位'}</b>が未入力`]);
  const mobLeft = present.filter((t) => T[t].mob == null).length;
  if (mobLeft) gaps.push(['mob', `動揺度：<b>${mobLeft}歯</b>が未入力`]);
  if (!isBasic(ex) && !hasPlaque(ex) && !plaqueNone(ex)) gaps.push(['pcr', 'プラーク：未入力（付いていなければ、プラークのタブを開くと 0%）']);
  const carried = carriedCount(ex);
  if (carried) gaps.push(['carry', `前回から引き継いで<b>まだ確定していない値が${carried}か所</b>（薄い色の値）`]);
  if (!ex.examiner) gaps.push(['by', '検査者が未入力']);
  if (!gaps.length) return true;
  return new Promise((resolve) => {
    openDialog(`<div class="dlg-body"><h2>入力漏れの確認</h2>
      <p class="sub">次の項目がまだです。押すとその入力に戻ります。測っていない項目なら、このまま終えてかまいません。</p>
      <div class="gaplist">${gaps.map(([m, t]) => `<button class="gapitem" data-gap="${m}">${t}<span>›</span></button>`).join('')}</div>
      <div class="dlg-actions"><button class="btn" data-ans="0">入力に戻る</button><div class="grow"></div><button class="btn primary" data-ans="1">このまま終える</button></div></div>`);
    const d = $('#dlg');
    d.onclose = () => resolve(false);
    d.querySelectorAll('[data-ans]').forEach((b) => (b.onclick = () => { d.onclose = null; closeDialog(); resolve(b.dataset.ans === '1'); }));
    d.querySelectorAll('[data-gap]').forEach((b) => (b.onclick = () => {
      d.onclose = null; closeDialog(); resolve(false);
      const m = b.dataset.gap;
      if (m === 'by') { $('#exby').focus(); return; }
      if (m === 'carry') { // 引き継いだまま確定していない値：ポケットにあればその部位へ、なければその値のある入力へ
        const i = ed.seq.findIndex((st) => !st.opt && !T[st.t].missing && isCarried(ex, 'ppd', st.t, st.k));
        if (i >= 0) { ed.mode = 'ppd'; ed.cur = i; } else {
          const ty = CARRY_TYPES.find((x) => carriedCount(ex, [x]));
          ed.mode = { bop: 'bop', pus: 'ppd', mob: 'mob', fur: 'fur', pl: 'pcr' }[ty] || 'ppd';
        }
        ed.flash = '薄い色の値が、前回から引き継いでまだ確定していない値です';
        refresh();
        return;
      }
      ed.mode = m;
      if (m === 'ppd') { const i = ed.seq.findIndex((st) => !st.opt && !T[st.t].missing && T[st.t].ppd[st.k] == null); if (i >= 0) ed.cur = i; }
      refresh();
    }));
  });
}

function refresh() {
  if (!voice.prov) checkVoiceFixes(); // 仮入力のあいだは確定してから判断する
  const m = ed.mode;
  if (m === 'pcr' && !isBasic(ed.exam) && !hasPlaque(ed.exam) && !plaqueNone(ed.exam)) { ed.exam.pcrNone = true; touch(false); } // プラークのタブを開いたら「調べた」扱い（付いていなければ PCR 0%）
  drawChart();
  $('#pad').innerHTML = padHTML();
  bindPlCross(); // プラークの十字（押す・なぞる）
  ed.flash = '';
  if (voice.on) renderVoice(); // 帯の「次」の場所を合わせる
  paintMarks();
  followCursor();
}
// チャートと上の集計だけを描き直す（なぞっている途中は下の入力欄を作り直さない）
function drawChart() {
  const m = ed.mode;
  $('#chart').classList.toggle('plpaint', m === 'pcr' && ed.plFaces.size > 0); // 面を選んでいるときはプラークの段をなぞれる（チャートは動かない）
  $('#chart').innerHTML = chartHTML(ed.exam, {
    cursor: m === 'ppd' ? ed.seq[ed.cur] : null,
    toothSel: m === 'ppd' && voice.on && voice.toothSel ? voice.toothSel : null,
    ctx: voice.on && voice.mode === 'bop' ? voice.ctx : usePocketBlock() ? pocketBlock() : null,
    mobCursor: m === 'mob' ? MOB_SEQ[ed.mob] : null,
    furCursor: m === 'fur' ? FURC_SEQ[ed.fur] : null,
    prev: ed.showDiff ? ed.prev : null,
  });
  let diffNote = '';
  if (ed.prev) {
    const b = $('#difbtn');
    b.textContent = ed.showDiff ? '✓ 前回比' : '前回比';
    b.classList.toggle('on', ed.showDiff);
    if (ed.showDiff) {
      const dc = diffCounts(ed.exam, ed.prev);
      diffNote = `<span class="difnote">前回（${fmtDate(ed.prev.date)}）比・${DIFF_MIN}mm以上：<i class="dif dn">−</i>改善 <b>${dc.better}</b>${unitOf(ed.exam)}　<i class="dif up">+</i>悪化 <b>${dc.worse}</b>${unitOf(ed.exam)}</span>`;
    }
  }
  $('#stats').innerHTML = statsHTML(calcStats(ed.exam)) + diffNote;
}

/* ---------- チャートの拡大（画面全体は拡大しない。チャートの中だけ、ピンチとボタンで） ----------
   拡大率は端末ごと・縦横ごとに覚える（localStorage）。「エリア」がオンなら、今のエリア（右上・左上…の半分）が幅いっぱいになる拡大率に合わせる */
const ZOOM_MIN = 1, ZOOM_MAX = 4, ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5, 3, 4];
const zm = { z: 1, area: false, key: '', smooth: true, touching: false };
const isPhone = () => matchMedia('(max-width: 600px), (max-height: 500px) and (orientation: landscape)').matches;
const zoomKey = () => (matchMedia('(orientation: landscape)').matches ? 'l' : 'p');
function zoomStore() { try { return JSON.parse(localStorage.getItem('perio-zoom') || '{}') || {}; } catch { return {}; } }
function loadZoom() {
  zm.key = zoomKey();
  const st = zoomStore()[zm.key] || {};
  zm.z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, +st.z || 1));
  zm.area = st.area ?? isPhone(); // iPhoneは「エリア」を最初からオン
}
function saveZoom() {
  try { const all = zoomStore(); all[zm.key] = { z: Math.round(zm.z * 100) / 100, area: zm.area }; localStorage.setItem('perio-zoom', JSON.stringify(all)); } catch { /* 保存できない端末 */ }
}
// 拡大は transform: scale で（CSS の zoom は iPhone の Safari で位置の計算がずれるため）。外側の箱を拡大後の大きさにして、縦横に動かせるようにする
function layoutZoom() {
  const vp = $('#chartvp'), sz = $('#chartsz'), ch = $('#chart');
  if (!vp || !sz || !ch) return;
  const w = vp.clientWidth;
  ch.style.width = w + 'px'; // 等倍で幅ぴったり
  ch.style.transform = zm.z === 1 ? '' : `scale(${zm.z})`;
  sz.style.width = w * zm.z + 'px';
  sz.style.height = ch.offsetHeight * zm.z + 'px';
}
// チャートの中での位置（拡大前の大きさ）。transform の影響を受けない offset で数える
function posInChart(el, root) {
  let x = 0, y = 0;
  while (el && el !== root) { x += el.offsetLeft; y += el.offsetTop; el = el.offsetParent; }
  return el === root ? [x, y] : null;
}
// 拡大率を変える。(cx, cy)（チャート枠の中の位置）にある所は、同じ位置に残す
function setZoom(z, cx, cy) {
  const vp = $('#chartvp');
  if (!vp) return;
  z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));
  cx ??= vp.clientWidth / 2; cy ??= vp.clientHeight / 2;
  const px = (vp.scrollLeft + cx) / zm.z, py = (vp.scrollTop + cy) / zm.z;
  zm.z = z; layoutZoom();
  vp.scrollLeft = px * z - cx; vp.scrollTop = py * z - cy;
  renderZoomCtl();
}
function renderZoomCtl() {
  const b = $('#zoomctl');
  if (!b) return;
  b.innerHTML = `<button data-z="all" class="${zm.z === 1 && !zm.area ? 'on' : ''}">全体</button><button data-z="area" class="${zm.area ? 'on' : ''}">エリア</button>
    <button data-z="-" ${zm.z <= ZOOM_MIN ? 'disabled' : ''} aria-label="縮小">−</button><span class="zv">${Math.round(zm.z * 100)}%</span><button data-z="+" ${zm.z >= ZOOM_MAX ? 'disabled' : ''} aria-label="拡大">＋</button>`;
}
function setupChartZoom() {
  const vp = $('#chartvp');
  renderZoomCtl();
  $('#zoomctl').onclick = (e) => {
    const a = e.target.closest('[data-z]')?.dataset.z;
    if (!a) return;
    if (a === 'all') { zm.area = false; setZoom(1); }
    else if (a === 'area') { zm.area = !zm.area; if (!zm.area) renderZoomCtl(); }
    else {
      zm.area = false;
      const nz = a === '+' ? ZOOM_STEPS.find((v) => v > zm.z + 0.01) : [...ZOOM_STEPS].reverse().find((v) => v < zm.z - 0.01);
      setZoom(nz ?? zm.z);
    }
    saveZoom(); followCursor();
  };
  let pinch = null;
  const dist = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  const mid = (t) => { const r = vp.getBoundingClientRect(); return [(t[0].clientX + t[1].clientX) / 2 - r.left, (t[0].clientY + t[1].clientY) / 2 - r.top]; };
  vp.addEventListener('touchstart', (e) => {
    zm.touching = true; zm.touchAt = Date.now();
    if (e.touches.length === 2) pinch = { d: dist(e.touches), z: zm.z };
    // 触っていたマスが描き直しで消えると、指を離した合図が枠まで届かない。マス自身にも付けて取りこぼさない
    e.target.addEventListener('touchend', end, { once: true });
    e.target.addEventListener('touchcancel', end, { once: true });
  }, { passive: true });
  vp.addEventListener('touchmove', (e) => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    const [cx, cy] = mid(e.touches);
    zm.area = false;
    setZoom(pinch.z * dist(e.touches) / pinch.d, cx, cy);
  }, { passive: false });
  function end(e) {
    if (pinch && e.touches.length < 2) { pinch = null; saveZoom(); }
    if (!e.touches.length) zm.touching = false;
  }
  vp.addEventListener('touchend', end); vp.addEventListener('touchcancel', end);
  // Macのトラックパッドのピンチ（ctrl＋ホイール）でも
  vp.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const r = vp.getBoundingClientRect();
    zm.area = false;
    setZoom(zm.z * Math.exp(-e.deltaY / 150), e.clientX - r.left, e.clientY - r.top);
    clearTimeout(zm.saveT); zm.saveT = setTimeout(saveZoom, 400);
  }, { passive: false });
}
// 今の場所（音声の出血モードは今の列）が真ん中に来るように、チャートを動かす。指で動かしている間は動かさない
// 出血モードの大きな札（2026-11-15 利用者が選んだ形：チャートの左上の角に「出血を入れる所 / 左上 頬側」）。
// ポケットの数字（td.s に値があるマス）に重なるときは左下へ。左下でも重なるなら、今のエリアの行に重ならない方
function placeBopTag() {
  const el = $('#boptag');
  if (!el) return;
  const bop = voice.on && voice.mode === 'bop' && voice.ctx;
  const blk = !bop && view.name === 'editor' && usePocketBlock() ? pocketBlock() : null; // ポケットの飛び飛びのブロック
  const show = (bop || blk) && view.name === 'editor';
  el.hidden = !show;
  if (!show) return;
  const label = ctxLabel(bop ? voice.ctx : blk), head = bop ? '出血を入れる所' : 'ポケットのブロック';
  if (el.dataset.label !== head + label) { el.innerHTML = `<small>${head}</small>${esc(label)}`; el.dataset.label = head + label; }
  const ch = $('#chart');
  if (!ch) return;
  const hit = (sel) => {
    const r = el.getBoundingClientRect();
    return [...ch.querySelectorAll(sel)].some((c) => {
      if (sel === 'td.s' && !c.textContent.trim()) return false;
      const q = c.getBoundingClientRect();
      return q.right > r.left && q.left < r.right && q.bottom > r.top && q.top < r.bottom;
    });
  };
  el.classList.remove('low');
  if (!hit('td.s')) return;
  el.classList.add('low');
  if (!hit('td.s')) return;
  if (hit('td.ctxrow')) el.classList.remove('low');
}
function followCursor(again) {
  const vp = $('#chartvp'), ch = $('#chart');
  if (!vp || !ch || view.name !== 'editor') return;
  layoutZoom();
  if (zm.touching && Date.now() - (zm.touchAt || 0) < 8000) return; // 指で動かしている間は動かさない（合図を取りこぼしても8秒で戻る）
  const cells = [...ch.querySelectorAll('td.cur, td.ct')];
  if (!cells.length) cells.push(...ch.querySelectorAll('td.ctxrow'));
  if (!cells.length) return;
  const rs = cells.map((c) => { const p = posInChart(c, ch); return p && [p[0], p[1], p[0] + c.offsetWidth, p[1] + c.offsetHeight]; }).filter(Boolean);
  if (!rs.length) return;
  const ux = (Math.min(...rs.map((r) => r[0])) + Math.max(...rs.map((r) => r[2]))) / 2; // 拡大前の位置
  const uy = (Math.min(...rs.map((r) => r[1])) + Math.max(...rs.map((r) => r[3]))) / 2;
  let left = ux * zm.z - vp.clientWidth / 2;
  if (zm.area) { // 今のエリア＝チャートの左半分か右半分。幅いっぱいに
    const tb = ch.querySelector('table'), lab = ch.querySelector('th.lab'), tp = tb && posInChart(tb, ch);
    if (tp) {
      const lw = lab ? lab.offsetWidth : 0, half = (tb.offsetWidth - lw) / 2, x0 = tp[0] + lw;
      const fz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, (vp.clientWidth - 8) / half));
      if (!again && Math.abs(fz - zm.z) > 0.01) { setZoom(fz); followCursor(true); return; }
      left = (x0 + (ux < x0 + half ? 0 : half)) * zm.z - 4;
    }
  }
  vp.scrollTo({ left, top: uy * zm.z - vp.clientHeight / 2, behavior: zm.smooth ? 'smooth' : 'auto' });
}
// 向きを変えたら、その向きの拡大率に
window.addEventListener('resize', () => {
  if (view.name !== 'editor' || !$('#chartvp')) return;
  if (zoomKey() !== zm.key) { loadZoom(); renderZoomCtl(); }
  const s = zm.smooth; zm.smooth = false; followCursor(); layoutZoom(); zm.smooth = s;
});
// 画面全体の拡大（ピンチ・ダブルタップ）を止める。チャートの中のピンチは上で自分で扱う
document.addEventListener('gesturestart', (e) => e.preventDefault());
document.addEventListener('gesturechange', (e) => e.preventDefault());
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });

function touch(redraw = true) {
  ed.exam.updatedAt = Date.now();
  const s = $('#savest');
  if (s) { s.textContent = '保存中…'; s.classList.add('busy'); }
  clearTimeout(ed.saveTimer);
  ed.saveTimer = setTimeout(flushSave, 400);
  if (redraw) refresh();
}
async function flushSave() {
  clearTimeout(ed.saveTimer);
  ed.saveTimer = null;
  if (!ed.exam) return;
  await DB.put('exams', ed.exam);
  const s = $('#savest');
  if (s) { s.textContent = '保存済み'; s.classList.remove('busy'); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && ed.saveTimer) flushSave(); });

// 下の欄（タブ・ボタン）をたたむ：iPhone だけ（app.css の media query の中で効く）
const padFoldSaved = () => { try { return localStorage.getItem('perio-padfold') === '1'; } catch { return false; } };
function setPadFold(on) {
  const edEl = document.querySelector('.editor');
  if (!edEl) return;
  const was = edEl.classList.contains('padfold');
  edEl.classList.toggle('padfold', on);
  try { localStorage.setItem('perio-padfold', on ? '1' : '0'); } catch {}
  if (was !== on) requestAnimationFrame(() => followCursor());
}
function padHTML() {
  const tabs = `<div class="tabs">${edModes().map(([m, l]) => `<button class="tab${ed.mode === m ? ' on' : ''}" data-mode="${m}">${l}</button>`).join('')}<button class="tab padfold" data-fold="1" title="下の欄をたたんで表を大きく">▼ たたむ</button></div>`;
  const T = ed.exam.teeth;
  const nav = (extra = '') => `<button class="tool" data-act="prev">◀ 戻る</button><button class="tool" data-act="next">進む ▶</button><button class="tool" data-act="clear">消去</button>${extra}`;
  let body = '';
  if (ed.mode === 'ppd') {
    const c = ed.seq[ed.cur], th = T[c.t];
    body = `<div class="pad-status">${flashHTML()}${ppdComplete() ? `<span class="ok">✓ ${isBasic(ed.exam) ? '全部の歯' : '全部位'}入力済み</span>` : ''}<span>入力中：<strong>${siteName(c.t, c.k)}</strong></span>
        <span class="tip">${isBasic(ed.exam) ? '基本検査：歯ごとに、いちばん深い所の値を1つ入れます。' : is4(ed.exam) ? '4点法：近心・遠心だけ。中央は飛ばします（押せば入れられます）。' : ''}出血があるときは「出血」→ 数字 の順に押します</span></div>
      <div class="keys n12">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => `<button class="key${n >= 6 ? ' hi6' : n >= 4 ? ' hi4' : ''}${th.ppd[c.k] === n ? ' sel' : ''}" data-num="${n}">${n}</button>`).join('')}</div>
      <div class="keys tools7">
        <button class="tool bopt${th.bop[c.k] ? ' on' : ''}" data-act="bop">● 出血</button>
        <button class="tool pust${th.pus[c.k] ? ' on' : ''}" data-act="pus">▲ 排膿</button>
        ${nav(`<button class="tool" data-act="missing">${toothName(c.t)}を欠損に</button>`)}
        ${fillGroup(ed.bulkVal, 1, 12)}
      </div>`;
  } else if (ed.mode === 'bop') {
    const n = ALL.reduce((a, t) => a + (T[t].missing ? 0 : countSites(ed.exam, T[t]).filter((k) => T[t].bop[k]).length), 0);
    const voiceBop = voice.on && voice.mode === 'bop' && voice.ctx;
    body = `<div class="pad-status">${flashHTML()}${voiceBop
      ? `<span>いま出血 <strong>${n}</strong>${unitOf(ed.exam)}。下の地図を押すと、声で入れる列を切り替えられます</span>`
      : `<span>チャートのポケットの欄を<strong>タップすると出血</strong>が付きます。もう一度タップで外れます</span><span class="tip">いま出血 ${n}${unitOf(ed.exam)}。声で入れるときは上の「🎤 出血」</span>`}
        <button class="tool undo bopclear" data-act="bopclear">出血の記録をすべて消す</button></div>
      ${voice.on && voice.mode === 'bop' && voice.ctx ? areaMapHTML(voice.ctx) : ''}`;
  } else if (ed.mode === 'mob') {
    const t = MOB_SEQ[ed.mob];
    body = `<div class="pad-status">${flashHTML()}<span>入力中：<strong>${toothName(t)} の動揺度</strong></span></div>
      <div class="keys n4">${[0, 1, 2, 3].map((n) => `<button class="key${T[t].mob === n ? ' sel' : ''}" data-num="${n}">${n}</button>`).join('')}</div>
      <div class="keys tools">${nav(`<button class="tool" data-act="missing">${toothName(t)}を欠損に</button>`)}${fillGroup(ed.mobBulk, 0, 3)}</div>`;
  } else if (ed.mode === 'fur') {
    const c = FURC_SEQ[ed.fur];
    if (T[c.t].missing) {
      body = `<div class="pad-status">${flashHTML()}<span>大臼歯がすべて欠損のため、分岐部の入力はありません</span></div>`;
    } else {
      const v = T[c.t].fur[c.f];
      body = `<div class="pad-status">${flashHTML()}<span>入力中：<strong>${toothName(c.t)}　${FURC_NAME[c.f]}の分岐部</strong></span><span class="tip">Lindhe分類（Ⅰ〜Ⅲ度）。病変がなければ「なし」</span></div>
        <div class="keys n4">${[[0, 'なし'], [1, 'Ⅰ度'], [2, 'Ⅱ度'], [3, 'Ⅲ度']].map(([n, l]) => `<button class="key${(v || 0) === n && v != null ? ' sel' : ''}" data-num="${n}">${l}</button>`).join('')}</div>
        <div class="keys tools">${nav()}</div>`;
    }
  } else if (ed.mode === 'pcr') {
    // まとめて：① 面を選ぶ → ② 範囲を押すと、その範囲に付く（全部付いていれば外れる）。2026-12-12 利用者の選択（案2-B）
    const fb = (v, l, area) => `<button class="tool${faceOn(v) ? ' on' : ''}" data-face="${v}" style="grid-area:${area}">${l}</button>`;
    const rb = (v, area) => `<button class="tool rng" data-range="${v}" style="grid-area:${area}">${PL_RANGES.find(([k]) => k === v)[1]}</button>`;
    body = `<div class="pad-status">${flashHTML()}<span>まとめて：<strong>① 面を選ぶ → ② 押す・なぞると付く</strong></span>
        <span class="tip">かたまりやチャートのプラークの段をなぞると、その場で付きます（前歯＝1〜3、臼歯＝4〜8）。付いている所からは外れます</span></div>
      <div class="plgrid${ed.plFaces.size ? '' : ' nofc'}">
        <span class="blab" style="grid-area:lf">①面</span>
        ${fb('md', '近遠心', 'md')}${fb('m', '近心', 'm')}${fb('d', '遠心', 'd')}${fb('b', '頬側', 'b')}${fb('l', '舌側', 'l')}
        <span class="blab" style="grid-area:lr">②範囲</span>
        ${plCrossHTML()}${rb('all', 'al')}
      </div>
      <div class="plfoot">
        ${plPcrHTML()}
        <button class="tool" data-act="pcrclear">すべて消す</button>
      </div>`;
  }
  return tabs + body;
}

// プラークの範囲ボタン（歯列の位置どおり：上段 右上・左上・全顎、下段 右下・左下）
// 面のボタンの「選んでいる」表示。近遠心は近心と遠心の両方を選んでいるとき
const faceOn = (v) => (v === 'md' ? ed.plFaces.has('m') && ed.plFaces.has('d') : v === 'm' ? ed.plFaces.has('m') && !ed.plFaces.has('d') : v === 'd' ? ed.plFaces.has('d') && !ed.plFaces.has('m') : ed.plFaces.has(v));
const plTeeth = (r) => ALL.filter((t) => r === 'all' || (r === 'U' ? isUpper(t) : r === 'L' ? !isUpper(t) : String(quad(t)) === r));
// 引き継ぎ中の印（出血・排膿・プラーク）は、1回目のタップで「確定」、2回目から付け外し
function tapFlag(type, t, k, holder) {
  if (isCarried(ed.exam, type, t, k)) unCarry(ed.exam, type, t, k);
  else holder[k] = !holder[k];
}
// 8つの列を歯列の並び（チャートと同じ向き）で並べる
function areaMapHTML(ctx) {
  const cell = (q, side) => {
    const on = ctx.q === q && ctx.side === side;
    const lab = side === 'b' ? '頬側' : q <= 2 ? '口蓋側' : '舌側';
    return `<button class="area${on ? ' on' : ''}" data-area="${q}${side}">${QNAME[q]} ${lab}</button>`;
  };
  if (isBasic(ed.exam)) {
    const qb = (q) => `<button class="area${ctx.q === q ? ' on' : ''}" data-area="${q}${ctx.side}">${QNAME[q]}</button>`;
    return `<div class="areamap"><div class="ablock"><div class="ajaw">上顎</div><div class="agrid">${qb(1)}${qb(2)}</div></div><div class="ablock"><div class="ajaw">下顎</div><div class="agrid">${qb(4)}${qb(3)}</div></div></div>`;
  }
  return `<div class="areamap">
    <div class="ablock"><div class="ajaw">上顎</div><div class="agrid">${cell(1, 'b')}${cell(2, 'b')}${cell(1, 'l')}${cell(2, 'l')}</div></div>
    <div class="ablock"><div class="ajaw">下顎</div><div class="agrid">${cell(4, 'l')}${cell(3, 'l')}${cell(4, 'b')}${cell(3, 'b')}</div></div>
  </div>`;
}
function flashHTML() {
  if (!ed.flash) return '';
  return `<span class="flash">${ed.flash}</span>${ed.undo ? '<button class="tool undo" data-act="undo">↶ 取り消す</button>' : ''}`;
}
function fillGroup(v, min, max) {
  return `<div class="fillgrp">
    <button class="tool step" data-act="bulkdown" ${v <= min ? 'disabled' : ''}>－</button>
    <button class="tool fill" data-act="fill">空欄を全部<b>${v}</b>に</button>
    <button class="tool step" data-act="bulkup" ${v >= max ? 'disabled' : ''}>＋</button>
  </div>`;
}
function fillEmptyMob() {
  const T = ed.exam.teeth;
  const filled = MOB_SEQ.filter((t) => !T[t].missing && T[t].mob == null);
  if (!filled.length) { ed.flash = '空欄はありません'; return; }
  for (const t of filled) T[t].mob = ed.mobBulk;
  ed.undo = { kind: 'mob', filled };
  ed.flash = `空欄 ${filled.length}歯に${ed.mobBulk}を入れました。動揺のある歯をタップして直してください`;
}
function fillEmptyPPD() {
  const T = ed.exam.teeth, filled = [];
  for (const s of ed.seq) {
    const th = T[s.t];
    if (!s.opt && !th.missing && th.ppd[s.k] == null) { th.ppd[s.k] = ed.bulkVal; filled.push(s); }
  }
  if (!filled.length) { ed.flash = '空欄はありません'; return; }
  ed.undo = { kind: 'ppd', filled };
  ed.flash = `空欄 ${filled.length}${unitOf(ed.exam)}に${ed.bulkVal}を入れました。深い所をタップして直してください`;
}
// ② 範囲：十字に8つのかたまり（右上臼歯・右上前歯｜左上前歯・左上臼歯／右下臼歯・右下前歯｜左下前歯・左下臼歯。前歯＝1〜3、臼歯＝4〜8。2026-12-13 利用者の案）
// 押す＝そのかたまり、なぞる＝通ったかたまり全部。指を離すと付く
const PL_SEGS = [['1p', '1a', '2a', '2p'], ['4p', '4a', '3a', '3p']];
const segTeeth = (sg) => { const q = +sg[0], ns = sg[1] === 'a' ? [1, 2, 3] : [4, 5, 6, 7, 8]; return ns.map((n) => q * 10 + n); };
const segName = (sg) => `${QNAME[sg[0]]}${sg[1] === 'a' ? '前歯' : '臼歯'}`;
// プラークの欄の右下に今の PCR を枠なしの文字で出す（表示だけ。付着なしのボタンは廃止。2026-12-13 利用者の指定）
function plPcrHTML() {
  const st = calcStats(ed.exam);
  return st.pcr == null ? '' : `<span class="plpcr">PCR <b>${fmtPct(st.pcr)}</b></span>`;
}
function plCrossHTML() {
  const seg = (sg) => {
    const right = sg[0] === '1' || sg[0] === '4', up = sg[0] === '1' || sg[0] === '2', ant = sg[1] === 'a';
    return `<i data-pls="${sg}" class="${ant ? 'ant' : 'post'} ${up ? 'up' : 'lo'} ${right ? 'rt' : 'lt'}"><span>${ant ? '前歯' : '臼歯'}</span></i>`;
  };
  // 見出しは外に：上あごは上、下あごは下、患者の右は画面の左、左は画面の右（2026-12-13 利用者の選択：案E）
  const head = '<em class="ax" style="grid-area:1/1/2/-1">上</em><em class="ay" style="grid-area:2/1/4/2">右</em><em class="ay" style="grid-area:2/7/4/8">左</em><em class="ax" style="grid-area:4/1/5/-1">下</em>';
  return `<div class="plcross" id="plcross" style="grid-area:cx">${head}${PL_SEGS.map((row) => `${seg(row[0])}${seg(row[1])}<span class="mid"></span>${seg(row[2])}${seg(row[3])}`).join('')}</div>`;
}
// 選んだ歯の呼び方：ブロック・あご・全顎と同じならその名前、1本なら歯の名前、ほかは本数
function plRangeName(teeth) {
  const T = ed.exam.teeth, key = (xs) => xs.filter((t) => !T[t].missing).sort().join(',');
  const k = key(teeth), hit = PL_RANGES.find(([v]) => key(plTeeth(v)) === k);
  const sg = PL_SEGS.flat().find((x) => key(segTeeth(x)) === k);
  return hit ? hit[1] : sg ? segName(sg) : teeth.length === 1 ? toothName(teeth[0]) : `選んだ${teeth.length}歯`;
}
function bindPlCross() {
  const box = $('#plcross');
  if (!box) return;
  const at = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-pls]');
  const add = (el) => {
    if (!el || !box.contains(el) || !plp) return;
    el.classList.add('sel');
    if (plPaint(segTeeth(el.dataset.pls))) plLive();
  };
  box.onpointerdown = (e) => {
    e.preventDefault();
    if (!ed.plFaces.size) { ed.flash = '先に ①面 を選んでください'; refresh(); return; }
    plPaintStart('seg');
    try { box.setPointerCapture(e.pointerId); } catch { /* なし */ }
    add(at(e));
  };
  box.onpointermove = (e) => { if (plp && plp.src === 'seg') add(at(e)); };
  box.onpointerup = box.onpointercancel = () => { if (plp && plp.src === 'seg') plPaintEnd(); };
}
// なぞるとその場で付ける・外す（2026-12-13 利用者の依頼）。付けるか外すかは最初に触った所で決める（そこに選んだ面が全部付いていれば外す）。取り消しはなぞり1回分まとめて
let plp = null;
function plPaintStart(src) { plp = { src, on: null, before: new Map(), done: new Set(), pcrNone: plaqueNone(ed.exam), carryPl: { ...((ed.exam.carry || {}).pl || {}) } }; }
function plPaint(list) {
  const T = ed.exam.teeth;
  const teeth = list.filter((t) => !T[t].missing && !plp.done.has(t));
  if (!teeth.length) return false;
  if (plp.on == null) plp.on = !teeth.every((t) => [...ed.plFaces].every((f) => T[t].pl[f] && !isCarried(ed.exam, 'pl', t, f)));
  for (const t of teeth) {
    plp.done.add(t); plp.before.set(t, { ...T[t].pl });
    for (const f of ed.plFaces) { T[t].pl[f] = plp.on; unCarry(ed.exam, 'pl', t, f); }
  }
  if (plp.on) ed.exam.pcrNone = false;
  return true;
}
function plLive() { // チャート・集計・PCR の文字だけ描き直す
  touch(false); drawChart(); paintMarks();
  const p = $('#pad .plpcr'), h = plPcrHTML();
  if (p) p.outerHTML = h; else if (h) $('#pad .plfoot')?.insertAdjacentHTML('afterbegin', h);
}
function plPaintEnd() {
  const p = plp; plp = null;
  if (!p) return;
  if (!p.done.size) return refresh();
  ed.undo = { kind: 'pl', before: [...p.before], pcrNone: p.pcrNone, carryPl: p.carryPl };
  const faces = PL_FACES.filter(([v]) => ed.plFaces.has(v)).map(([, l]) => l).join('・');
  ed.flash = `${plRangeName([...p.done])}の${faces}を${p.on ? '付けました' : '外しました'}（${p.done.size}歯）`;
  touch();
}
// チャートのプラークの段をなぞる（①面を選んでいるときだけ）
function setupPlChartPaint() {
  const ch = $('#chart');
  const toothAt = (e) => {
    const el = document.elementsFromPoint(e.clientX, e.clientY).find((x) => x.closest('#chart td.pcr')); // 拡大のボタンの下を通っても拾う
    const td = el && el.closest('#chart td.pcr');
    const p = td && (el.closest('[data-t]') || td.querySelector('[data-t]'));
    return p ? Number(p.dataset.t) : null;
  };
  const go = (e) => { const t = toothAt(e); if (t != null && plPaint([t])) plLive(); };
  ch.addEventListener('pointerdown', (e) => {
    if (ed.mode !== 'pcr' || !ed.plFaces.size || !e.target.closest('td.pcr') || plp) return;
    e.preventDefault();
    plPaintStart('chart');
    try { ch.setPointerCapture(e.pointerId); } catch { /* なし */ }
    go(e);
  });
  ch.addEventListener('pointermove', (e) => { if (plp && plp.src === 'chart') go(e); });
  const end = () => { if (plp && plp.src === 'chart') plPaintEnd(); };
  ch.addEventListener('pointerup', end);
  ch.addEventListener('pointercancel', end);
}
// on が null なら：選んだ面がその範囲に全部付いて（確定して）いれば外し、そうでなければ付ける。list があればその歯（十字で選んだ歯）
function applyPlaque(on, list) {
  const T = ed.exam.teeth;
  const teeth = (list || plTeeth(ed.plRange)).filter((t) => !T[t].missing);
  if (on == null) on = !teeth.every((t) => [...ed.plFaces].every((f) => T[t].pl[f] && !isCarried(ed.exam, 'pl', t, f)));
  const before = teeth.map((t) => [t, { ...T[t].pl }]);
  const carryPl = { ...((ed.exam.carry || {}).pl || {}) };
  for (const t of teeth) for (const f of ed.plFaces) { T[t].pl[f] = on; unCarry(ed.exam, 'pl', t, f); }
  ed.undo = { kind: 'pl', before, pcrNone: plaqueNone(ed.exam), carryPl };
  if (on) ed.exam.pcrNone = false;
  const range = list ? plRangeName(teeth) : PL_RANGES.find(([v]) => v === ed.plRange)[1];
  const faces = PL_FACES.filter(([v]) => ed.plFaces.has(v)).map(([, l]) => l).join('・');
  ed.flash = `${range}の${faces}を${on ? '付けました' : '外しました'}（${teeth.length}歯）`;
}
function undoBulk(u) {
  const T = ed.exam.teeth;
  if (u.kind === 'ppd') for (const s of u.filled) delete T[s.t].ppd[s.k];
  if (u.kind === 'mob') for (const t of u.filled) T[t].mob = null;
  if (u.kind === 'bopclear') { for (const [t, b] of u.before) T[t].bop = b; ed.flash = '出血の記録を元に戻しました'; return; }
  if (u.kind === 'voice') { undoVoiceOps(u.ops); if (voice.hist[voice.hist.length - 1] === u.ops) voice.hist.pop(); ed.flash = '音声の入力を取り消しました'; return; }
  if (u.kind === 'miss') { T[u.t].missing = false; ed.flash = `${toothName(u.t)}の欠損を取り消しました`; return; }
  if (u.kind === 'unmiss') { markMissing(u.t); ed.flash = `${toothName(u.t)}を欠損に戻しました`; return; }
  if (u.kind === 'pl') {
    for (const [t, pl] of u.before) T[t].pl = pl;
    ed.exam.pcrNone = u.pcrNone;
    if (u.carryPl && ed.exam.carry) ed.exam.carry.pl = u.carryPl;
  }
  ed.flash = '一括入力を取り消しました';
}

function markMissing(t) {
  ed.exam.teeth[t].missing = true;
  for (const key of ['cur', 'mob', 'fur']) {
    const [list, toothOf] = key === 'cur' ? [ed.seq, (s) => s.t] : key === 'mob' ? [MOB_SEQ, (x) => x] : [FURC_SEQ, (s) => s.t];
    if (toothOf(list[ed[key]]) !== t) continue;
    let j = nextOpen(list, ed[key], 1, toothOf);
    if (j === ed[key]) j = nextOpen(list, ed[key], -1, toothOf);
    ed[key] = j;
  }
}

function onPadTap(e) {
  const b = e.target.closest('button');
  if (!b || b.disabled) return;
  const T = ed.exam.teeth;
  const undo = ed.undo;
  ed.undo = null;
  if (b.dataset.act === 'undo' && undo) { undoBulk(undo); return touch(); }
  if (b.dataset.fold) { ed.undo = undo; return setPadFold(true); }
  if (b.dataset.mode) { ed.mode = b.dataset.mode; return refresh(); }
  const num = b.dataset.num !== undefined ? Number(b.dataset.num) : null;
  const act = b.dataset.act;

  if (ed.mode === 'ppd') {
    const c = ed.seq[ed.cur], th = T[c.t];
    if (num !== null) { th.ppd[c.k] = num; unCarry(ed.exam, 'ppd', c.t, c.k); voice.lastSite = c; ed.cur = stepPPD(1); }
    else if (act === 'bop') tapFlag('bop', c.t, c.k, th.bop);
    else if (act === 'pus') tapFlag('pus', c.t, c.k, th.pus);
    else if (act === 'prev') { ed.cur = stepPPD(-1); return refresh(); }
    else if (act === 'next') { ed.cur = stepPPD(1); return refresh(); }
    else if (act === 'bulkdown' || act === 'bulkup') { ed.bulkVal = Math.min(12, Math.max(1, ed.bulkVal + (act === 'bulkup' ? 1 : -1))); return refresh(); }
    else if (act === 'clear') {
      delete th.ppd[c.k]; delete th.bop[c.k]; delete th.pus[c.k];
      for (const ty of ['ppd', 'bop', 'pus']) unCarry(ed.exam, ty, c.t, c.k);
    }
    else if (act === 'missing') { markMissing(c.t); ed.flash = `${toothName(c.t)}を欠損にしました`; ed.undo = { kind: 'miss', t: c.t }; }
    else if (act === 'fill') { fillEmptyPPD(); ed.cur = firstEmpty(ed.seq, (s) => s.t, (s) => T[s.t].ppd[s.k] == null); }
    else return;
    return touch();
  }
  if (ed.mode === 'bop') {
    if (b.dataset.area) {
      voice.ctx = { q: Number(b.dataset.area[0]), side: b.dataset.area[1] };
      voiceMsg(`${ctxLabel(voice.ctx)} に切り替えました`);
      return refresh();
    }
    if (act !== 'bopclear') return;
    const before = ALL.map((t) => [t, { ...T[t].bop }]);
    for (const t of ALL) { T[t].bop = {}; for (const k of storedSites(ed.exam)) unCarry(ed.exam, 'bop', t, k); }
    ed.undo = { kind: 'bopclear', before };
    ed.flash = '出血の記録をすべて消しました';
    return touch();
  }
  if (ed.mode === 'mob') {
    const t = MOB_SEQ[ed.mob];
    if (num !== null) { T[t].mob = num; unCarry(ed.exam, 'mob', t); ed.mob = stepMob(1); }
    else if (act === 'prev') { ed.mob = stepMob(-1); return refresh(); }
    else if (act === 'next') { ed.mob = stepMob(1); return refresh(); }
    else if (act === 'clear') { T[t].mob = null; unCarry(ed.exam, 'mob', t); }
    else if (act === 'missing') { markMissing(t); ed.flash = `${toothName(t)}を欠損にしました`; ed.undo = { kind: 'miss', t }; }
    else if (act === 'bulkdown' || act === 'bulkup') { ed.mobBulk = Math.min(3, Math.max(0, ed.mobBulk + (act === 'bulkup' ? 1 : -1))); return refresh(); }
    else if (act === 'fill') { fillEmptyMob(); ed.mob = firstEmpty(MOB_SEQ, (x) => x, (x) => T[x].mob == null); }
    else return;
    return touch();
  }
  if (ed.mode === 'fur') {
    const c = FURC_SEQ[ed.fur];
    if (num !== null) { T[c.t].fur[c.f] = num; unCarry(ed.exam, 'fur', c.t, c.f); ed.fur = stepFur(1); }
    else if (act === 'prev') { ed.fur = stepFur(-1); return refresh(); }
    else if (act === 'next') { ed.fur = stepFur(1); return refresh(); }
    else if (act === 'clear') { delete T[c.t].fur[c.f]; unCarry(ed.exam, 'fur', c.t, c.f); }
    else return;
    return touch();
  }
  if (ed.mode === 'pcr') {
    if (b.dataset.face) {
      const f = b.dataset.face;
      if (f === 'md') { const on = faceOn('md'); for (const x of ['m', 'd']) if (on) ed.plFaces.delete(x); else ed.plFaces.add(x); }
      else if (f === 'm' || f === 'd') { const o = f === 'm' ? 'd' : 'm'; if (faceOn(f)) ed.plFaces.delete(f); else { ed.plFaces.add(f); ed.plFaces.delete(o); } } // 近心・遠心は片方だけ（両方は近遠心）
      else if (ed.plFaces.has(f)) ed.plFaces.delete(f); else ed.plFaces.add(f);
      return refresh();
    }
    if (b.dataset.range) {
      if (!ed.plFaces.size) { ed.flash = '先に ①面 を選んでください'; return refresh(); }
      ed.plRange = b.dataset.range;
      applyPlaque(null);
    }
    else if (act === 'pcrclear') {
      ed.undo = { kind: 'pl', before: ALL.map((t) => [t, { ...T[t].pl }]), pcrNone: plaqueNone(ed.exam), carryPl: { ...((ed.exam.carry || {}).pl || {}) } };
      for (const t of ALL) T[t].pl = {};
      if (ed.exam.carry) ed.exam.carry.pl = {};
      ed.exam.pcrNone = false;
      ed.flash = 'プラークの記録をすべて消しました';
    } else return;
    return touch();
  }
}

function onChartTap(e) {
  const T = ed.exam.teeth;
  if (ed.mode === 'pcr' && ed.plFaces.size && e.target.closest('td.pcr')) return; // 面を選んでいるときはなぞりで付けた（押した三角だけの切り替えはしない）
  ed.undo = null;
  const surf = e.target.closest('[data-surf]');
  if (surf) {
    const t = Number(surf.dataset.t), s = surf.dataset.surf;
    tapFlag('pl', t, s, T[t].pl);
    ed.exam.pcrNone = false;
    ed.mode = 'pcr';
    return touch();
  }
  const cell = e.target.closest('[data-k]');
  if (cell) {
    const t = Number(cell.dataset.t), k = cell.dataset.k;
    if (ed.mode === 'bop') {
      tapFlag('bop', t, k, T[t].bop); return touch();
    }
    // 押して選んだ歯は、声の「近心 4」「4 4 4」の行き先になる（飛び飛びモードでも数字だけで入る）
    voice.lastSite = null; voice.specTooth = { t, side: k[0], at: Date.now(), kind: 'tap' }; voice.pendingSpec = null; voice.toothSel = null;
    ed.mode = 'ppd';
    const i = ed.seq.findIndex((s) => s.t === t && s.k === k);
    if (i >= 0) { ed.cur = i; voice.endedSite = null; }
    if (voice.on && voice.mode === 'ppd' && i >= 0 && guideOn('tooth')) guide([{ text: siteSpeech(ed.seq[i]) }]);
    return refresh();
  }
  const fcell = e.target.closest('[data-f]');
  if (fcell) {
    const t = Number(fcell.dataset.t), f = fcell.dataset.f;
    ed.mode = 'fur';
    ed.fur = FURC_SEQ.findIndex((s) => s.t === t && s.f === f);
    return refresh();
  }
  const mob = e.target.closest('[data-mob]');
  if (mob) { ed.mode = 'mob'; ed.mob = MOB_SEQ.indexOf(Number(mob.dataset.mob)); return refresh(); }
  const num = e.target.closest('[data-tooth]');
  if (num) {
    const t = Number(num.dataset.tooth), th = T[t];
    if (th.missing) {
      th.missing = false;
      ed.undo = { kind: 'unmiss', t };
      ed.flash = `${toothName(t)}の欠損を解除しました`;
      return touch();
    }
    if (ed.mode === 'pcr') {
      const all = PL.every((s) => th.pl[s]);
      for (const s of PL) { th.pl[s] = !all; unCarry(ed.exam, 'pl', t, s); }
      ed.exam.pcrNone = false;
      return touch();
    }
    if (ed.mode === 'mob') { ed.mob = MOB_SEQ.indexOf(t); return refresh(); }
    if (ed.mode === 'fur' && isMolar(t)) { ed.fur = FURC_SEQ.findIndex((s) => s.t === t); return refresh(); }
    ed.mode = 'ppd';
    const i = ed.seq.findIndex((s) => s.t === t);
    if (i >= 0) ed.cur = i;
    return refresh();
  }
}

/* ================= 音声入力（ポケット） ================= */
// Safari／Chrome の音声認識を使う。ホーム画面に追加したアプリでも使える（2026-11-12 iPhone で確認。以前の iOS では使えなかった）
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const voice = { mode: 'ppd', ctx: null, rec: null, on: false, lastSite: null, endedSite: null, hist: [], interim: '', msg: '', prov: null, timer: null, log: [], cue: null };
const VOICE_EARLY_MS = 250; // 話している途中でも、この時間言葉が止まったら仮に入力する
const VOICE_EARLY_BOP_MS = 150; // 出血モードは歯の番号と部位だけなので、もっと早く印を付ける

// ---- 速さの工夫：確定を待たずに仮入力し、確定した文が違えば入れ直す ----
const sameSpeech = (a, b) => { const n = (t) => t.replace(/[\s、。,.!?！？]/g, ''); return n(a) === n(b); };
// 認識結果の束を処理する。途中結果は複数に分かれて届くことがあるので、つなげて1つの文として扱う
// 比べるための正規化：空白・句読点を除き、漢数字を数字にそろえる
const normSpeech = (t) => t.normalize('NFKC').replace(/[\s、。,.!?！？]/g, '').replace(/[〇零一二三四五六七八九]/g, (c) => KD[c]);
// 区切って確定した部分（voice.consumed）を、届いた文の頭から取り除く。iPadは同じ文に言葉を足していくため。
// 頭が一致しない（前の部分を書き換えた）ときは null
function stripConsumed(text) {
  const c = voice.consumed;
  if (!c) return text;
  const n = normSpeech(text);
  if (!n.startsWith(c)) return null;
  let k = 0, i = 0;
  while (i < text.length && k < c.length) { k += normSpeech(text[i]).length; i++; }
  return text.slice(i);
}
function onVoiceResults(items) {
  // フットスイッチで取り消した文・乱れて捨てた文は、聞き取りが止まる（onend）まで何も扱わない
  if (voice.discard) { voice.interim = ''; renderVoice(); return; }
  let interim = '', fin = false;
  for (const it of items) {
    if (it.isFinal) {
      let t = stripConsumed(it.text);
      if (t == null) t = rollbackSession(it.text);
      voice.consumed = ''; voice.session = null; // 確定した文は閉じる。次の文は新しく始まる
      if (t != null && t.trim()) voiceFinal(t);
      fin = true;
    } else interim += it.text;
  }
  if (interim) {
    let t = stripConsumed(interim);
    if (t == null) t = rollbackSession(interim);
    interim = t == null ? '' : t;
  }
  voice.interim = interim;
  if (interim.trim()) { diag().ev++; voiceInterim(interim); }
  // 黙ったら区切る：聞き取った文字が変わらないまま一定時間たったら、その文を確定させる
  if (fin || !sameSpeech(voice.heard || '', interim)) { voice.heard = interim; armSilence(); }
  renderVoice();
}
// 1つの文（発話）のあいだの様子。聞き取りの記録に残し、仮入力が出なかった原因を確かめられるようにする
const diag = () => (voice.diag ||= { ev: 0, chg: 0, prov: 0, nul: 0, why: '' });
function diagText(d, cut) {
  if (!d) return cut ? `区切り：${cut}` : '';
  return `途中の聞き取り${d.ev}回（変化${d.chg}）・仮入力${d.prov}回${d.nul ? `（入れず${d.nul}回：${d.why}）` : ''}・区切り：${cut || 'iPadが確定'}`;
}
const silenceSec = () => (settings.cutSilence == null ? 1 : settings.cutSilence);
function armSilence() {
  clearTimeout(voice.silTimer);
  const sec = silenceSec();
  if (!sec || !voice.on) return;
  voice.silTimer = setTimeout(() => {
    if (voice.on && guiding && !voice.paused) { armSilence(); return; } // 音の案内の最中：終わってから区切る
    if (!voice.on || voice.paused || guiding || !(voice.prov || (voice.interim || '').trim())) return;
    cutRec(`${sec}秒の間`);
  }, sec * 1000);
}
function undoProv() {
  const p = voice.prov;
  voice.prov = null;
  if (!p) return;
  if (p.ops && p.ops.length) {
    for (const o of p.ops) voice.marks?.delete(`${o.t}:${o.k}`);
    undoVoiceOps(p.ops);
    const i = voice.hist.indexOf(p.ops);
    if (i >= 0) voice.hist.splice(i, 1);
  }
  ed.cur = p.cur; voice.lastSite = p.lastSite; voice.endedSite = p.endedSite; voice.toothSel = p.toothSel || null;
  voice.specTooth = p.specTooth; voice.bopTooth = p.bopTooth; voice.bopLast = p.bopLast;
  if ('pendingSpec' in p) voice.pendingSpec = p.pendingSpec;
  if (p.ctx) voice.ctx = { ...p.ctx };
  if ('pblock' in p) voice.pblock = p.pblock;
}
function voiceInterim(text) {
  if (voice.discard) return; // フットスイッチで取り消した文の続き
  if (voice.prov && sameSpeech(voice.prov.text, text)) return;
  // 同じ文字の途中結果が続けて届いても、待ち時間をやり直さない（やり直すと、いつまでも仮入力されないことがある）
  if (voice.timer && sameSpeech(voice.pend || '', text)) return;
  diag().chg++;
  voice.pend = text;
  clearTimeout(voice.timer);
  voice.timer = setTimeout(() => {
    voice.timer = null;
    const fresh = !voice.prov;
    undoProv();
    if (fresh) voice.cue = ed.cur; // 話し始め。ここから進んだぶんを合図する
    const before = { cur: ed.cur, toothSel: voice.toothSel, lastSite: voice.lastSite, endedSite: voice.endedSite, ctx: voice.ctx ? { ...voice.ctx } : null, pblock: voice.pblock || null,
      specTooth: voice.specTooth, bopTooth: voice.bopTooth, bopLast: voice.bopLast, pendingSpec: voice.pendingSpec }; // 仮入力を戻すときに、言葉の続きの記憶も戻す
    voice.junkCut = false; voice.specCut = false;
    const ops = handleSpeech(text, true);
    markVoiceOps(ops);
    if (ops) { voice.prov = { text, ops, ...before, guide: voice.lastGuide }; diag().prov++; } else {
      const d = diag(), tk = tokenizeSpeech(text);
      d.nul++;
      d.why = !tk.length ? '数字や言葉が読めない' : CMD_RE.test(text) ? '今どこ等' : tk.some((t) => ['undo', 'prev', 'next', 'stop'].includes(t.type)) ? '操作の言葉（次・戻る・取り消し等）' : 'その他';
    }
    // 読めない言葉で止まったときも、ここで文を確定させる。続けて言い直すと同じ文の後ろにつながり、何度言っても同じ所で止まるため
    if (voice.mode === 'bop') bopCue(ops); // 出血：歯が入ったらポッ、エリアが変わったらチャイム
    const area = ppdCue() === 'area';
    if (area || voice.junkCut || voice.specCut) cutRec(area ? 'エリアの区切り' : voice.junkCut ? '聞き取れない言葉' : '部位指定');
  }, voice.mode === 'bop' ? VOICE_EARLY_BOP_MS : VOICE_EARLY_MS);
}
function holdNum(text, ops) {
  if (voice.mode === 'ppd' && !(ops || []).length && /^\s*[1-8１-８一二三四五六七八]\s*$/.test(text) && /聞き取れません/.test(voice.lastResult || '')) voice.numHold = { n: text.trim(), at: Date.now() };
}
function voiceFinal(text) {
  clearTimeout(voice.timer); voice.timer = null;
  if (voice.discard) { voice.discard = false; voice.interim = ''; voice.ngNext = false; return; } // フットスイッチで取り消した文
  // iPhone は「5番 近心」を「5」と「番禁」に切って届けることがある：数字だけで断ったあと3秒以内に「番…」が来たら、つなげて読む（2026-12-27）
  const hold = voice.numHold; voice.numHold = null;
  if (hold && Date.now() - hold.at < 3000 && /^\s*[番板]/.test(text.normalize('NFKC'))) { text = hold.n + text.trim(); undoProv(); }
  const startIdx = voice.prov ? voice.prov.cur : ed.cur; // 話し始めたときのカーソル
  if (voice.prov && sameSpeech(voice.prov.text, text) && !CMD_RE.test(text)) { // 仮入力のまま確定
    const g = voice.prov.guide, quiet = /秒の間/.test(voice.cutReason || '');
    const pops = voice.prov.ops, gg = quiet ? quietGuide(g) : g;
    voice.prov = null; voice.cue = null; voice.bopPopN = 0; holdNum(text, pops); addVoiceLog(text, startIdx, pops, gg); guide(gg); return;
  }
  if (!voice.prov) voice.cue = ed.cur;
  undoProv(); // 仮入力と違う文で確定したら、仮入力を戻してから入れ直す
  voice.lastOps = handleSpeech(text);
  holdNum(text, voice.lastOps);
  markVoiceOps(voice.lastOps);
  ppdCue();
  voice.cue = null;
  const quiet = /秒の間/.test(voice.cutReason || '');
  if (voice.mode === 'bop') bopCue(voice.lastOps);
  voice.bopPopN = 0;
  const gg = quiet ? quietGuide(voice.lastGuide) : voice.lastGuide;
  addVoiceLog(text, startIdx, voice.lastOps, gg);
  guide(gg);
}
// 黙って区切ったときの案内：言葉の案内（「5番」など）は省き、音と警告・区切りの案内だけ残す。毎回の案内で聞き取りが止まらないように
// 歯を選んだ・場所を言って入れたときの返事（reply）は省かない（2026-11-15：黙って区切られると「右上6」「近心 3」の声が出ていなかった）
const quietGuide = (items) => (items || []).filter((g) => g.reply || g.tone === 'buzz' || g.tone === 'chime' || g.tone === 'pop' || /次、|取り消しました/.test(g.text || ''));
const VOICE_LOG_MAX = 2000;
// 分析用に、その時の検査・入れ方・端末・設定・アプリの返事・話したあとの場所も残す（患者の名前は残さない）
const deviceName = () => { const u = navigator.userAgent || ''; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) || (/Macintosh/.test(u) && navigator.maxTouchPoints > 1) ? 'iPad' : /Android/.test(u) ? 'Android' : 'パソコン'; };
const guideSaid = (items) => {
  if (!settings.guide.enabled || voice.muted) return '（案内オフ）';
  if (!guideVol()) return '（音量0%）';
  const TONE = { pop: 'ポッ', chime: 'チャイム', buzz: 'ブー', chk: 'ピピッ', ok: 'ピッ' };
  return (items || []).filter((x) => x && (x.tone || x.text)).map((x) => (x.text ? `「${x.text}」` : TONE[x.tone] || x.tone)).join(' ');
};
const opLabel = (o) => (o.k == null || o.k === 'x' ? toothName(o.t) : siteName(o.t, o.k).replace('　', ' '));
const opVal = (field, v) => (field === 'ppd' || field === 'mob' ? (v == null ? 'なし' : String(v)) : v ? 'あり' : 'なし');
const FIELD_JA = { ppd: '', bop: '出血', pus: '排膿', mob: '動揺度' };
function addVoiceLog(text, startIdx, ops, said) {
  const s = ed.seq[startIdx], ex = ed.exam || {};
  const info = diagText(voice.diag, voice.cutReason);
  voice.diag = null; voice.cutReason = ''; voice.pend = '';
  const e = ed.seq[ed.cur], sel = voice.toothSel, id = uid();
  const dupOps = (ops || []).filter(isDupOp);
  const dupNote = dupOps.length ? `（すでに入っていた：${[...new Set(dupOps.map((o) => shortSite(o)))].join('・')}）` : '';
  pushRecent(ops);
  voice.log.unshift({ id, time: new Date().toLocaleString('ja-JP'), start: s ? siteName(s.t, s.k) : '', raw: text, result: (voice.lastResult || '') + dupNote, ok: voice.ngNext ? false : null, correct: '', info,
    exam: String(ex.id || '').replace(/-/g, '').slice(0, 6), date: ex.date || '', kind: isBasic(ex) ? '基本' : is4(ex) ? '精密4点' : '精密', mode: voice.mode === 'bop' ? '出血' : voice.mode === 'mob' ? '動揺' : 'ポケット',
    how: voice.mode !== 'ppd' || isBasic(ex) ? '' : isJump() ? '飛び飛び' : '順に',
    end: sel ? `${toothName(sel.t)}${sel.side ? ' ' + sideName(sel.t, sel.side) : ''}（歯だけ選択）` : e ? siteName(e.t, e.k) : '',
    said: guideSaid(said), dev: `${deviceName()}・${innerWidth > innerHeight ? '横' : '縦'}`,
    set: `区切り${silenceSec() ? silenceSec() + '秒' : 'しない'}・返し方${replyMode()}・音量${Math.round(guideVol() * 100)}%` });
  voice.ngNext = false; voice.chkSeen = null; voice.dupSeen = null;
  voice.log.length = Math.min(voice.log.length, VOICE_LOG_MAX);
  if (!voice.prov) checkVoiceFixes(); // 仮入力のあいだは確定してから判断する
  watchVoiceOps(id, ops);
  saveVoiceLog();
}
// 4 帯の「最近」：声で入れた所の最後の3件（確定した文だけ。画面をちらっと見て確かめられるように。2026-12-13）
function pushRecent(ops) {
  if (!ops || !ops.length || !ed.exam) return;
  const T = ed.exam.teeth, items = [];
  for (const o of ops) {
    if (!['ppd', 'bop', 'pus'].includes(o.field)) continue;
    const v = T[o.t][o.field][o.k];
    const val = o.field === 'ppd' ? (v == null ? '—' : String(v)) : o.field === 'bop' ? (v ? '●' : '○') : v ? '▲' : '△';
    const key = `${o.t}:${o.k}`, ex = items.find((x) => x.key === key);
    if (ex) ex.val = o.field === 'ppd' ? `${val}${ex.val.replace(/^[\d—]+/, '')}` : `${ex.val}${val}`;
    else items.push({ key, site: shortSite(o), val });
  }
  if (!items.length) return;
  voice.recent = [...items.reverse(), ...(voice.recent || [])].slice(0, 3);
}
// あとで直した：声で入れた所を2分以内に別の値にした（ボタン・声・取り消し）ら、その聞き取りの行に残す
const FIX_WATCH_MS = 120000;
function watchVoiceOps(id, ops) {
  if (!ops || !ops.length || !ed.exam) return;
  const T = ed.exam.teeth, until = Date.now() + FIX_WATCH_MS, seen = new Set();
  voice.watch ||= [];
  for (const o of [...ops].reverse()) {
    if (!(o.field in FIELD_JA) || !T[o.t]) continue;
    const key = `${o.t}:${o.field}:${o.k}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const val = o.field === 'mob' ? T[o.t].mob : T[o.t][o.field][o.k];
    voice.watch = voice.watch.filter((w) => w.key !== key);
    voice.watch.push({ id, key, exam: ed.exam.id, t: o.t, field: o.field, k: o.k, val, until });
  }
}
function checkVoiceFixes() {
  if (!voice.watch || !voice.watch.length) return;
  const now = Date.now(), T = ed.exam && ed.exam.teeth;
  let changed = false;
  voice.watch = voice.watch.filter((w) => {
    if (!T || w.exam !== ed.exam.id) return false;
    const th = T[w.t], cur = !th ? undefined : w.field === 'mob' ? th.mob : th[w.field][w.k];
    const same = w.field === 'ppd' || w.field === 'mob' ? (cur ?? null) === (w.val ?? null) : !!cur === !!w.val;
    if (!same) {
      const l = voice.log.find((x) => x.id === w.id);
      if (l) {
        const txt = `${opLabel(w)}${FIELD_JA[w.field] ? ' ' + FIELD_JA[w.field] : ''} ${opVal(w.field, w.val)}→${th && th.missing ? '欠損' : opVal(w.field, cur)}`;
        l.fixed = l.fixed ? `${l.fixed}／${txt}` : txt;
        changed = true;
      }
      return false;
    }
    return w.until > now;
  });
  if (changed) saveVoiceLog();
}
const saveVoiceLog = () => DB.put('settings', { key: 'voicelog', items: voice.log }).catch(() => {});
// 入力中の「✕ 違う」：直前の聞き取りに × を付ける（話している途中なら、その文が確定したときに付ける）。理由はあとで聞き取りの記録で選ぶ
function markLastVoiceNG() {
  if (voice.prov || (voice.interim || '').trim()) { voice.ngNext = true; voiceMsg('この文に × を付けます（理由はあとで「聞き取りの記録」で選べます）'); return; }
  const l = voice.log[0];
  if (!l) { voiceMsg('まだ聞き取りの記録がありません'); return; }
  l.ok = false; saveVoiceLog();
  voiceMsg(`「${esc(l.raw)}」に × を付けました（理由はあとで「聞き取りの記録」で選べます）`);
}

// 声で入った所を少しのあいだ光らせる（vnew）。深すぎる値・前回より急に深くなった値は橙で長めに光らせ、ピピッと知らせる（vchk。入力はそのまま）
const VMARK_MS = 2500, VCHK_MS = 8000, VCHK_MIN = 9, VCHK_JUMP = 3;
function markVoiceOps(ops) {
  if (!ops || !ops.length || !ed.exam) return;
  voice.marks ||= new Map();
  const now = Date.now(), T = ed.exam.teeth, chk = [];
  for (const o of ops) {
    if (!['ppd', 'bop', 'pus'].includes(o.field) || o.k == null) continue;
    let kind = isDupOp(o) ? 'vdup' : 'vnew';
    if (kind === 'vnew' && o.field === 'ppd') {
      const v = T[o.t].ppd[o.k], pt = ed.prev && ed.prev.teeth[o.t];
      const pv = pt && !pt.missing && isBasic(ed.prev) === isBasic(ed.exam) ? pt.ppd[o.k] : null;
      if (v != null && (v >= VCHK_MIN || (pv != null && v - pv >= VCHK_JUMP))) { kind = 'vchk'; chk.push({ id: `${o.t}:${o.k}:${v}`, text: `${o.k === 'x' ? toothName(o.t) : siteName(o.t, o.k)} ${v}` }); }
    }
    const key = `${o.t}:${o.k}`, old = voice.marks.get(key);
    if (old && old.kind === kind) continue; // 話している間に同じ文が何度も届いても、光る時間は延ばさない
    voice.marks.set(key, { kind, until: now + (kind === 'vchk' ? VCHK_MS : kind === 'vdup' ? VDUP_MS : VMARK_MS) });
  }
  paintMarks();
  clearTimeout(voice.markTimer);
  voice.markTimer = setTimeout(expireMarks, VMARK_MS + 50);
  // すでに同じ値・出血が入っていた所：ポッの代わりにポポッ（その文で初めての所だけ。話している間に同じ文が何度も届くため）
  const dups = ops.filter(isDupOp).map((o) => `${o.t}:${o.k}:${o.field}`);
  voice.dupSeen ||= new Set();
  const dnew = dups.filter((d) => !voice.dupSeen.has(d));
  dnew.forEach((d) => voice.dupSeen.add(d));
  // 出血・排膿がもう入っていたときは、入れたときと同じ「ポッ」（ポポッだと入らなかったと思って言い直していた。2026-12-27 利用者の希望）。深さはポポッのまま
  const dFlag = dnew.filter((d) => !d.endsWith(':ppd')), dPpd = dnew.filter((d) => d.endsWith(':ppd'));
  if (dFlag.length && guideOn('enabled')) playTone('pop');
  if (dPpd.length && guideOn('enabled')) playTone('dup');
  if (chk.length) {
    voice.warn = [voice.warn, `確かめて：${chk.map((c) => c.text).join('、')}（入れました）`].filter(Boolean).join('／');
    renderVoice();
    // ピピッは、その文で初めて出た値だけ（続けて話すと同じ文が何度も届くため）。文が確定したら忘れる
    voice.chkSeen ||= new Set();
    const fresh = chk.filter((c) => !voice.chkSeen.has(c.id));
    fresh.forEach((c) => voice.chkSeen.add(c.id));
    if (fresh.length && guideOn('enabled')) playTone('chk');
  }
}
// 声で入れた所に、もう同じ値（出血・排膿）が入っていた（前回から引き継いだ「未確定」の値は、確定させたので入れた扱い。2026-12-13）
function isDupOp(o) {
  if (!ed.exam || o.oldCarry || !['ppd', 'bop', 'pus'].includes(o.field)) return false;
  const now = ed.exam.teeth[o.t][o.field][o.k];
  return o.old != null && now != null && o.old === now && (o.field === 'ppd' || now === true);
}
const VDUP_MS = 1500;
function expireMarks() {
  if (!voice.marks) return;
  const now = Date.now();
  for (const [k, m] of voice.marks) if (m.until <= now) voice.marks.delete(k);
  paintMarks();
  if (voice.marks.size) voice.markTimer = setTimeout(expireMarks, Math.min(...[...voice.marks.values()].map((m) => m.until)) - now + 50);
}
function paintMarks() {
  const ch = $('#chart');
  if (!ch) return;
  ch.querySelectorAll('td.vnew, td.vchk, td.vdup').forEach((td) => td.classList.remove('vnew', 'vchk', 'vdup'));
  for (const [key, m] of voice.marks || []) {
    const [t, k] = key.split(':');
    ch.querySelector(`td[data-t="${t}"][data-k="${k}"]`)?.classList.add(m.kind);
  }
}
// 違っていた行は、どう違ったかを選ぶだけでよい（「正しくは」は分かるときだけ）
const VLOG_WHY = [['miss', '入らなかった'], ['num', '数字が違う'], ['site', '場所が違う'], ['extra', '言っていないのに入った'], ['other', 'その他']];
const vlogWhy = (l) => (VLOG_WHY.find(([k]) => k === l.why) || [])[1] || '';
function vlogCard(l) {
  const warn = WARN_RE.test(l.result || '');
  return `<div class="vcard${l.ok === true ? ' isok' : l.ok === false ? ' isng' : ''}" data-card="${l.id}">
    <div class="vcmain">
      <div class="vctext"><div class="vctop"><span>${esc(l.time.replace(/^\d+\/\d+\/\d+\s*/, ''))}</span>${l.start ? `<span class="vcstart">開始 ${esc(l.start)}</span>` : ''}${l.info ? `<span class="vcinfo">${esc(l.info)}</span>` : ''}</div>
        <div class="vcline"><b class="vcheard">「${esc(l.raw)}」</b><span class="vcarrow">→</span><span class="vcres${warn ? ' warn' : ''}">${esc(l.result)}</span></div></div>
      <div class="vcbtns"><button class="vjb okj${l.ok === true ? ' on' : ''}" data-ok="${l.id}" data-v="1">○ 合っている</button><button class="vjb ngj${l.ok === false ? ' on' : ''}" data-ok="${l.id}" data-v="0">× 違う</button></div>
    </div>
    ${l.ok === false ? `<div class="vcwhy"><span class="vcq">どう違いましたか？</span>
      <div class="vchips">${VLOG_WHY.map(([k, t]) => `<button class="vchip${l.why === k ? ' on' : ''}" data-why="${l.id}" data-k="${k}">${t}</button>`).join('')}</div>
      <input class="fix" data-fix="${l.id}" value="${esc(l.correct)}" placeholder="本当に言った言葉（分かれば。例：右上6 近心 4）"></div>` : ''}
  </div>`;
}
// 聞き取りの記録の書き出し（1行＝1回の発話。患者の名前は入れない。検査の番号は同じ検査の行をまとめるためだけ）
function exportVoiceLog() {
  checkVoiceFixes();
  return exportCSV(`voice-log-${stamp()}.csv`, '聞き取りの記録',
    ['時刻', '開始位置', '聞き取った言葉', '入力した内容', '判定', '正しくは', '途中の様子', 'どう違うか',
      'あとで直した', '話したあとの場所', 'アプリの返事', '検査の番号', '検査日', '検査の種類', 'モード', '入れ方', '端末', '設定'],
    [...voice.log].reverse().map((l) => [l.time, l.start, l.raw, l.result, l.ok === true ? '○' : l.ok === false ? '×' : '', l.correct, l.info || '', l.ok === false ? vlogWhy(l) : '',
      l.fixed || '', l.end || '', l.said || '', l.exam || '', l.date || '', l.kind || '', l.mode || '', l.how || '', l.dev || '', l.set || '']));
}
async function clearVoiceLog() {
  const ok = await askConfirm(`聞き取りの記録（${voice.log.length}件）をすべて消しますか？\n必要なら、先に「記録を書き出す」で保存してください。`, '消す', true);
  if (ok) { voice.log = []; voice.watch = []; await saveVoiceLog(); }
  return ok;
}
const VLOG_SHOW = 300; // 画面に出すのは新しい300件まで（書き出しは全部）
function showVoiceLog() {
  const n = voice.log.length, ngN = voice.log.filter((l) => l.ok === false).length, okN = voice.log.filter((l) => l.ok === true).length;
  openDialog(`<div class="dlg-body"><h2>聞き取りの記録（新しい順）</h2>
    <p class="hint">違っていた行だけ「× 違う」を押して、どう違ったかを選んでください（合っている行は押さなくて大丈夫です）。<span class="hl">黄色</span>はアプリが入れなかった行です。「記録を書き出す」で私に送れます。</p>
    ${n ? `<p class="vlogsum">${n}件　<b class="ok">○ ${okN}</b>　<b class="ng">× ${ngN}</b></p>` : ''}
    <div class="vlog">${n ? voice.log.slice(0, VLOG_SHOW).map(vlogCard).join('') + (n > VLOG_SHOW ? `<p class="empty">ここには新しい${VLOG_SHOW}件を表示しています（書き出すと${n}件すべて入ります）</p>` : '') : '<p class="empty">まだ記録がありません</p>'}</div>
    <div class="dlg-actions"><button class="btn" id="vlogTest">読み上げテスト</button><div class="grow"></div><button class="btn" id="vlogClear" ${n ? '' : 'disabled'}>記録を消す</button><button class="btn" id="vlogExport">記録を書き出す</button><button class="btn primary" data-close>閉じる</button></div></div>`, true);
  const d = $('#dlg');
  const find = (id) => voice.log.find((x) => x.id === id);
  // 押した行だけ描き直す（一覧のスクロール位置を保つ）
  const redraw = (l) => {
    const old = d.querySelector(`[data-card="${l.id}"]`);
    old.insertAdjacentHTML('afterend', vlogCard(l)); old.remove();
    bind(d.querySelector(`[data-card="${l.id}"]`));
    const sum = d.querySelector('.vlogsum');
    if (sum) sum.innerHTML = `${voice.log.length}件　<b class="ok">○ ${voice.log.filter((x) => x.ok === true).length}</b>　<b class="ng">× ${voice.log.filter((x) => x.ok === false).length}</b>`;
  };
  const bind = (root) => {
    root.querySelectorAll('[data-ok]').forEach((b) => (b.onclick = () => {
      const l = find(b.dataset.ok), v = b.dataset.v === '1';
      l.ok = l.ok === v ? null : v;
      saveVoiceLog(); redraw(l);
    }));
    root.querySelectorAll('[data-why]').forEach((b) => (b.onclick = () => {
      const l = find(b.dataset.why);
      l.why = l.why === b.dataset.k ? '' : b.dataset.k;
      saveVoiceLog(); redraw(l);
    }));
    root.querySelectorAll('[data-fix]').forEach((inp) => (inp.onchange = () => { find(inp.dataset.fix).correct = inp.value.trim(); saveVoiceLog(); }));
  };
  bind(d);
  $('#vlogExport').onclick = exportVoiceLog;
  $('#vlogClear').onclick = async () => {
    if (await clearVoiceLog()) showVoiceLog();
  };
  $('#vlogTest').onclick = () => { closeDialog(); showVoiceTest(); };
}

// mode = 'ppd'（ポケット）／'bop'（出血だけ）。聞き取り中に別のボタンを押すとモードだけ切り替える
function voiceToggle(mode = 'ppd') {
  if (voice.on && voice.mode === mode) { voiceStop(); return; }
  setVoiceMode(mode);
  if (!voice.on) voiceStart();
  else {
    voiceMsg(startHint());
    if (guideOn('start')) guide([{ tone: 'chime', text: startText() }]);
  }
}
// 出血モードは、ポケットを測っていた範囲から始める（2026-12-27 利用者の希望）。
// カーソルが次の範囲に移ったばかりで、その範囲にまだ数字が1つもなければ、直前に測った範囲から
function bopStartCtx() {
  if (!ed.exam || !ed.seq || isBasic(ed.exam)) return null;
  const T = ed.exam.teeth, blk = (st) => st && st.k && st.k !== 'x' ? { q: quad(st.t), side: st.k[0] === 'l' ? 'l' : 'b' } : null;
  const same = (a, b) => a && b && a.q === b.q && a.side === b.side;
  const has = (b) => ed.seq.some((st) => same(blk(st), b) && !T[st.t].missing && T[st.t].ppd[st.k] != null);
  const cur = blk(ed.seq[ed.cur]);
  if (!cur || !ed.seq.some((st) => blk(st) && !T[st.t].missing && T[st.t].ppd[st.k] != null)) return null; // まだ何も測っていなければ右上 頬側から
  if (has(cur)) return cur;
  for (let i = ed.cur - 1; i >= 0; i--) { const b = blk(ed.seq[i]); if (b && !same(b, cur)) return has(b) ? b : cur; }
  return cur;
}
function setVoiceMode(mode) {
  voice.mode = mode;
  voice.ctxCue = null; voice.bopPopN = 0;
  voice.bopTooth = null; voice.bopLast = null; voice.mobTooth = null;
  undoProv();
  if (mode === 'bop' || mode === 'mob') voice.ctx = { q: 1, side: 'b' }; // 動揺モードは右上から。出血モードは、何も入っていなければ右上 頬側から（2026-10-13 利用者の指定）
  if (mode === 'bop') { const c = bopStartCtx(); if (c) voice.ctx = c; }
  if (mode === 'mob' && ed.exam) ed.mob = Math.max(0, MOB_SEQ.findIndex((t) => !ed.exam.teeth[t].missing && ed.exam.teeth[t].mob == null));
  if (voice.on || mode === 'bop') { ed.mode = mode; refresh(); }
}
async function voiceStart() {
  unlockAudio();
  if (!SR) { voiceMsg('この画面では音声認識が使えません。iPhone・iPadは iOS を新しくしてください。Macは Safari か Chrome で開いてください'); return; }
  if (voice.starting) return;
  voice.starting = true;
  await micPrepare();
  voice.starting = false;
  if (audioCtx) await refreshAudioOut(); // 始めるたびに、今つながっている出口（イヤホンなど）で鳴らす
  const r = new SR();
  r.lang = 'ja-JP';
  r.continuous = true;
  r.interimResults = true;
  r.onresult = (e) => {
    const items = [];
    for (let i = e.resultIndex; i < e.results.length; i++) items.push({ text: e.results[i][0].transcript, isFinal: e.results[i].isFinal });
    onVoiceResults(items);
  };
  r.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      voice.on = false;
      voiceMsg('マイクが使えません。マイクの使用を許可してください（iPhone・iPadでは https での接続が必要です）');
    } else voiceMsg('音声認識のエラー：' + esc(e.error));
  };
  // 無音が続くと止まることがあるので、聞き取り中は自動で再開する
  r.onend = () => {
    // 確定が届かないまま止まったときは、仮入力（なければ途中まで聞き取った言葉）をそのまま確定する
    if (voice.rec === r && !voice.discard) {
      if (voice.prov) voiceFinal(voice.prov.text);
      else if ((voice.interim || '').trim()) voiceFinal(voice.interim);
    }
    voice.interim = '';
    voice.discard = false;
    voice.consumed = ''; voice.heard = ''; voice.session = null;
    if (voice.paused) { if (voice.pauseDone) voice.pauseDone(); return; }
    if (voice.on && voice.rec === r) setTimeout(() => { if (voice.on && voice.rec === r && !voice.paused) try { r.start(); } catch { /* 再開済み */ } }, 60);
  };
  voice.rec = r;
  voice.on = true;
  voice.lastSite = null;
  voice.endedSite = null;
  if (!(voice.specTooth && voice.specTooth.kind === 'tap')) voice.specTooth = null; // 始める前に押して選んだ場所は残す
  voice.bopTooth = null; voice.bopLast = null; voice.discard = false; voice.pendingSpec = null;
  try { r.start(); } catch (err) { voice.on = false; voiceMsg('音声認識を開始できませんでした：' + esc(err.message)); return; }
  const want = voice.mode === 'bop' || voice.mode === 'mob' ? voice.mode : 'ppd';
  if (ed.mode !== want) { ed.mode = want; refresh(); }
  voiceMsg(startHint());
  if (guideOn('start')) guide([{ tone: 'chime', text: startText() }]);
}
const startHint = () => (voice.mode === 'mob' ? '動揺度：「右下 6 1」「7 2」のように歯の番号と度数を。最後に「残り全部 0」'
  : voice.mode === 'bop' ? '「右上 頬側」「7 遠心 近心」のように話してください'
  : isJump() ? '飛び飛び：「左上7 うら まえ 4」のように歯と場所を言ってください（チャートを押して選び、数字だけでも入ります）' : '「3、3、4プラス」のように話してください');
function voiceStop(silent = false) {
  clearTimeout(voice.timer); clearTimeout(voice.silTimer);
  voice.cutReason = '停止ボタン'; voice.toothSel = null;
  guideQ.length = 0;
  voice.paused = false; voice.speaking = '';
  try { if (window.speechSynthesis) speechSynthesis.cancel(); } catch { /* なし */ }
  voice.prov = null;
  voice.on = false;
  const r = voice.rec;
  voice.rec = null;
  voice.interim = '';
  if (r) try { r.stop(); } catch { /* 停止済み */ }
  micRelease();
  if (silent) { voice.msg = ''; voice.warn = ''; }
  renderVoice();
  if (view.name === 'editor' && $('#chart') && ed.exam) refresh(); // 出血だけモードの列の印を消す
}
function voiceMsg(m) { voice.msg = m; voice.warn = ''; renderVoice(); }

// ---- 使うマイク（試し・2026-11-07） ----
// iPadのSafariの音声認識は、外付けのマイクをつないでも本体のマイクを使うことがある（ボイスメモでは外付けが使える）。
// 聞き取りを始める直前に、設定で選んだマイクをアプリから開いて、iPadに切り替えを促す。
// 方法1（micHold なし）＝開いてすぐ閉じる／方法2（micHold）＝聞き取りのあいだ開いたままにする。どちらが効くかは iPad で確かめる
const mic = { stream: null };
async function micList() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
  return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId);
}
// 保存したマイクを探す。iPadは開き直すと番号（deviceId）が変わることがあるので、名前でも探す
async function micFind() {
  const list = await micList();
  return list.find((d) => d.deviceId === settings.micId) || list.find((d) => settings.micLabel && d.label === settings.micLabel) || null;
}
async function micPrepare() {
  if (!settings.micId || !navigator.mediaDevices) return;
  micRelease();
  try {
    const d = await micFind();
    const s = await navigator.mediaDevices.getUserMedia({ audio: d ? { deviceId: { exact: d.deviceId } } : true });
    if (settings.micHold) mic.stream = s; else s.getTracks().forEach((t) => t.stop());
  } catch { /* 開けなければ、いつもどおり iPad にまかせる */ }
}
function micRelease() { if (mic.stream) mic.stream.getTracks().forEach((t) => t.stop()); mic.stream = null; }
function micSettingsHTML() {
  return `<section class="card"><h2>使うマイク（外付けマイク・試し）</h2>
      <p class="sub">ピンマイクなどをつないでも、音声入力が本体のマイクで聞き取ってしまうときに使います。①「マイクの一覧を読み込む」→ ② つないだマイクを選ぶ →「音の大きさを見る」で、そのマイクに話すとバーが動くか確かめる → ③ 読み上げテストで、端末から離れて小さな声で話しても聞き取れるか確かめます。方法1でだめなら方法2を試してください。</p>
      <div class="row-tools"><button class="btn" id="micLoad">マイクの一覧を読み込む</button>
        <select id="micSel" class="text" style="max-width:320px"><option value="">自動（端末にまかせる）</option>${settings.micId ? `<option value="${esc(settings.micId)}" selected>${esc(settings.micLabel || '選んだマイク')}</option>` : ''}</select></div>
      <div class="row-tools">${[[false, '方法1：始める前に開いてすぐ閉じる'], [true, '方法2：聞き取りのあいだ開いたままにする']].map(([v, l]) => `<label class="mini"><input type="radio" name="michold" value="${v ? 1 : 0}" ${!!settings.micHold === v ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      <div class="row-tools"><button class="btn" id="micMeter">音の大きさを見る（10秒）</button><div class="micbar"><i id="micLvl"></i></div></div>
      <p class="sub" id="micSt">${settings.micId ? `選んでいるマイク：${esc(settings.micLabel || '')}` : 'いまは自動（端末にまかせる）です'}</p></section>`;
}
function bindMicSettings() {
  const fill = (list) => {
    $('#micSel').innerHTML = `<option value="">自動（端末にまかせる）</option>` + list.map((d, i) => `<option value="${esc(d.deviceId)}" ${d.deviceId === settings.micId || (settings.micLabel && d.label === settings.micLabel) ? 'selected' : ''}>${esc(d.label || `マイク${i + 1}`)}</option>`).join('');
  };
  $('#micLoad').onclick = async () => {
    // 名前は、マイクの使用を一度許可しないと出ない
    try { const s = await navigator.mediaDevices.getUserMedia({ audio: true }); s.getTracks().forEach((t) => t.stop()); } catch { $('#micSt').textContent = 'マイクの使用が許可されていません'; return; }
    const list = await micList();
    fill(list);
    $('#micSt').textContent = `${list.length}個のマイクが見つかりました。つないだマイクを選んでください`;
  };
  $('#micSel').onchange = async (e) => {
    const o = e.target.selectedOptions[0];
    settings.micId = e.target.value || null;
    settings.micLabel = e.target.value ? o.textContent : '';
    await saveSettings();
    $('#micSt').textContent = settings.micId ? `選んでいるマイク：${settings.micLabel}` : 'いまは自動（端末にまかせる）です';
  };
  document.querySelectorAll('input[name=michold]').forEach((r) => (r.onchange = () => { settings.micHold = r.value === '1'; saveSettings(); }));
  $('#micMeter').onclick = async () => {
    let s;
    try { const d = settings.micId ? await micFind() : null; s = await navigator.mediaDevices.getUserMedia({ audio: d ? { deviceId: { exact: d.deviceId } } : true }); } catch { $('#micSt').textContent = 'マイクを開けませんでした'; return; }
    const track = s.getAudioTracks()[0];
    $('#micSt').textContent = `いま開いているマイク：${track ? track.label : '不明'}`;
    const ac = new (window.AudioContext || window.webkitAudioContext)(), an = ac.createAnalyser();
    ac.createMediaStreamSource(s).connect(an);
    const buf = new Uint8Array(an.fftSize), t0 = Date.now();
    const tick = () => {
      an.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      const bar = $('#micLvl');
      if (bar) bar.style.width = `${Math.min(100, (peak / 128) * 250)}%`;
      if (bar && Date.now() - t0 < 10000) requestAnimationFrame(tick);
      else { s.getTracks().forEach((t) => t.stop()); ac.close(); if (bar) bar.style.width = '0'; }
    };
    tick();
  };
}
// 入力しなかった理由（聞き取れない・欠損など）は、帯を黄色にして大きく出す
const WARN_RE = /入力していません|聞き取れません|欠損です|ありません|出血モードです|入力済み|入力できる言葉|決まっていません/;
// 飛び飛びモード（場所を言って入れる。数字だけでは入れない）。検査を開いたときに自動で選ぶ（ed.jumpAuto：ほぼ入力済み＝前回の値を引き継いだ検査など）。
// 帯のボタンで切り替えたら、その検査を開いている間は ed.jumpPick
const isJump = () => voice.mode === 'ppd' && !!(ed.jumpPick ?? ed.jumpAuto ?? settings.voiceJump);
const replyMode = () => settings.guide.reply || 'each'; // 声の返し方：each＝歯の名前・場所・数字をそれぞれ短く（初期）／short＝歯の名前と入った数字だけ（場所はポッ）／full＝全部／tone＝音だけ
function setVoiceResult(raw, done, fallback) {
  const warns = done.filter((d) => WARN_RE.test(d));
  const oks = done.filter((d) => !WARN_RE.test(d));
  voice.warn = (warns.length ? warns.join('／') : (done.length ? '' : fallback)).replace(/。入力していません/g, '（未入力）').replace(/（上下か番号が抜けています）/g, '');
  voice.msg = `<b>「${esc(raw.trim())}」</b>${oks.length ? ` → ${esc(oks.slice(-8).join('、'))}` : ''}`;
}
/* ---- 音声の案内（チャイム・警告音と、読み上げ） ---- */
// 案内のあいだは聞き取りを止め（アプリ自身の声を拾わないため）、言い終わったら再開する
const guideOn = (key) => { const g = settings.guide; return g.enabled && !voice.muted && g[key]; };
let audioCtx = null;
// iPadでは、音を出す前に一度ボタン操作の中で準備しておく必要がある
// アプリの声と音だけの音量（0〜100%）。聞き取り中は iPhone の音量が「通話の音量」になってゼロにできないため（2026-11-15 利用者の希望）
const guideVol = () => Math.max(0, Math.min(100, settings.guide.vol ?? 100)) / 100;
// 音の出口を作り直す。最初に鳴らしたときの出口（本体のスピーカーなど）を使い続け、あとでつないだイヤホンから出ないことがあるため（推定）
async function refreshAudioOut() {
  try {
    const n = new (window.AudioContext || window.webkitAudioContext)();
    await n.resume().catch(() => {});
    if (n.state === 'running') { const o = audioCtx; audioCtx = n; if (o) o.close().catch(() => {}); } else n.close().catch(() => {}); // 作り直せなければ前のまま
  } catch { /* 音が出せない環境 */ }
}
if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => { if (audioCtx) refreshAudioOut(); });
function unlockAudio() {
  try { audioCtx ||= new (window.AudioContext || window.webkitAudioContext)(); audioCtx.resume(); } catch { /* 音が出せない環境 */ }
  try { if (window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance('')); } catch { /* 読み上げが使えない環境 */ }
}
const TONES = { chime: [[880, 0, 0.13], [1318, 0.14, 0.22]], buzz: [[196, 0, 0.3]], pop: [[1100, 0, 0.06]], chk: [[1568, 0, 0.07], [1568, 0.12, 0.07]], dup: [[880, 0, 0.05], [880, 0.09, 0.05]] }; // dup＝ポポッ（もう入っていた）
function playTone(kind) {
  return new Promise((res) => {
    const vol = guideVol();
    if (!audioCtx || !vol) { res(); return; }
    const t0 = audioCtx.currentTime + 0.02;
    let end = 0;
    for (const [f, at, dur] of TONES[kind]) {
      const o = audioCtx.createOscillator(), g = audioCtx.createGain();
      o.type = kind === 'buzz' ? 'square' : 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t0 + at);
      g.gain.exponentialRampToValueAtTime(Math.max(0.0002, (kind === 'buzz' ? 0.12 : 0.3) * vol), t0 + at + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + at + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t0 + at); o.stop(t0 + at + dur + 0.02);
      end = Math.max(end, at + dur);
    }
    setTimeout(res, (end + 0.08) * 1000);
  });
}
// 読み上げでは、歯科の言葉をかなで読ませる
const READING = [[/頬側/g, 'きょうそく'], [/口蓋側/g, 'こうがいそく'], [/舌側/g, 'ぜっそく'], [/近心/g, 'きんしん'], [/遠心/g, 'えんしん'], [/中央/g, 'ちゅうおう'],
  [/欠損/g, 'けっそん'], [/排膿/g, 'はいのう'], [/右上/g, 'みぎうえ'], [/左上/g, 'ひだりうえ'], [/右下/g, 'みぎした'], [/左下/g, 'ひだりした']];
const RATE = { normal: 1.0, mid: 1.2, fast: 1.45 };
function jaVoice() {
  const vs = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  return vs.find((v) => v.lang === 'ja-JP' && /Kyoko|O-ren|Otoya|Hattori/.test(v.name)) || vs.find((v) => (v.lang || '').startsWith('ja'));
}
function say(text) {
  return new Promise((res) => {
    if (!text || !window.speechSynthesis) { res(); return; }
    let r = text;
    for (const [re, to] of READING) r = r.replace(re, to);
    const u = new SpeechSynthesisUtterance(r);
    u.lang = 'ja-JP';
    u.rate = RATE[settings.guide.rate] || 1.2;
    u.volume = guideVol();
    const v = jaVoice();
    if (v) u.voice = v;
    let fin = false;
    const done = () => { if (!fin) { fin = true; res(); } };
    u.onend = done; u.onerror = done;
    speechSynthesis.speak(u);
    setTimeout(done, 1500 + r.length * 200); // 読み上げの終わりが届かないときの保険
  });
}
const guideQ = [];
let guiding = false;
function guide(items) {
  const list = (items || []).filter((x) => x && (x.tone || x.text));
  if (!list.length || !guideVol()) return; // 音量0%なら鳴らさない（読み上げのために聞き取りを止めることもしない）
  guideQ.push(...list);
  if (!guiding) runGuide();
}
async function runGuide() {
  guiding = true;
  // 音（ポッ・チャイム・ブー）だけなら、聞き取りは止めずに鳴らす。言葉を読み上げるときだけ止める
  while (guideQ.length && !guideQ[0].text) { const g = guideQ.shift(); if (g.tone) await playTone(g.tone); }
  if (!guideQ.length) { guiding = false; renderVoice(); return; }
  await pauseRec();
  while (guideQ.length) {
    const g = guideQ.shift();
    if (g.tone) await playTone(g.tone);
    if (g.text) { voice.speaking = g.text; renderVoice(); await say(g.text); }
  }
  voice.speaking = '';
  guiding = false;
  resumeRec();
  renderVoice();
}
function pauseRec() {
  return new Promise((res) => {
    const r = voice.rec;
    if (!r || !voice.on) { res(); return; }
    voice.paused = true;
    clearTimeout(voice.timer);
    let fin = false;
    const done = () => { if (!fin) { fin = true; voice.pauseDone = null; res(); } };
    voice.pauseDone = done;
    try { r.stop(); } catch { done(); }
    setTimeout(done, 1500); // 止まった知らせ（onend）が来ないときの保険。早すぎると、まだ聞いている間に案内を話して自分の声を拾う
    renderVoice();
  });
}
function resumeRec() {
  if (!voice.paused) return;
  voice.paused = false;
  if (voice.on && voice.rec) try { voice.rec.start(); } catch { /* 開始済み。止まっていれば onend で再開する */ }
  renderVoice();
}
// 入力しなかった理由を、短い言葉にする（雑音や会話で何も入らなかったときは鳴らさない）
function failSpeech(w) {
  const num = (x) => x.replace(/(右上|左上|右下|左下)/g, '');
  let m;
  if ((m = w.match(/^(.+?)の部位が聞き取れません/))) return `${num(m[1])}番、部位をもう一度`;
  if ((m = w.match(/聞き取れない言葉がありました。(\S+) (\S+)から/))) return `${num(m[1])}番 ${m[2]}から、もう一度`;
  if ((m = w.match(/聞き取れない言葉がありました。(\S+)\s+から/))) return `${num(m[1])}番から、もう一度`; // 基本検査（部位なし）
  if ((m = w.match(/^(.+?)は欠損です/))) return `${num(m[1])}番は欠損です`;
  if (/歯の番号が聞き取れません|番の歯はありません/.test(w)) return '番号をもう一度';
  if (/どの歯か聞き取れません/.test(w)) return 'どの歯ですか';
  if (/場所が決まっていません/.test(w)) return '歯と場所をどうぞ';
  if (/歯の名前が聞き取れません/.test(w)) return '歯の名前をもう一度';
  if (/近心・遠心・中央が聞き取れません/.test(w)) return '部位をもう一度';
  if (/部位（近心・中央・遠心）を言って/.test(w)) return '部位をどうぞ';
  if (/数字が聞き取れません/.test(w)) return '数字をもう一度';
  if (/出血モードです/.test(w)) return '出血モードです';
  if (/入力済み/.test(w)) return '最後まで入力済みです';
  if (/取り消せる入力がありません/.test(w)) return '取り消せる入力がありません';
  return null;
}
const siteSpeech = (s) => (s.k === 'x' ? toothName(s.t) : `${toothName(s.t)}、${sideName(s.t, s.k[0])}、${POS[s.k[1]]}`);
const posText = (s) => (s.k === 'x' ? '' : POS[s.k[1]]); // 基本検査は部位なし
const startText = () => (voice.mode === 'mob' ? `動揺モード、${QNAME[(voice.ctx || { q: 1 }).q]}から` : voice.mode === 'bop' ? `出血モード、${ctxLabel(voice.ctx)}から` : isJump() ? 'ポケット、飛び飛び。歯と場所をどうぞ' : `ポケット、${siteSpeech(ed.seq[ed.cur])}から`);
const areaName = (s) => s.al || `${QNAME[quad(s.t)]}${sideName(s.t, s.k[0])}`; // 区間の名前（「右上頬側」。1歯ずつ・基本検査は「右上」）
const areaOf = (s) => (s.a ?? areaName(s)); // 区間（音声の区切り・案内の単位）
const flagWord = (o, T) => (o.field === 'pus' ? '排膿' : T[o.t].bop[o.k] ? '出血' : '出血なし');
// 話している最中の合図（ポケット）：仮入力でエリアの区切りを越えたらチャイム、次の歯に移ったら「ポッ」。
// iPadは続けて話した数字を1つの文にまとめ、話し終えるまで確定しないため、言葉ではない音で知らせる（音なら聞き取りを止めずに鳴らせる）
function ppdCue() {
  if (voice.mode !== 'ppd' || voice.cue == null || !ed.exam) return null;
  const from = voice.cue, to = ed.cur;
  voice.cue = to;
  if (to <= from || voice.jumped) return null; // 歯や部位を指定して動いたときは鳴らさない
  const a = ed.seq[from], b = ed.seq[to];
  if (areaOf(a) !== areaOf(b)) { if (guideOn('boundary')) playTone('chime'); return 'area'; }
  if (a.t !== b.t && guideOn('tooth')) playTone('pop');
  return null;
}
// エリアの最後まで入ったら、聞き取りを一度止めて確定させる（iPadは止めると、そこまでの言葉を確定して届ける）。
// 1回の発話を短くして、聞き直しによる書き換えや反応の遅れを防ぐ。確定のあとの案内（「次、左上頬側」）が終わると再開する
// 区切る：聞き取りは止めずに、ここまでの言葉を確定し、続きは新しい文として扱う（止めて再開すると0.3〜1秒言葉が抜けるため）
function cutRec(reason = '') {
  if (!voice.rec || !voice.on || voice.paused || voice.discard) return;
  if (reason) voice.cutReason = reason;
  const text = (voice.interim || '').trim() ? voice.interim : voice.prov ? voice.prov.text : '';
  if (!text) return;
  const base = voice.consumed || '';
  // 1つの文の中で最初に区切るとき、その前の状態を覚えておく（iPadが前の部分を書き換えたら、まとめて戻して入れ直すため）
  if (!base) {
    const p = voice.prov, at = p && p.ops ? voice.hist.indexOf(p.ops) : -1; // 仮入力が入る前の状態から
    const src = p || { cur: ed.cur, toothSel: voice.toothSel, lastSite: voice.lastSite, endedSite: voice.endedSite, ctx: voice.ctx, pblock: voice.pblock || null, specTooth: voice.specTooth, bopTooth: voice.bopTooth, bopLast: voice.bopLast, pendingSpec: voice.pendingSpec };
    voice.session = { hist0: at >= 0 ? at : voice.hist.length, cur: src.cur, toothSel: src.toothSel || null, lastSite: src.lastSite, endedSite: src.endedSite, ctx: src.ctx ? { ...src.ctx } : null, pblock: src.pblock || null,
      specTooth: src.specTooth, bopTooth: src.bopTooth, bopLast: src.bopLast, pendingSpec: src.pendingSpec };
  }
  voiceFinal(text);
  voice.consumed = base + normSpeech(text);
  voice.interim = '';
  voice.heard = '';
}
// 区切ったあとに、iPadが前の部分を書き換えた（「右上5」→「右上6」など）：この文の中で確定した分をすべて戻し、
// 書き換えたあとの文全体で入れ直す。戻せる記録がなければ、捨てて言い直してもらう
function rollbackSession(full) {
  const S = voice.session;
  clearTimeout(voice.timer); voice.timer = null;
  undoProv();
  if (!S) { mismatchCut(); return null; }
  while (voice.hist.length > S.hist0) {
    const ops = voice.hist.pop();
    // 入れ直す分は「あとで直した」に数えない（文全体で同じ所にもう一度入る。2026-12-19 の記録で出血が「あり→なし」と出ていた）
    if (voice.watch) { const ks = new Set(ops.map((o) => `${o.t}:${o.field}:${o.k}`)); voice.watch = voice.watch.filter((w) => !ks.has(w.key)); }
    undoVoiceOps(ops);
  }
  ed.cur = S.cur; voice.lastSite = S.lastSite; voice.endedSite = S.endedSite;
  if (S.ctx) voice.ctx = { ...S.ctx };
  if ('pblock' in S) voice.pblock = S.pblock;
  voice.specTooth = S.specTooth; voice.bopTooth = S.bopTooth; voice.bopLast = S.bopLast; voice.toothSel = S.toothSel || null;
  if ('pendingSpec' in S) voice.pendingSpec = S.pendingSpec;
  voice.consumed = ''; voice.session = null;
  if (voice.log[0]) voice.log[0].info = `${voice.log[0].info || ''}・iPadが書き換えたので入れ直し`;
  touch();
  return full;
}
function mismatchCut() {
  voice.consumed = '';
  clearTimeout(voice.timer); voice.timer = null;
  undoProv();
  voice.discard = true;
  const r = voice.rec;
  if (r) try { r.stop(); } catch { /* 停止済み */ }
  voiceMsg('聞き取りが乱れました。直前の言葉をもう一度言ってください');
  voice.warn = '聞き取りが乱れました。もう一度';
  if (guideOn('fail')) guide([{ tone: 'buzz', text: 'もう一度' }]);
}
const ECHO_MAX = 6; // 復唱するのは、入れた数が多くないときだけ（長い読み上げのあいだは聞き取れないため）
// ポケットの音声入力のあとの案内：警告／小さな音／復唱／今の位置（区切り・歯の番号・欠損歯・完了）
function ppdGuide(cur0, cur1, ops, done, complete0, complete1, moved, jumped, moveItem) {
  const T = ed.exam.teeth, items = [];
  const fails = [...new Set(done.map(failSpeech).filter(Boolean))];
  const failItem = fails.length && guideOn('fail') ? { tone: 'buzz', text: fails.join('。') } : null;
  const finish = () => { if (failItem) items.push(failItem); return items; }; // 言い直すことは最後に伝える
  if (ops.length && guideOn('okBeep')) items.push({ tone: 'pop' });
  if (ops.length && ops.length <= ECHO_MAX && guideOn('echo')) items.push({ text: ops.map((o) => (o.field === 'ppd' ? String(T[o.t].ppd[o.k]) : flagWord(o, T))).join('、') });
  if (complete1 && !complete0) { if (guideOn('done')) items.push({ tone: 'chime', text: '全部位、入力しました' }); return finish(); }
  // 歯の名前・場所を言って移動したときは、同じ場所でも返事をする（聞き取られたことが分かるように）
  if (moved && moveItem && !done.some((d) => /聞き取れない言葉がありました/.test(d))) { if (guideOn('tooth')) items.push(moveItem); return finish(); }
  if (cur0 === cur1 || done.some((d) => /聞き取れない言葉がありました/.test(d))) return finish(); // 読めない言葉で止まったときは「○番 遠心から、もう一度」だけ
  const a = ed.seq[cur0], b = ed.seq[cur1];
  if (moved) { if (guideOn('tooth')) items.push({ text: `${siteSpeech(b)}へ` }); return finish(); }
  if (jumped) return finish(); // 「右上6 口蓋側 近心 5」のように場所を指定して入れたときは、道案内しない
  // チャイム・「ポッ」は話している最中に ppdCue で鳴らし済み。ここでは今の位置を一言だけ（歯の途中なら部位も）
  const p = ed.seq[cur1 - 1];
  // 歯の途中なら部位も（1歯ずつの順番で反対側に移ったときは側も）
  const at = `${b.t % 10}番${p && p.t === b.t ? (p.k[0] === b.k[0] ? ` ${POS[b.k[1]]}` : ` ${sideName(b.t, b.k[0])} ${POS[b.k[1]]}`) : ''}`;
  if (areaOf(a) !== areaOf(b)) {
    const gone = []; // 新しいエリアの先頭で飛ばした欠損歯
    for (let j = cur1 - 1; j > cur0 && T[ed.seq[j].t].missing && areaOf(ed.seq[j]) === areaOf(b); j--) {
      const t = ed.seq[j].t;
      if (t % 10 !== 8 && !gone.includes(t)) gone.unshift(t);
    }
    const goneText = gone.length && guideOn('missing') ? `${gone.map((t) => `${t % 10}番`).join('・')}は欠損、` : '';
    if (guideOn('boundary')) items.push({ text: `次、${areaName(b)}。${goneText}${at}${goneText ? 'から' : ''}` });
    else if (guideOn('tooth')) items.push({ text: at });
  } else if (a.t !== b.t) {
    const skipped = []; // 今の歯のすぐ手前で飛ばした欠損歯
    for (let j = cur1 - 1; j > cur0 && T[ed.seq[j].t].missing; j--) if (!skipped.includes(ed.seq[j].t)) skipped.unshift(ed.seq[j].t);
    if (skipped.length && guideOn('missing')) items.push({ text: `${skipped.map((t) => t % 10).join('、')}番は欠損、${at}` });
    else if (guideOn('tooth')) items.push({ text: at });
  }
  return finish();
}
// 出血だけの音声入力のあとの案内：警告／エリアの変更／小さな音／復唱
// 出血モードの合図（話している最中も、確定したときも）：新しい歯に付いたらポッ、エリアが変わったらチャイム。音だけなので聞き取りは止めない
function bopCue(ops) {
  if (!voice.ctx) return;
  const key = `${voice.ctx.q}${voice.ctx.side}`;
  if (voice.ctxCue && voice.ctxCue !== key && guideOn('area')) playTone('chime');
  voice.ctxCue = key;
  const n = ops ? new Set(ops.filter((o) => o.field === 'bop' && ed.exam.teeth[o.t].bop[o.k] && !isDupOp(o)).map((o) => o.t)).size : 0; // もう付いていた所はポポッ（markVoiceOps）
  if (n > (voice.bopPopN || 0) && guideOn('tooth')) playTone('pop');
  voice.bopPopN = Math.max(n, voice.bopPopN || 0);
}
function bopGuide(ctx0, ctx1, ops, done, onlyTooth) {
  const T = ed.exam.teeth, items = [];
  const fails = [...new Set(done.map(failSpeech).filter(Boolean))];
  const reply = replyMode();
  if (ops.length && guideOn('okBeep')) items.push({ tone: 'pop' });
  // 声の返し方（ポケットと同じ設定）：エリアが変わったら「左上 頬側」、出血を付けたら「4番 遠心」、歯だけ言ったら「4番」（2026-11-15 利用者の希望）
  const words = [];
  if (reply !== 'tone' && guideOn('enabled')) {
    if (ctx0.q !== ctx1.q || ctx0.side !== ctx1.side) words.push(ctxLabel(ctx1));
    const byTooth = [];
    for (const o of ops) {
      let g = byTooth.find((x) => x.t === o.t);
      if (!g) { g = { t: o.t, words: [] }; byTooth.push(g); }
      const w = o.k === 'x' ? (o.field === 'bop' && T[o.t].bop[o.k] ? '出血' : flagWord(o, T)) : o.field === 'bop' && T[o.t].bop[o.k] ? POS[o.k[1]] : `${POS[o.k[1]]} ${flagWord(o, T)}`;
      if (!g.words.includes(w)) g.words.push(w);
    }
    // 出血を付けた・歯だけ言ったときは声で返さない（ポッは bopCue で歯ごとに鳴る）。声の間は聞き取りを止めるので、続けて話すと切れていた（2026-12-13 利用者の希望）
    // 声で返すのは、出血を外した・排膿にしたときだけ（回数が少なく、確かめたい操作）
    for (const g of byTooth) {
      const fw = g.words.filter((w) => !Object.values(POS).includes(w) && w !== '出血');
      if (fw.length) words.push(reply === 'full' && g.t ? `${toothName(g.t)} ${fw.join(' ')}` : `${g.t % 10}番 ${fw.join(' ')}`);
    }
  }
  if (words.length) items.push({ reply: true, text: words.join('、') });
  else if (ops.length && guideOn('echo')) {
    const byTooth = [];
    for (const o of ops) {
      let g = byTooth.find((x) => x.t === o.t);
      if (!g) { g = { t: o.t, words: [] }; byTooth.push(g); }
      const w = o.k === 'x' ? flagWord(o, T) : o.field === 'bop' && T[o.t].bop[o.k] ? POS[o.k[1]] : `${POS[o.k[1]]} ${flagWord(o, T)}`;
      if (!g.words.includes(w)) g.words.push(w);
    }
    items.push({ text: byTooth.map((g) => `${g.t % 10}番 ${g.words.join(' ')}`).join('、') });
  }
  if (fails.length && guideOn('fail')) items.push({ tone: 'buzz', text: fails.join('。') }); // 言い直すことは最後に伝える
  return items;
}

function renderVoice() {
  const b = $('#mic');
  if (b) { const on = voice.on && voice.mode !== 'bop'; b.classList.toggle('rec', on); b.textContent = on ? '● 聞き取り中' : '🎤 ポケット'; }
  const bb = $('#micbop');
  if (bb) { const on = voice.on && voice.mode === 'bop'; bb.classList.toggle('rec', on); bb.textContent = on ? '● 聞き取り中' : '🎤 出血'; }
  const v = $('#voicebar');
  if (!v) return;
  v.hidden = !voice.on && !voice.msg && !voice.warn;
  const ch = $('#chart');
  if (ch) ch.classList.toggle('voiceon', voice.on && voice.mode === 'ppd');
  placeBopTag();
  // iPhone：聞き取り中は下のボタンの欄をたたんで、チャートを大きく（2026-11-15 利用者の希望。iPad は CSS で変えない）。帯の「▲ ボタン」で出せる
  const edEl = document.querySelector('.editor');
  if (edEl) {
    if (!voice.on) voice.padOpen = false;
    const was = edEl.classList.contains('vfull') && !edEl.classList.contains('padopen');
    edEl.classList.toggle('vfull', voice.on);
    edEl.classList.toggle('vmob', voice.on && voice.mode === 'mob'); // 動揺モード：下の「入力中」の行は帯と同じなので隠す（iPad横でチャートがはみ出さないように）
    edEl.classList.toggle('padopen', !!voice.padOpen);
    if (was !== (voice.on && !voice.padOpen)) requestAnimationFrame(() => followCursor());
  }
  v.classList.toggle('warn', !!voice.warn);
  // 話してよいか（聞いている／案内中）と、次に入る場所を大きく出す。画面をちらっと見ただけで分かるように
  const waiting = voice.on && (guiding || voice.paused);
  const state = !voice.on ? '' : waiting
    ? `<span class="vstate wait">🔈 ${voice.speaking ? `「${esc(voice.speaking)}」` : '案内中'}<small>待って</small></span>`
    : '<span class="vstate live"><i></i>どうぞ</span>';
  const c = ed.seq && ed.seq[ed.cur];
  const jumpFree = isJump() && !voice.specTooth; // 飛び飛びで、まだ場所が決まっていない（歯を言う・押して選ぶと決まる）
  const where = voice.on && voice.mode === 'ppd' && c && ed.exam
    ? `<span class="vwhere"><small>${isJump() ? '今' : '次'}</small>${jumpFree ? '<b>歯と場所をどうぞ</b>' : voice.toothSel ? `${toothName(voice.toothSel.t)}<b>${sideName(voice.toothSel.t, voice.toothSel.side)}</b><small>部位をどうぞ</small>` : voice.endedSite ? '全部位 入力済み' : `${toothName(c.t)}<b>${c.k === 'x' ? 'ポケット' : `${sideName(c.t, c.k[0])} ${POS[c.k[1]]}`}</b>`}</span>` : '';
  // 順に：数字を入れてカーソルが次の歯へ進んだあとも、「前・奥」は入れた歯（今の歯）で動く。カーソルの歯と違うときだけ帯に出す
  const st = voice.specTooth;
  const nowTooth = voice.on && voice.mode === 'ppd' && c && st && st.t !== c.t && (st.kind === 'tap' || st.cur === ed.cur) && !isBasic(ed.exam || {})
    ? `<span class="vnow"><small>前・奥は</small>${toothName(st.t)}</span>` : '';
  // 出血モード：今のエリアを小さな地図（上から 上顎頬側・口蓋側・下顎舌側・頬側、左が患者の右）と大きな文字で。地図を押すとエリアを替える
  let bopArea = '';
  if (voice.on && voice.mode === 'bop' && voice.ctx) {
    const c = voice.ctx, basicEx = isBasic(ed.exam || {});
    const rows = basicEx ? [[1, 2], [4, 3]].map((qs) => qs.map((q) => [q, c.side])) : [[[1, 'b'], [2, 'b']], [[1, 'l'], [2, 'l']], [[4, 'l'], [3, 'l']], [[4, 'b'], [3, 'b']]];
    const cell = ([q, sd]) => `<i class="${c.q === q && (basicEx || c.side === sd) ? 'on' : ''}" data-varea="${q}${sd}"></i>`;
    const tooth = voice.bopTooth && Math.floor(voice.bopTooth / 10) === c.q ? `<small>${voice.bopTooth % 10}番</small>` : '';
    bopArea = `<span class="vctx"><span class="vmap${basicEx ? ' b4' : ''}">${rows.map((r) => r.map(cell).join('')).join('')}</span><b>${ctxLabel(c)}</b>${tooth}</span>`;
  }
  if (voice.on && voice.mode === 'mob') { // 動揺モード：今のブロックと、度数を待っている歯
    const q = (voice.ctx || { q: 1 }).q;
    bopArea = `<span class="vctx"><b>動揺度 ${QNAME[q]}</b>${voice.mobTooth ? `<small>${voice.mobTooth % 10}番：度数をどうぞ</small>` : ''}</span>`;
  }
  const recent = voice.on && voice.recent && voice.recent.length
    ? `<span class="vrecent"><small>最近</small>${voice.recent.map((x) => `<i>${esc(x.site)} <b>${esc(x.val)}</b></i>`).join('')}</span>` : '';
  v.innerHTML = `<div class="vrow vtop">${state}${where}${bopArea}${nowTooth}${recent}${voice.warn ? `<span class="vwarn">⚠ ${esc(voice.warn)}</span>` : ''}</div>
    <div class="vrow vbot"><span class="vm">${voice.msg}</span>${voice.interim ? `<span class="vi">${esc(voice.interim)}…</span>` : ''}
    ${voice.mode === 'ppd' && !isBasic(ed.exam || {}) ? `<button class="tool undo vjump${isJump() ? ' on' : ''}" id="vjump" title="入れ方を切り替える">${isJump() ? '↔ 飛び飛び' : '→ 順に'}</button>` : ''}<button class="tool undo vpad" id="vpad" title="下のボタンを出す・たたむ">${voice.padOpen ? '▼ たたむ' : '▲ ボタン'}</button><button class="tool undo vlogbtn vng" id="vng" title="今の聞き取りは違う">✕ 違う</button><button class="tool undo" id="vhelp">？ 話し方</button><button class="tool undo" id="vmute">${voice.muted ? '🔇 案内オフ' : '🔈 案内'}</button><button class="tool undo" id="vlog">聞き取りの記録</button><button class="tool undo" id="vtest">読み上げテスト</button></div>
`;
  v.querySelectorAll('[data-varea]').forEach((el) => (el.onpointerdown = (e) => {
    e.preventDefault();
    const q = Number(el.dataset.varea[0]), sd = el.dataset.varea[1];
    voice.ctx = { q, side: sd }; voice.bopTooth = null; voice.ctxCue = `${q}${sd}`;
    refresh(); renderVoice();
    if (guideOn('area')) guide([{ tone: 'chime', ...(replyMode() !== 'tone' ? { text: ctxLabel(voice.ctx) } : {}) }]);
  }));
  $('#vmute').onclick = () => { voice.muted = !voice.muted; if (voice.muted) { guideQ.length = 0; try { speechSynthesis.cancel(); } catch { /* なし */ } } renderVoice(); };
  $('#vlog').onclick = showVoiceLog;
  $('#vtest').onclick = showVoiceTest;
  $('#vhelp').onclick = showVoiceHelp;
  $('#vng').onpointerdown = (e) => { e.preventDefault(); markLastVoiceNG(); };
  $('#vpad').onpointerdown = (e) => { e.preventDefault(); voice.padOpen = !voice.padOpen; renderVoice(); }; // 話している間は帯が描き直されるので、押した瞬間に
  if ($('#vjump')) $('#vjump').onpointerdown = (e) => {
    e.preventDefault();
    ed.jumpPick = !isJump();
    undoProv(); voice.pendingSpec = null;
    if (!isJump()) { voice.toothSel = null; voice.specTooth = null; refresh(); } // 順にへ替えたら、飛び飛びで選んだ歯（3マスの囲み）を外し、数字をカーソルから入れる（2026-12-19）
    voiceMsg(startHint());
    if (voice.on && guideOn('start')) guide([{ tone: 'chime', text: isJump() ? '飛び飛び。歯と場所をどうぞ' : `順に。${siteSpeech(ed.seq[ed.cur])}から` }]);
  };
}
// 音声入力の言い方の決まり（2026-12-21）。アプリの「話し方」と、見返す用のまとめ（HTML・PDF）は、この1つから作る
const VOICE_RULES = [
  { h: '1. モードと基本の操作', rows: [
    ['「ポケットモード」「出血モード」「動揺モード」', 'モードを切り替える'],
    ['「今どこ」', '今の場所を声で答える'],
    ['「停止」', '聞き取りを止める'],
    ['「取り消し」', '最後に入れた<b>歯1本分</b>を取り消す（動揺度の「残り全部 0」は全部）'],
  ] },
  { h: '2. ポケットの入れ方（順に・飛び飛び）', note: '検査を開いたときに自動で選びます。帯のボタンで切り替え。', rows: [
    ['<b>→ 順に</b>「3 3 4」', '空のチャート向け。今の場所から順に入れて進む'],
    ['順に「左下」「左下 舌側」', 'そのブロックの測る順番の最初へ（側を言わなければ頬側）'],
    ['「舌側」「頬側」だけ', '今の歯のまま、その側へ。飛び飛びで範囲を選んだ直後は、その範囲の反対側を選び直す（「左上」のあと「舌側」→左上 口蓋側）'],
    ['<b>↔ 飛び飛び</b>', 'ほぼ入力済みの検査向け。場所を決めてから数字。入れてもカーソルはその場所に残る'],
    ['「次」「戻る」', '順に：1部位ずつ／飛び飛び：ブロックごと（その言葉だけを言ったとき）'],
  ] },
  { h: '3. 範囲から言う（おすすめ）', note: '1回に話す言葉が短くなり、聞き違いが減ります。', rows: [
    ['「右上 頬側」→「7番 近心 4」', '範囲を決めてから、番号・部位・数字'],
    ['「6 遠心 4」', '今のブロックの6番 遠心に4（部位の言葉のすぐ前の数字は歯の番号）'],
    ['「右上7番 頬側 近心 4」<br>「右上7 頬側 近心 4」<br>「右上 頬側 7番 近心 4」', 'どの順番でも入る（続けて言っても入る）'],
    ['「近心 4 遠心 3」', '部位のあとの数字は深さ'],
  ] },
  { h: '4. 歯だけ言ったとき', rows: [
    ['飛び飛び「7番」「右下7」', 'その歯の測る順番の最初の部位を選ぶ（声で「右下7 頬側 近心から」）'],
    ['→「4」「4 3 3」', 'そこから入る。部位の数より多いと入れない（隣の歯にはみ出さない）'],
    ['→「遠心 4」', '言った部位に入る'],
    ['順に「右上6」', 'その歯へ移って3マスを囲む。続けて部位を言うか、数字3つでその歯に順に'],
  ] },
  { h: '5. 出血・排膿（ポケット中）', note: 'プラスは<b>出血した部位の数字のすぐあと</b>に。数字を全部言い終えてからだと、最後の部位にしか付きません。', rows: [
    ['「3 3 4 プラス」', '最後の4の部位に出血'],
    ['「3 プラス 3 4」', '最初の3の部位に出血'],
    ['「排膿」「マイナス」', '直前の部位に排膿・出血を外す'],
    ['同じブロック「7 遠心 プラス」', '7番 遠心に出血。カーソルは今の場所に残る（「7 遠心 4 プラス」で深さも）'],
    ['別のブロック「左上6 口蓋側 近心 プラス」', '歯の名前から言うと、カーソルは今の場所に残る'],
    ['「左上 口蓋側 6 近心 プラス」', '範囲から言うと、カーソルはそのブロックへ移る（そのブロックを測るとき）'],
  ] },
  { h: '6. 言い直し・場所の指定', rows: [
    ['「5番 中央 4」', '<b>言い直し</b>：直前に入れたエリアの5番。順にでは入れたあと元の場所に戻る'],
    ['「右上6 口蓋側 近心 5」', '場所を指定して1か所入れる（続けて「遠心 4」で同じ歯）'],
    ['「左上7 うら まえ 4」', '「左上7 口蓋側 近心 4」と同じ'],
    ['チャートを押す →「4 4 4」', '押した所から入れる'],
  ] },
  { h: '7. 出血モード・動揺度', rows: [
    ['「出血モード」', 'ポケットを測っていた範囲から始める（次の範囲に移ったばかりで数字がなければ、直前の範囲）。「ポケットモード」で元のカーソルへ戻る'],
    ['出血「右上 頬側」', '入れる列を決める（「口蓋側」だけで反対側へ）'],
    ['出血「7 遠心 近心」「3 全部」', '今の列の7番に出血・3番の3部位すべてに出血'],
    ['出血「マイナス」「排膿」', '直前の分を外す・排膿にする'],
    ['「右下6 動揺 1」', 'どのモードでも動揺度だけ入れる（カーソルは動かない）'],
    ['「動揺モード」→「右下 7 2」「6 1」', '歯の番号と度数（0〜3）。番号と度数を分けて言ってもよい'],
    ['「残り全部 0」', '空いている歯をまとめて0（「取り消し」1回で全部戻る）'],
  ] },
  { h: '8. 聞き取られやすいコツ', rows: [
    ['7は「なな」、4は「よん」', '「しち」「し」は1や別の言葉になりやすい'],
    ['「まえ・なか・おく」「おもて・うら」', '近心・中央・遠心、頬側・口蓋側（舌側）の代わりに言える'],
    ['「口蓋側」「舌側」', 'どちらを言っても同じ。上の歯は口蓋側、下の歯は舌側として入る（「右上 舌側」→右上 口蓋側）'],
    ['声かけ', '「はい」「失礼します」「開けてください」などは入力しない'],
    ['聞き違いに気づいたら', '帯の「✕ 違う」で記録に×。直すときは「取り消し」。「完了」のとき、言い直した組を「覚える」か聞きます'],
  ] },
];
function voiceRulesHTML(row) {
  const sec = (r) => `<section><h3>${r.h}</h3>${r.note ? `<p class="vhnote">${r.note}</p>` : ''}<table>${r.rows.map(([a, b]) => row(a, b)).join('')}</table></section>`;
  return `<div class="vhcols">${VOICE_RULES.map(sec).join('')}</div>`;
}
// 話し方（音声入力の言い方の決まり）
function showVoiceHelp() {
  const row = (say, what) => `<tr><td class="say">${say}</td><td>${what}</td></tr>`;
  openDialog(`<div class="dlg-body vhelp"><h2>音声入力の言い方の決まり</h2>
    ${voiceRulesHTML(row)}
    <h3>音の意味</h3><div class="vhsounds">
      <span><b>ポッ</b>次の歯に移った（出血：歯が入った）</span>
      <span><b>チャイム</b>エリアの区切り。<u>声の案内が終わってから</u>続きを話す</span>
      <span><b>ブー</b>入らなかった。案内のとおり言い直す</span>
      <span><b>ピピッ</b>深い値（9以上・前回より3以上深い）。入れたので、橙の所を確かめる</span>
      <span><b class="ok">● どうぞ</b>聞いています</span><span><b class="ng">🔈 待って</b>案内中（話しても入りません）</span></div>
    <p class="sub">声で入った所は少しのあいだ青く光ります。聞き間違いに気づいたら、帯の「✕ 違う」を押すと聞き取りの記録に × が付きます（直すときは「取り消し」）。続けて話してかまいません。黙ったとき（初期1秒）・エリアの区切り・部位を指定して入れたときに、そこまでを確定します。声の案内（「次、左上頬側」など）が流れている間は「待って」になるので、終わってから話してください。音（ポッ・チャイム）の間は話し続けて大丈夫です。</p>
    <div class="dlg-actions"><div class="grow"></div><button class="btn primary" data-close>閉じる</button></div></div>`, true);
}

// 患者さんへの声かけ。入力の言葉ではないので、聞き取った文から黙って取り除く（2026-11-14 利用者の希望。「はい」で警告が鳴っていた）
const CHATTER = /はい(?!のう|膿)|ハイ|失礼(?:します|しました|いたします)?|しつれいします|お疲れ(?:さま|様)(?:でした)?|おつかれさま(?:でした)?|楽に(?:して)?(?:ください)?|らくに(?:して)?(?:ください)?|お口を?|(?:もう少し|もうちょっと)?(?:開けて|あけて|閉じて|とじて|閉めて|しめて)(?:ください)?|ゆすいで(?:ください)?|うがい(?:して)?(?:ください)?|大丈夫(?:です|ですか|だよ|ですよ)?|だいじょうぶ(?:です)?|痛(?:かったら|ければ|いときは|い時は)(?:左?手を)?(?:上げて|あげて)?(?:ください)?|風が出ます|水が出ます|椅子を?(?:倒し|起こし)ます|(?:倒し|起こし)ます|ください|お願いします|おねがいします/g;
// 「やめて」「しないで」が入った長い文は、患者さんとの会話なので何も入れない（「やめてよ午後しないで」が5遠心に入った。2026-12-27）
const CHAT_SENT = /やめて|しないで/;
const stripChatter = (s) => (s.replace(/[\s、。,.!?！？]/g, '').length >= 9 && CHAT_SENT.test(s) ? '' : s.replace(CHATTER, ' '));
// 聞き取った文字を、入力の指示（トークン）に分ける
const KD = { '〇': 0, '零': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const SPEECH_FIX = [
  [/みぎうえ|右へ|右え|みぎえ|右手|UA(?![a-zA-Z])/g, '右上'], [/ひだりうえ|左へ|左え|ひだりえ|左手|ひな上|ひなうえ/g, '左上'], [/依頼し?た/g, '左下'], [/みぎした/g, '右下'], [/ひだりした|ひな下|ひなした/g, '左下'],
  [/([1-8])0,000/g, '$1万'], [/([1-8])\s*万/g, '$1番'], // 「7番 遠心」→「7万円新」「70,000」：数字のあとの「万」は「番」
  [/1\s*日/g, '1 1'], // 「1 1 1」→「1日1」「1 1日」
  // 近心・遠心・中央の言いかえ（聞き取りやすい日常の言葉）：まえ＝近心、なか＝中央、おく＝遠心。「7 おく」は「7億」と聞こえることがある
  [/おもて|オモテ|表(?!示)/g, '頬側'], [/うら|ウラ|裏/g, '口蓋側'], // 頬側＝おもて、口蓋側・舌側＝うら（言いやすい言葉。下の歯の「うら」は舌側になる）
  [/真ん中|まんなか|まん中|マンナカ/g, '中央'], // 「なか」より先に（「まん中央」にならないように）
  [/(左|右)辺/g, '$1上'], [/イオン/g, '4'], [/置く/g, '遠心'], [/栄伸|栄進|栄真/g, '遠心'], [/勤診|金診|近診/g, '近心'], [/(右上|左上|右下|左下)\s*地位/g, '$1 1'], // 2026-11-15 夕方の記録（イオン＝よん、置く＝おく、栄進＝遠心、参勤診＝3 近心、左下地位＝左下1）
  [/右右(?=\s*[1-8一二三四五六七八])/g, '右上'], [/心身/g, '近心'], [/大久保/g, '遠心5'], [/^\s*子\s*$/g, '5'], // 2026-11-15 の記録（「右右6」「心身」「大久保」＝奥5、「子」＝5）
  // 2026-12-05 の記録：「左上」→「左エ・左英・左目・左腕」、「左上5」→「左英語」、「左上6」→「左エロ」、「左下」→「左歯科」、「右上1」→「右上地」、「6番」→「6枚」
  [/(左|右)英語/g, '$1上5'], [/(左|右)エロ/g, '$1上6'], [/(左|右)(?:エ|英|目|腕)/g, '$1上'], [/(左|右)歯科/g, '$1下'],
  [/(右上|左上|右下|左下)\s*地(?!位)/g, '$1 1'], [/([1-8])\s*枚/g, '$1番'], [/交番/g, '5番'],
  [/よし血\s*モード/g, '出血モード'], // 2026-12-19 の記録
  [/どうよう|ドウヨウ|同様|動揺度/g, '動揺'], // 動揺度を声で（2026-12-20）
  [/(出血|ポケット|動揺)\s*(?:マート|モート|モー[トド]?|もーど|マード)/g, '$1モード'], [/^\s*ポケモン\s*$/g, 'ポケットモード'], // 2026-12-13 夜の記録（「出血マート」で今の場所に出血＋が入っていた）
  [/てまえ|手前|まえ|マエ|前(?!部)/g, '近心'], [/おく|オク|奥|億|後ろ|うしろ|ウシロ/g, '遠心'], [/なか|ナカ|中(?![央王応を])/g, '中央'], // 後ろ＝遠心（2026-12-13 確認）
  // 部位の言葉の聞き間違い。「聞き取りの記録」で見つかったものを元に、音の組み合わせで読み替える
  [/(右上|左上|右下|左下)?\s*([1-8])?\s*([5五後高口公校甲工交好向広])?\s*倍速/g, (m, q, d, pre) => (q ? `${q}${d || ''} 口蓋側` : `${pre && d ? d : ''} 口蓋側`)],
  [/(右上|左上|右下|左下)?\s*([1-8])?\s*([5五後高口公校甲工交好向広])?\s*階/g, (m, q, d, pre) => (!pre && d !== '5' ? m : q ? `${q}${d || ''} 口蓋側` : `${pre && d ? d : ''} 口蓋側`)], // 「5階」＝口蓋側
  // 2026-12-19 の記録：「左上 頬側」→「吉田りえ足」「吉田利益教則」「石田りえ教則」「吉田龍馬教祖」「吉左右強速」、頬側→「行足」「（右下）で足」、舌側→「喘息」
  [/[吉石]田\s*(?:りえ|リエ|理恵|利恵|利益|龍馬|竜馬|りょうま)|吉左右/g, '左上 '], [/(右上|左上|右下|左下)\s*で?\s*足/g, '$1 頬側'],
  [/頰側|ほお側|ほおがわ|頬がわ|きょうそく|右足|[教協共強胸京凶狭恐鏡境競秒驚予行][側則速測即息足束底職祖]/g, '頬側'],
  [/甲甲|甲賀|高賀|工場|こうが(?!い)/g, '口蓋側'], // 2026-11-14 の記録（「甲賀園新4」「甲甲園44」「工場MC 4」）
  [/こうがい(?:側|そく|がわ)|口蓋がわ|[口公甲高校構郊工交広向好号後][外害蓋府布付凱街](?:側|そく|即|則|速|測|足|束|息)?/g, '口蓋側'],
  [/ぜっそく|ぜつそく|舌がわ|したがわ|喘息|[舌絶接結][側速息則測足束底触]|絶食/g, '舌側'],
  [/(^|[^A-Za-z])[NM]C(?![A-Za-z])/g, '$1近心'], [/妊娠|にんしん/g, '近心'], // 2026-11-14 の記録（「倍速NC 4」「工場MC 4」「妊娠4」）。後ろ読み（?<!）は Safari 16.4 より前で読めずアプリ全体が止まるので使わない
  [/ごき心|ご自身|後自身/g, '5 近心'], [/[1一]?杯の|排尿/g, '排膿'], [/^\s*[-−－]\s*$/g, 'マイナス'], // 2026-12-27 の記録（「ごき心」「ご自身」＝5近心、「排尿」「杯の」＝排膿、「-」だけ＝マイナス）
  [/きんしん|PC|ピーシー|検診|健診|検心|けんしん|[禁近金謹筋均菌勤][親心震振身新信森慎止進鍼神]/g, '近心'], [/[遠延円炎園援演塩]後/g, '遠心 5'], [/えんしん|えいしん|エイシン|[遠延円炎園援演塩]\s*[CＣシ](?![a-zA-Z])|[遠延円炎園援演塩返変雲俺][心伸信陣進身親新震振鍼神]/g, '遠心'], [/真ん中|まんなか|ちゅうおう|[中注宙柱忠][王央応を]|(側)王/g, (m, sd) => (sd ? sd + '中央' : '中央')],
  [/禁\s*(?=遠心)/g, '近心 '], // 「禁遠心」＝近心の聞き落とし＋遠心
  [/[合轟](?=\s*(?:近心|遠心|中央))/g, '5 '], [/^\s*を(?=\s*(?:近心|遠心|中央))/g, '5 '], [/(近心|遠心|中央)\s*用/g, '$1 4'], [/涙(?=\s*(?:近心|遠心|中央))/g, '7 '], [/([1-8])\s*金\s*\1(?![0-9])/g, '$1 近心'], [/([1-8])\s*[金親](?=\s|$)/g, '$1 近心'], [/労金/g, '5 近心'], [/^\s*(?:岸|石井)さん\s*$/g, '近心 3'], [/板金/g, '番 近心'], [/番\s*[金親禁](?=\s|$)/g, '番 近心'], [/番\s*円(?=\s|$)/g, '番 遠心'], // 2026-12-27 14:13 の記録（「岸さん」「石井さん」＝近心3、「5」のあと「板金」） // 2026-12-27 の記録（「3円信用」＝3遠心4（用＝よん）、「合禁止」「轟禁止」＝5近心、「涙金親」＝7近心、「7金」＝7近心）
  [/ぷらす|\+|クラス|グラス|ブラス/g, 'プラス'], [/ぜんぶ|全部|前部/g, '全部'], [/まいなす/g, 'マイナス'], [/はいのう|排のう/g, '排膿'],
];
// 数字の読み。読みだけでできている部分（ひらがな・カタカナ・同じ音の漢字の並び）に限って数字に直す
const KANA_NUM = [['きゅう', '9'], ['じゅういち', ' 11! '], ['じゅうに', ' 12! '], ['じゅう', ' 10! '], ['いち', '1'], ['よん', '4'], ['さん', '3'], ['ろく', '6'],
  ['なな', '7'], ['しち', '7'], ['な', '7'], ['はち', '8'], ['ぜろ', '0'], ['に', '2'], ['ご', '5'], ['く', '9']];
const HOMOPHONE = { 市: '1', 似: '2', 煮: '2', 酸: '3', 参: '3', 産: '3', 散: '3', 予: '4', 後: '5', 語: '5', 碁: '5', 誤: '5', 録: '6', 蜂: '8', 鉢: '8', 号: '5', 日: '1', 急: '9', 級: '9', 球: '9', 灸: '9' };
const toHira = (t) => t.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
function kanaToDigits(run) {
  let out = '', i = 0;
  const h = toHira(run);
  while (i < h.length) {
    const hit = KANA_NUM.find(([w]) => h.startsWith(w, i));
    if (!hit) return null;
    out += hit[1] + ' ';
    i += hit[0].length;
  }
  return out;
}
function readNumbers(s) {
  s = s.replace(/[\u3041-\u3096\u30a1-\u30fcー]+/g, (run) => kanaToDigits(run.replace(/ー/g, '')) ?? run);
  s = s.replace(/[\u4e00-\u9fff]+/g, (run) => ([...run].every((c) => HOMOPHONE[c]) ? [...run].map((c) => HOMOPHONE[c]).join(' ') : run));
  return s;
}

function tokenizeSpeech(raw, opt = {}) {
  let s = stripChatter(raw.normalize('NFKC'));
  for (const f of myFixList()) if (f.from) s = s.replace(myFixRe(f.from), f.to); // 自分で登録した読み替え（端末ごと。アプリの読み替えより先）
  for (const [re, to] of SPEECH_FIX) s = s.replace(re, to);
  s = s.replace(/(右上|左上|右下|左下|頬側|口蓋側|舌側|近心|遠心|中央|全部|プラス|マイナス|排膿)/g, ' $1 '); // 言葉の区切りをはっきりさせる
  s = readNumbers(s);
  s = s.replace(/十([一二])?/g, (m, d) => ` ${10 + (d ? KD[d] : 0)}! `); // 「十」「十一」「十二」は2桁の数
  s = s.replace(/[〇零一二三四五六七八九]/g, (c) => KD[c]);
  s = s.replace(/[百千]/g, '');
  s = s.replace(/([1-8])\s*([番晩盤版])/g, ' $1$2 '); // 「335番」でも「5番」を前の数字と分ける
  const re = new RegExp([
    '(?<q>右上|左上|右下|左下)\\s*の?\\s*(?<qd>[1-8])(?:\\s*[番晩盤版])?', // 歯（右上7など。「右上4番」の番も歯の名前の一部）
    '(?<half>(?:右|左)(?![上下])\\s*[1-8])', // 上下が抜けた歯（右8など）
    '(?<quad>右上|左上|右下|左下)', // 番号のないブロック名（出血だけモードでは列の指定）
    '(?<ban>[1-8])\\s*[番晩盤版]', // 「5番」＝今のエリアの5番（出血モードでは歯の番号の数字と同じ）
    '(?<mode>出血モード|ポケットモード|動揺モード)', '(?<mobw>動揺)', '(?<where>今どこ|いまどこ|現在地|どこ)',
    '(?<side>頬側|口蓋側|舌側)', '(?<pos>近心|遠心|中央)', '(?<all>全部)',
    '(?<plus>プラス|出血)', '(?<minus>マイナス)', '(?<pus>排膿)', '(?<num>\\d+!?)',
    '(?<undo>取り消し|取消し?|とりけし|取り消す)', '(?<prev>戻る|もどる)', '(?<next>進む|すすむ|次|つぎ|スキップ)', '(?<stop>停止|ストップ|終了)',
  ].join('|'), 'g');
  const QB = { 右上: 1, 左上: 2, 左下: 3, 右下: 4 };
  const toks = [];
  let m, end = 0, hit = 0; // hit＝入力の言葉として読めた文字の数
  // 読めずに残った「左」「右」「番」は、歯の名前の聞き違い（「左エロ番」＝左上6番）。捨てると今の歯に入るので印を残す（2026-12-13）
  let lostTooth = -1;
  const lost = (gap) => { if (lostTooth < 0 && /[左右番]/.test(gap)) lostTooth = toks.length; };
  while ((m = re.exec(s))) {
    const g = m.groups;
    lost(s.slice(end, m.index));
    hit += m[0].replace(/[\s!]/g, '').length;
    // 数字のあとに読めない言葉（「さささ」など）があれば印を残す。後ろに数字が続くと部位がずれるため、そこで止める
    if (toks.length && toks[toks.length - 1].type === 'num' && /\p{L}/u.test(s.slice(end, m.index))) toks.push({ type: 'junk' });
    end = m.index + m[0].length;
    if (g.q) toks.push({ type: 'tooth', t: QB[g.q] * 10 + Number(g.qd) });
    else if (g.half) toks.push({ type: 'badtooth' });
    else if (g.quad) toks.push({ type: 'quad', q: QB[g.quad] });
    else if (g.ban) toks.push({ type: 'num', vals: [Number(g.ban)], ban: true });
    else if (g.mode) toks.push({ type: 'mode', mode: g.mode.startsWith('出血') ? 'bop' : g.mode.startsWith('動揺') ? 'mob' : 'ppd' });
    else if (g.mobw) toks.push({ type: 'mobw' });
    else if (g.where) toks.push({ type: 'where' });
    else if (g.side) toks.push({ type: 'side', side: g.side === '頬側' ? 'b' : 'l' });
    else if (g.pos) toks.push({ type: 'pos', pos: { 近心: 'm', 遠心: 'd', 中央: 'c' }[g.pos] });
    else if (g.all) toks.push({ type: 'all' });
    else if (g.plus) toks.push({ type: 'flag', field: 'bop', val: true, label: '出血＋' });
    else if (g.minus) toks.push({ type: 'flag', field: 'bop', val: false, label: '出血なし' });
    else if (g.pus) toks.push({ type: 'flag', field: 'pus', val: true, label: '排膿' });
    else if (g.num) {
      const d = g.num;
      const vals = [];
      if (d.endsWith('!')) vals.push(Number(d.slice(0, -1)));
      else if (opt.mob) for (const ch of d) vals.push(Number(ch)); // 動揺度：0も入る（「6 0」）
      else for (let i = 0; i < d.length; i++) {
        // 数字が続いたら1桁ずつ別の部位。「10」だけは10mm（0mmはないため）
        if (d[i] === '1' && d[i + 1] === '0') { vals.push(10); i++; } else if (d[i] !== '0') vals.push(Number(d[i]));
      }
      if (vals.length) toks.push({ type: 'num', vals });
    } else if (g.undo) toks.push({ type: 'undo' });
    else if (g.prev) toks.push({ type: 'prev' });
    else if (g.next) toks.push({ type: 'next' });
    else if (g.stop) toks.push({ type: 'stop' });
  }
  lost(s.slice(end));
  // 入れる言葉（数字・部位・側・出血など）があるときだけ。「右の天使の…」のような会話はそのまま無視する
  if (lostTooth >= 0 && toks.slice(lostTooth).some((t) => ['num', 'pos', 'side', 'all', 'flag'].includes(t.type))) toks.splice(lostTooth, 0, { type: 'badtooth' });
  // 「どこ」だけは、その言葉だけのとき（「お兄さんどこ行く」で今の場所を読み上げていた。2026-11-15）
  if (toks.some((t) => t.type === 'where') && !/今どこ|いまどこ|現在地/.test(s) && s.replace(/どこ|[\s、。,.!?！？]/g, '')) return toks.filter((t) => t.type !== 'where');
  // 会話の中の数字を拾わない：数字しか読めず、読めない文字のほうが多い文（「お母さんに渡して」→ 3・2 が入っていた。2026-11-15）
  const rest = s.replace(/[\s、。,.!?！？]/g, '').length - hit;
  if (toks.length && toks.every((t) => t.type === 'num' && !t.ban) && rest >= 2 && rest > hit) return [];
  // 「次」「戻る」「停止」は、その言葉だけを言ったときだけ（「次は〜」「次の…」のような声かけでカーソルが動かないように）
  const CTRL = ['prev', 'next', 'stop'];
  if (toks.some((t) => CTRL.includes(t.type)) && s.replace(/進む|すすむ|次へ?|つぎ|スキップ|戻る|もどる|停止|ストップ|終了/g, '').replace(/[\s、。,.!?！？]/g, '')) return toks.filter((t) => !CTRL.includes(t.type));
  return toks;
}

// 数字の読み（さん・よん・に・ご…）に出てくる音だけでできた言葉か
function looksLikeNumbers(raw) {
  const h = toHira(stripChatter(raw.normalize('NFKC'))).replace(/[\s、。,.!?！？]/g, '');
  return h.length >= 2 && /^[さんよいにごろくなはちきゅうしぜみーおう]+$/.test(h);
}
const shortSite = (s) => (s.k === 'x' ? toothName(s.t) : `${toothName(s.t)}${sideName(s.t, s.k[0])[0]}${POS[s.k[1]][0]}`);
// 音声の取り消しは「最後の歯1本分」ずつ。エリアごとに確定するので、1回で1エリア分（21部位）が消えないように
function popVoiceUndo() {
  voice.session = null; // 文の途中で取り消したら、あとでiPadが書き換えても入れ直さない（言い直しを頼む）
  const last = voice.hist.pop();
  if (!last || !last.length) return null;
  const lt = last[last.length - 1].t;
  let i = last.length;
  while (i > 0 && last[i - 1].t === lt) i--;
  const part = last.slice(i), rest = last.slice(0, i);
  if (rest.length) voice.hist.push(rest);
  undoVoiceOps(part);
  return part;
}
function undoVoiceOps(ops) {
  const T = ed.exam.teeth;
  for (const op of [...ops].reverse()) {
    if (op.field === 'mob') { T[op.t].mob = op.old ?? null; if (op.oldCarry) ed.exam.carry.mob[ck(op.t)] = true; continue; }
    if (op.old === undefined) delete T[op.t][op.field][op.k]; else T[op.t][op.field][op.k] = op.old;
    if (op.oldCarry) ed.exam.carry[op.field][ck(op.t, op.k)] = true;
  }
  const i = ed.seq.findIndex((s) => s.t === ops[0].t && s.k === ops[0].k);
  if (i >= 0) {
    ed.cur = i;
    // 取り消した所が「今の歯」。続けて数字だけ言ったら、取り消した所に入れる（先へ進めない）
    voice.specTooth = { t: ed.seq[i].t, side: ed.seq[i].k[0], at: Date.now(), kind: 'move', cur: i };
  }
  voice.endedSite = null;
}

// provisional = 確定前の仮入力。取り消し・移動などの指示を含むときは仮入力しない
// dry = 読み上げテスト用の試し実行（画面・保存・取り消し履歴には触らない）
// 出血だけモード：数字は歯の番号。「右上 頬側」で列を決め、「7 遠心 近心」でその列の部位に出血を付ける
const ctxLabel = (c) => (isBasic(ed.exam) ? QNAME[c.q] : `${QNAME[c.q]} ${c.side === 'b' ? '頬側' : c.q <= 2 ? '口蓋側' : '舌側'}`);
// 出血モードの数字は歯の番号なので、漢字の「後」1文字は遠心（「左下4 後」「後」）。「左下後」のように上・下のすぐ後は 5番のまま（2026-12-13）
// 2026-12-13 夜の記録：「後後」＝5 うしろ、「午後6前」＝5 うしろ 6 まえ、「1円に禁止」＝1 遠心 2 近心、「よく後ろ」＝6 うしろ。後ろに部位の言葉や番が続く「後」は5
const BOP_AFTER5 = /^\s*(?:後|うしろ|ウシロ|遠|返|延|円|炎|園|栄|近|禁|勤|金|謹|参|前|まえ|番|ばん|晩|中|なか)/;
const bopBack = (raw) => raw.replace(/禁\s*4(?=\s*[1-8])/g, ' 近心 ').replace(/午後/g, '5 後') // 「8禁47返信」＝8 近心 7 遠心（しん→4）.replace(/よく(?=\s*(?:後|うしろ|遠心|返信|近心|禁止|前|まえ))/g, '6')
  .replace(/([1-8])\s*円(?![新信心神身真進伸鍼震])/g, '$1 遠心 ')
  .replace(/後(?!ろ)/g, (m, off, str) => (/[上下]\s*$/.test(str.slice(0, off)) || BOP_AFTER5.test(str.slice(off + 1)) ? ' 5 ' : ' 遠心 '));
// 動揺度を声で（2026-12-20）。「右下 6 1」「7 2」＝ブロックを決めて 歯の番号→度数。「右下6 1」「6番 1」も。
// 「残り全部 0」（「全部 0」）＝動揺度が空いている歯（欠損を除く）をまとめて0に。度数は0〜3。確定してから入れる（仮入力しない）
// oneShot＝ポケット・出血モードの中で「右下6 動揺 1」と言ったとき（ブロックやモードは変えない）
function handleMobSpeech(raw, provisional, dry, oneShot) {
  if (provisional) return null;
  const toks = tokenizeSpeech(raw, { mob: true });
  const T = ed.exam.teeth, ops = [], done = [], got = [];
  if (!voice.ctx) voice.ctx = { q: 1, side: 'b' };
  let q = voice.ctx.q, pend = oneShot ? null : voice.mobTooth || null, bad = false, undone = false;
  const put = (t, v) => {
    if (T[t].missing) { done.push(`${toothName(t)}は欠損です`); bad = true; return; }
    if (!(v >= 0 && v <= 3)) { done.push(`動揺度は0〜3です（${toothName(t)}に入れていません）`); bad = true; return; }
    ops.push({ t, k: null, field: 'mob', old: T[t].mob, oldCarry: isCarried(ed.exam, 'mob', t) });
    if (!dry) { T[t].mob = v; unCarry(ed.exam, 'mob', t); }
    got.push({ t, v });
  };
  for (let i = 0; i < toks.length; i++) {
    const tk = toks[i];
    if (tk.type === 'quad') { q = tk.q; pend = null; if (!oneShot && !dry) voice.ctx = { q, side: 'b' }; }
    else if (tk.type === 'tooth') { pend = tk.t; q = quad(tk.t); if (!oneShot && !dry) voice.ctx = { q, side: 'b' }; }
    else if (tk.type === 'all') {
      const nx = toks[i + 1];
      if (nx && nx.type === 'num' && nx.vals[0] === 0) {
        i++;
        for (const t of MOB_SEQ) if (!T[t].missing && T[t].mob == null) put(t, 0);
        done.push(got.length ? `残り${got.length}歯を0にしました` : '空いている歯はありません');
        if (!got.length) bad = true;
        got.length = 0; got.push({ all: true });
      } else { done.push('「残り全部 0」のように言ってください'); bad = true; }
    } else if (tk.type === 'num') {
      if (tk.ban) { pend = q * 10 + tk.vals[0]; continue; }
      for (const v of tk.vals) {
        if (pend == null) { if (v >= 1 && v <= 8) pend = q * 10 + v; else { done.push('歯の番号が聞き取れませんでした'); bad = true; } }
        else { put(pend, v); pend = null; }
      }
    } else if (tk.type === 'undo' && !dry) { // 動揺度は、直前に言った分（「残り全部 0」なら全部）をまとめて戻す
      const lastH = voice.hist[voice.hist.length - 1];
      const part = lastH && lastH.length && lastH.every((o) => o.field === 'mob') ? (voice.session = null, voice.hist.pop(), undoVoiceOps(lastH), lastH) : popVoiceUndo();
      undone = true;
      done.push(!part ? '取り消せる入力がありません' : part.length > 1 && part.every((o) => o.field === 'mob') ? `動揺度${part.length}歯を取り消しました` : `${toothName(part[0].t)}の分を取り消しました`);
    }
  }
  if (dry) return { ops, done };
  if (!toks.length) { voice.lastGuide = []; voice.lastResult = '（声かけ・会話として無視）'; renderVoice(); return ops; }
  voice.mobTooth = oneShot ? null : pend;
  const last = got.filter((x) => x.t).pop();
  if (last) ed.mob = MOB_SEQ.indexOf(last.t);
  else if (pend != null && voice.mode === 'mob') ed.mob = MOB_SEQ.indexOf(pend);
  const said = got.map((x) => (x.all ? '' : `${toothName(x.t)} ${x.v}`)).filter(Boolean);
  if (pend != null && !oneShot) done.push(`${toothName(pend)}：度数をどうぞ`);
  voice.lastResult = [said.length ? `動揺度 ${said.join('、')}` : '', ...done].filter(Boolean).join('、') || '入力できる言葉がありませんでした';
  setVoiceResult(raw, said.length ? [`動揺度 ${said.join('、')}`, ...done] : done, voice.lastResult);
  const g = [];
  if (bad || (!ops.length && !undone && pend == null && toks.length)) g.push({ tone: 'buzz', text: done.join('。') || 'もう一度' });
  else if (said.length) g.push({ reply: true, tone: 'pop', text: said.join('、') });
  else if (got.some((x) => x.all)) g.push({ reply: true, tone: 'chime', text: done[0] });
  else if (pend != null && !oneShot) g.push({ tone: 'pop' });
  if (undone && !said.length) g.push({ text: done.filter((d) => /取り消/.test(d)).pop() || '取り消しました' });
  voice.lastGuide = g;
  if (ops.length) { voice.hist.push(ops); ed.undo = { kind: 'voice', ops }; ed.flash = '音声で入力しました'; }
  if (ops.length || undone) touch();
  refresh(); renderVoice();
  return ops;
}
function handleBopSpeech(raw, provisional, dry) {
  const toks = tokenizeSpeech(bopBack(raw));
  if (provisional && (!toks.length || toks.some((t) => ['undo', 'stop'].includes(t.type)))) return null;
  const T = ed.exam.teeth, ctx = voice.ctx;
  const basic = isBasic(ed.exam); // 基本検査：歯の番号を言えば、その歯に出血（部位の言葉はいらない）
  const ctx0 = { ...ctx };
  const ops = [], done = [];
  let teeth = [], posSeen = false, last = [], sawNum = false, sawTooth = false;
  const set = (t, k, field, val) => {
    ops.push({ t, k, field, old: T[t][field][k], oldCarry: isCarried(ed.exam, field, t, k) });
    T[t][field][k] = val;
    unCarry(ed.exam, field, t, k);
  };
  const apply = (poss) => {
    // 文の頭が部位の言葉なら、直前の文で付けた歯の続き（「7 遠心」で確定したあとの「近心」）
    if (!teeth.length && !sawTooth && voice.bopTooth && Math.floor(voice.bopTooth / 10) === ctx.q && !T[voice.bopTooth].missing) teeth = [voice.bopTooth];
    if (!teeth.length) { done.push('歯の番号が聞き取れませんでした。入力していません'); return; }
    voice.bopTooth = teeth[teeth.length - 1];
    const hit = [];
    if (is4(ed.exam) && poss.length === 3) poss = ['d', 'm']; // 4点法の「全部」は近心・遠心（中央は「中央」と言えば付く）
    for (const t of teeth) for (const pos of poss) { set(t, ctx.side + pos, 'bop', true); hit.push({ t, k: ctx.side + pos }); }
    // 同じ歯に続けて付けた部位（「7 遠心 近心」）は、まとめて「直前の分」にする
    last = posSeen && last.length && teeth.length === 1 && last.every((x) => x.t === teeth[0]) ? [...last, ...hit] : hit;
    voice.bopLast = last; // 文を確定したあとの「マイナス」「排膿」にも使う
    posSeen = true;
    done.push(`${teeth.map(toothName).join('・')} ${ctx.side === 'b' ? '頬' : teeth[0] < 30 ? '口蓋' : '舌'}${poss.map((p) => POS[p]).join('・')} 出血`);
  };
  // 前の歯に部位が1つも付かないまま次の歯が来たら、部位の聞き落としとして知らせる
  const dropPending = () => {
    if (teeth.length && !posSeen) done.push(`${teeth.map(toothName).join('・')}の部位が聞き取れませんでした。入力していません`);
    teeth = []; posSeen = false;
  };
  const addTooth = (t) => {
    dropPending();
    sawTooth = true;
    if (T[t].missing) { done.push(`${toothName(t)}は欠損です`); return; }
    teeth = [t];
    if (basic) { // 歯の番号だけで出血を付ける
      set(t, 'x', 'bop', true);
      last = [{ t, k: 'x' }]; voice.bopLast = last; voice.bopTooth = t; posSeen = true;
      done.push(`${toothName(t)} 出血`);
    }
  };
  let undone = null;
  const undoLast = () => {
    if (ops.length) voice.hist.push(ops.splice(0));
    const part = popVoiceUndo();
    if (!part) { done.push('取り消せる入力がありません'); return; }
    undone = part;
    done.push(`${toothName(part[0].t)}の分を取り消しました`);
  };
  let prevTk = null, lostT = false; // lostT：歯の名前が読めなかった。次に歯かエリアの名前を聞くまで何も付けない（今の列の別の歯に付くため）
  for (const tk of toks) {
    const before = prevTk; prevTk = tk;
    if (tk.type === 'tooth' || tk.type === 'quad') lostT = false;
    else if (lostT && ['num', 'side', 'pos', 'all', 'flag'].includes(tk.type)) continue;
    if (tk.type === 'quad') { dropPending(); ctx.q = tk.q; voice.bopTooth = null; done.push(`${ctxLabel(ctx)} へ`); }
    else if (tk.type === 'side') {
      if (basic) continue;
      // 「左下5 頬側 近心」：歯のすぐ後の側は、その歯の側（歯を捨てない。ポケットと同じ言い方。2026-12-13）
      if (teeth.length === 1 && !posSeen && before && (before.type === 'tooth' || before.type === 'num')) { ctx.side = tk.side; continue; }
      dropPending(); ctx.side = tk.side; voice.bopTooth = null;
      if (done.length && done[done.length - 1].endsWith(' へ')) done.pop();
      done.push(`${ctxLabel(ctx)} へ`);
    } else if (tk.type === 'tooth') { ctx.q = Math.floor(tk.t / 10); addTooth(tk.t); }
    else if (tk.type === 'num') {
      sawNum = true;
      for (const d of tk.vals) {
        if (d < 1 || d > 8) { dropPending(); done.push(`${d}番の歯はありません`); continue; }
        addTooth(ctx.q * 10 + d);
      }
    } else if (tk.type === 'pos') { if (!basic) apply([tk.pos]); }
    else if (tk.type === 'all') { if (!basic) apply(['d', 'c', 'm']); }
    else if (tk.type === 'flag' && (last.length || (voice.bopLast && voice.bopLast.length)) && (tk.val === false || tk.field === 'pus')) {
      if (!last.length) last = voice.bopLast;
      // 直前に付けた部位の出血を外す（マイナス）／出血の代わりに排膿にする（排膿）
      for (const { t, k } of last) {
        const i = ops.findIndex((o) => o.t === t && o.k === k && o.field === 'bop');
        if (i >= 0) {
          T[t].bop[k] = ops[i].old; if (!ops[i].old) delete T[t].bop[k];
          if (ops[i].oldCarry && ed.exam.carry) (ed.exam.carry.bop ||= {})[ck(t, k)] = true; // 引き継ぎの印も戻す
          ops.splice(i, 1);
        }
        else if (tk.field === 'pus') set(t, k, 'bop', false); // 前の文で付けた出血を、排膿に置きかえる
        if (tk.field === 'pus') set(t, k, 'pus', true);
        else set(t, k, 'bop', false);
      }
      done.push(tk.field === 'pus' ? '→ 排膿にしました' : '→ 出血を外しました');
    } else if (tk.type === 'badtooth') { teeth = []; posSeen = false; sawTooth = true; lostT = true; done.push('歯の名前が聞き取れませんでした。入力していません'); } // sawTooth：続く部位を前の歯に付けない
    else if (tk.type === 'undo') undoLast();
    else if (tk.type === 'stop') { if (!dry) voiceStop(); }
  }
  // 文の最後が歯の番号だけ（「7」で区切られた）なら、警告せずにその歯を覚えて、次の文の「遠心」などに使う
  if (teeth.length === 1 && !posSeen) { voice.bopTooth = teeth[0]; done.push(`${toothName(teeth[0])}：部位をどうぞ`); teeth = []; }
  dropPending();
  // 歯と部位を言い終えたら（最後の言葉が部位・全部・マイナスなど）、またはエリアを変えたら、その場で文を確定させる（ポケットの部位指定と同じ）
  const lt = toks[toks.length - 1];
  // 出血モードは続けて話せるように、歯ごとやエリアでは区切らない（黙ったときだけ区切る）
  const onlyTooth = toks.length === 1 && toks[0].type === 'num' && toks[0].vals.length === 1 && voice.bopTooth; // 「4番」「4」だけ＝歯を選んだ
  if (sawNum && !ops.length && !onlyTooth && !toks.some((t) => ['pos', 'all', 'quad', 'side', 'undo'].includes(t.type))) {
    done.length = 0;
    done.push('出血モードです。数字は歯の番号として聞いています（ポケットの深さは「🎤 ポケット」）');
  }
  if (dry) return { ops, done };
  if (!toks.length && !done.length) { voice.lastGuide = []; voice.lastResult = '（声かけ・会話として無視）'; renderVoice(); return ops; }
  voice.lastGuide = bopGuide(ctx0, ctx, ops, done, onlyTooth ? voice.bopTooth : null);
  if (undone && guideOn('enabled')) voice.lastGuide.push({ text: `${undone[0].t % 10}番、取り消しました` });
  if (ops.length) { voice.hist.push(ops); ed.undo = { kind: 'voice', ops }; ed.flash = '音声で入力しました'; }
  voice.lastResult = done.length ? done.join('、') : '入力できる言葉がありませんでした';
  setVoiceResult(raw, done, voice.lastResult);
  touch();
  renderVoice();
  return ops;
}

// ポケットの飛び飛び：今のブロック（出血モードと同じ考え方。2026-12-13 利用者の案）。「左上 頬側」で選び、「5 近心 4」はそのブロックの5番。
// 歯の名前を言って入れた・移動した所（specDone）でもブロックが変わる。チャートを押したら、押した歯のブロック
// 測る順番に並べたブロック（あご×側）。「次」「戻る」で使う
function blockOrder() {
  const out = [];
  for (const s of ed.seq || []) {
    if (s.k === 'x') continue;
    const q = quad(s.t), side = s.k[0];
    if (!out.some((b) => b.q === q && b.side === side)) out.push({ q, side });
  }
  return out;
}
function pocketBlock() {
  const p = voice.pblock, st = voice.specTooth;
  if (p && !(st && st.kind === 'tap' && st.at > p.at)) return p;
  const c = st ? { t: st.t, side: st.side } : ed.seq[ed.cur] ? { t: ed.seq[ed.cur].t, side: ed.seq[ed.cur].k[0] } : null;
  return c ? { q: quad(c.t), side: c.side, at: 0 } : null;
}
const usePocketBlock = () => voice.on && voice.mode === 'ppd' && ed.exam && !isBasic(ed.exam) && isJump();
const CMD_RE = /出血モード|ポケットモード|動揺モード|今どこ|いまどこ|現在地|どこ/;
function handleSpeech(raw, provisional = false, dry = false) {
  voice.lastGuide = null;
  voice.jumped = false;
  if (!dry && view.name === 'editor' && ed.exam) {
    // 「出血モード」「ポケットモード」「今どこ？」
    const t0 = tokenizeSpeech(raw);
    const mt = settings.guide.modeVoice && t0.find((t) => t.type === 'mode');
    const wt = settings.guide.where && t0.find((t) => t.type === 'where');
    if (mt || wt) {
      // 同じ文の中で、その前に話した数字なども入れる（iPadは続けて話すと1つの文にまとめるため）
      const cm = raw.match(CMD_RE);
      const before = cm ? raw.slice(0, cm.index) : '', after = cm ? raw.slice(cm.index + cm[0].length) : '';
      const ops = tokenizeSpeech(before).length ? handleSpeech(before, provisional) || [] : [];
      if (provisional) return ops.length ? ops : null;
      const g0 = ops.length ? voice.lastGuide || [] : [], r0 = ops.length ? voice.lastResult : '';
      if (mt && mt.mode !== voice.mode) setVoiceMode(mt.mode);
      const msg = mt ? startText() : voice.mode === 'bop' ? `${ctxLabel(voice.ctx)}です` : `${siteSpeech(ed.seq[ed.cur])}です`;
      voice.lastResult = r0 ? `${r0}、${msg}` : msg;
      voiceMsg(`<b>「${esc(raw.trim())}」</b> → ${esc(voice.lastResult)}`);
      voice.lastGuide = [...g0, ...((mt ? guideOn('start') : guideOn('where')) ? [{ tone: mt ? 'chime' : null, text: msg }] : [])];
      if (mt && tokenizeSpeech(after).length) { // 「出血モード 右上頬側 7 遠心」のように、続けて話した分
        const g1 = voice.lastGuide, r1 = voice.lastResult;
        ops.push(...(handleSpeech(after) || []));
        voice.lastGuide = [...g1, ...(voice.lastGuide || [])];
        voice.lastResult = `${r1}、${voice.lastResult}`;
      }
      return ops;
    }
  }
  if (dry || (view.name === 'editor' && ed.exam)) { // 動揺度：「動揺モード」中、または「右下6 動揺 1」（どのモードでも。カーソルは動かさない）
    if (voice.mode === 'mob') return handleMobSpeech(raw, provisional, dry, false);
    if (tokenizeSpeech(raw).some((t) => t.type === 'mobw')) return handleMobSpeech(raw, provisional, dry, true);
  }
  if (voice.mode === 'bop' && (dry || (view.name === 'editor' && ed.exam))) return handleBopSpeech(raw, provisional, dry);
  if (!dry && (view.name !== 'editor' || !ed.exam)) return null;
  let toks = tokenizeSpeech(raw);
  // 飛び飛びで範囲を選んだ直後（まだ歯を言っていない）に側だけ（「舌側」）：今の上下のまま、その側の範囲を選び直す（2026-12-27：「左上」のあと「絶息」が断られていた）
  // 歯が決まっているときは、今までどおりその歯のまま側を変える（「左上7 頬側」で「うら」→左上7 口蓋側）
  if (!dry && toks.length === 1 && toks[0].type === 'side' && usePocketBlock() && voice.pblock && voice.pblock.fresh && !(voice.specTooth && voice.specTooth.kind === 'tap' && voice.specTooth.at > voice.pblock.at)) {
    return handleSpeech(`${QNAME[voice.pblock.q]} ${toks[0].side === 'l' ? '舌側' : '頬側'}`, provisional, dry);
  }
  if (provisional && (!toks.length || toks.some((t) => ['undo', 'prev', 'next', 'stop'].includes(t.type)))) return null;
  if (!dry && ed.mode !== 'ppd') ed.mode = 'ppd';
  const jump = !dry && isJump();
  const T = ed.exam.teeth;
  const basic = isBasic(ed.exam); // 基本検査：1歯1点。「右上6 5」で、その歯に入れる（近心・遠心などの言葉は使わない）
  const cur0 = ed.cur, complete0 = dry ? false : ppdComplete();
  const ops = [], done = [];
  let target = null;
  let blocked = false; // 指定した歯が欠損などで見つからないときは、次の歯の指定まで数字を入れない
  const useBlk = jump && !basic;
  let blkSaid = null, skipTok = null, needMsg = false;
  // ブロックを選んだ直後（まだ歯を言っていない）は、歯の番号のない部位・数字を入れない（前の歯に入らないように）
  let needTooth = useBlk && !!voice.pblock && !!voice.pblock.fresh && !(voice.specTooth && voice.specTooth.kind === 'tap' && voice.specTooth.at > voice.pblock.at);
  // 順にでも同じ（「6 遠心」＝今のブロックの6番の遠心、「左下 舌側 6 近心」の6は歯の番号。2026-12-20：深さとして入っていた・「歯の名前が聞き取れません」になっていた）
  if (!basic) { // 部位の言葉のすぐ前の数字1つ（1〜8）は、ブロックの歯の番号（「5 近心 4」）。前が部位の言葉なら深さ（「近心 4 遠心 3」）
    toks = toks.map((t, i) => (t.type === 'num' && !t.ban && t.vals.length === 1 && t.vals[0] >= 1 && t.vals[0] <= 8 && toks[i + 1] && ['pos', 'side'].includes(toks[i + 1].type)
      && !(toks[i - 1] && toks[i - 1].type === 'pos') ? { ...t, ban: true } : t));
  }
  const lastNum = toks.map((t) => t.type).lastIndexOf('num');
  const hasTooth = toks.some((t) => t.type === 'tooth' || t.ban);
  const fixes = []; // 1か所の言い直し（案内で確かめられるように読み上げる）
  const echoes = []; // 飛び飛びで続けて入れた分の読み上げ
  const seqOps = []; // 飛び飛びで、場所を言わずに順に入れた分
  let undone = null; // 「取り消し」で戻した分
  // 「今の歯」（voice.specTooth）：歯の名前を言った・押して選んだ・数字を入れた歯。次の歯を言うまで、歯の名前を省いた「奥」「遠心 4」「うら 中央 3」は
  // この歯の中で動く（時間の制限なし。2026-11-15：数字を入れてカーソルが進んだあと・15秒たったあとの「奥」が断られていた）。
  // キーやボタンでカーソルを動かしたあと（覚えた場所とカーソルが違う）は、カーソルの歯を押して選んだのと同じに扱う。まだ何もなければカーソルの歯
  if (!dry && voice.specTooth && voice.specTooth.kind !== 'tap' && voice.specTooth.cur != null && voice.specTooth.cur !== ed.cur) {
    const c = ed.seq[ed.cur];
    voice.specTooth = { t: c.t, side: c.k[0], at: Date.now(), kind: 'tap', cur: ed.cur };
  }
  const ctxNow = () => (voice.specTooth ? { t: voice.specTooth.t, side: voice.specTooth.side } : { t: ed.seq[ed.cur].t, side: ed.seq[ed.cur].k[0] });
  const ctx0 = ctxNow(); // 言い始めたときの今の歯（声で返すとき、歯や側が変わったら名前も言う）
  const specTarget = () => { const c = ctxNow(); return { t: c.t, side: c.side, pos: null, named: true }; };
  const specDone = (s, kind = 'spec', filled = false) => { voice.specTooth = { t: s.t, side: s.k[0], at: Date.now(), kind, filled }; if (!basic && s.k !== 'x') voice.pblock = { q: quad(s.t), side: s.k[0], at: Date.now() }; needTooth = false; };
  const firstSiteWord = toks.findIndex((t) => t.type === 'side' || t.type === 'pos');
  let moved = false, quadSaid = false;
  // 飛び飛びでブロックを選んだら、カーソルをそのブロックの測る順番の最初へ（チャートもそこへ動く。番号なしの数字は今までどおり入れない。2026-12-20）
  const blkCursor = (b) => {
    const i = ed.seq.findIndex((x) => quad(x.t) === b.q && x.k[0] === b.side && !T[x.t].missing);
    if (i >= 0) { ed.cur = i; voice.endedSite = null; voice.lastSite = null; }
  };
  const cur = () => ed.seq[ed.cur];
  const setField = (site, field, val) => {
    const th = T[site.t];
    ops.push({ t: site.t, k: site.k, field, old: th[field][site.k], oldCarry: isCarried(ed.exam, field, site.t, site.k) });
    th[field][site.k] = val;
    unCarry(ed.exam, field, site.t, site.k);
  };
  // 「右上6」「右上6 口蓋側 近心」などの指定を、チャートの部位に直す
  const resolve = (tg) => {
    if (T[tg.t].missing) { done.push(`${toothName(tg.t)}は欠損です`); return -1; }
    const side = tg.side || cur().k[0];
    return tg.pos ? ed.seq.findIndex((s) => s.t === tg.t && s.k === side + tg.pos) : ed.seq.findIndex((s) => s.t === tg.t && s.k[0] === side);
  };
  const moveToTarget = () => {
    if (!target) return;
    const i = resolve(target);
    // 歯（と側）だけで場所を言わなかったときは、近心などをまだ決めない（「左上7 頬側」→ 3マスを囲み、次の「近心」「中央」「遠心」で決める。2026-11-15 利用者の希望）
    // 飛び飛びで歯だけ（「7番」「右下7」）：その歯の測る順番の最初の部位を選ぶ（続けて「4」でそこに入る。部位を言えばそこへ。2026-12-20 利用者の希望）
    const pickOnly = !basic && !target.pos;
    if (i >= 0) { ed.cur = i; voice.endedSite = null; moved = true; voice.toothSel = pickOnly && !jump ? { t: target.t, side: ed.seq[i].k[0] } : null; voice.toothPick = pickOnly && jump ? { t: target.t, side: ed.seq[i].k[0], cur: i } : null; } else blocked = true;
    target = null;
  };
  const undoLast = () => {
    if (ops.length) voice.hist.push(ops.splice(0));
    const part = popVoiceUndo();
    if (!part) { done.push('取り消せる入力がありません'); return; }
    undone = part;
    done.push(`${toothName(part[0].t)}の分を取り消しました`);
  };

  for (const tk of toks) {
    if (tk === skipTok) continue;
    if (tk.ban) { // 「5番」：直前に入れたエリア（なければ今のエリア）の5番。エリアの区切りの直後でも、言い終えたエリアの歯を直せる。飛び飛びは今のブロックの5番
      moveToTarget(); blocked = false; needTooth = false;
      const b = useBlk ? pocketBlock() : null, base = voice.lastSite || cur();
      target = { t: (b ? b.q : quad(base.t)) * 10 + tk.vals[0], side: b ? b.side : base.k[0], pos: null, named: true, tooth: true };
      continue;
    }
    if (useBlk && tk.type === 'quad') { // 「左上 頬側」：ブロックを選ぶ（側を言わなければ今の側）
      moveToTarget(); target = null; blocked = false;
      const nx = toks[toks.indexOf(tk) + 1];
      if (nx && nx.type === 'side') skipTok = nx;
      voice.pblock = { q: tk.q, side: nx && nx.type === 'side' ? nx.side : (pocketBlock() || { side: 'b' }).side, at: Date.now(), fresh: true };
      blkSaid = voice.pblock; needTooth = true; voice.toothSel = null; blkCursor(voice.pblock);
      continue;
    }
    if (useBlk && (tk.type === 'next' || tk.type === 'prev')) { // 「次」「戻る」：測る順番で次（前）のブロックへ（2026-12-13）
      moveToTarget(); target = null; blocked = false;
      const order = blockOrder(), b0 = pocketBlock();
      const i = b0 ? order.findIndex((b) => b.q === b0.q && b.side === b0.side) : -1;
      const nb = order[Math.min(order.length - 1, Math.max(0, i < 0 ? 0 : i + (tk.type === 'next' ? 1 : -1)))];
      if (!nb || (b0 && nb.q === b0.q && nb.side === b0.side)) { done.push(tk.type === 'next' ? '最後のブロックです' : '最初のブロックです'); continue; }
      voice.pblock = { ...nb, at: Date.now(), fresh: true };
      blkSaid = voice.pblock; needTooth = true; voice.toothSel = null; blkCursor(voice.pblock);
      continue;
    }
    // 歯の名前（「左下5」）を言ったら、ブロックを選んだ直後でも続きの部位・数字を入れる（2026-12-19：「左下6 頬側 近心 4」が入らなかった）
    if (needTooth && !tk.ban && ['side', 'pos', 'num', 'flag', 'all'].includes(tk.type)) {
      if (!needMsg) done.push('歯の番号が聞き取れませんでした。入力していません'); needMsg = true; blocked = true;
      continue;
    }
    if (tk.type === 'tooth') { moveToTarget(); blocked = false; needTooth = false; target = { t: tk.t, side: null, pos: null, named: true, tooth: true }; }
    else if (tk.type === 'quad' && !useBlk && !dry) { // 順に：「左下」「左下 頬側」＝そのブロックの測る順番の最初の部位へ（側を言わなければ頬側。2026-12-19）
      moveToTarget(); blocked = false;
      const nx = toks[toks.indexOf(tk) + 1], sd = nx && nx.type === 'side' ? nx.side : 'b';
      if (nx && nx.type === 'side') skipTok = nx;
      let i = ed.seq.findIndex((x) => quad(x.t) === tk.q && !T[x.t].missing && (basic || x.k[0] === sd));
      if (i < 0) i = ed.seq.findIndex((x) => quad(x.t) === tk.q && !T[x.t].missing);
      if (i < 0) { done.push(`${QNAME[tk.q]}は測る歯がありません`); blocked = true; continue; }
      ed.cur = i; voice.endedSite = null; voice.toothSel = null; voice.lastSite = null; moved = true; quadSaid = true;
    }
    else if (tk.type === 'badtooth' || tk.type === 'quad') { target = null; blocked = true; done.push('歯の名前が聞き取れませんでした（上下か番号が抜けています）。入力していません'); }
    else if (tk.type === 'side' || tk.type === 'pos') {
      if (blocked || basic) continue;
      // 歯の名前がないときは、今の歯
      if (!target) target = specTarget();
      if (tk.type === 'side') { target.side = tk.side; target.named = true; target.sideSaid = true; } else target.pos = tk.pos;
    }
    else if (tk.type === 'junk') {
      if (blocked || !toks.slice(toks.indexOf(tk) + 1).some((t) => t.type === 'num')) continue;
      target = null; blocked = true;
      if (provisional) voice.junkCut = true;
      const s = cur();
      done.push(`聞き取れない言葉がありました。${toothName(s.t)} ${posText(s)}から入力していません`);
    } else if (tk.type === 'num') {
      if (!hasTooth && firstSiteWord > toks.indexOf(tk)) {
        target = null; blocked = true;
        done.push('歯の名前が聞き取れませんでした。入力していません');
        continue;
      }
      // 「右下4 頬側 8」のように、部位（近心・遠心・中央）が抜けて数字が1つだけのときは、聞き落としの可能性が高いので入れない
      if (!basic && target && !target.pos && target.named && tk.vals.length === 1 && toks.indexOf(tk) === lastNum) {
        target = null; blocked = true;
        done.push('近心・遠心・中央が聞き取れませんでした。入力していません');
        continue;
      }
      // 「5番 中央 4」「右上6 口蓋側 近心 5」のように1か所だけ言い直したときは、入れたあとカーソルを元の場所に戻す
      // ただし順にで同じ文の中でブロック名を言ったとき（「右上 口蓋側 7 遠心 5」）は、そこへ移って続ける（ブロックの最初に戻らない。2026-12-20）
      const back = target && (target.pos || (basic && target.named)) && tk.vals.length === 1 && !quadSaid ? { cur: ed.cur, ended: voice.endedSite } : null;
      // 飛び飛び：場所を言わずに数字だけのときは、直前に歯を言った・押して選んだ・続けて入れているときだけ
      if (jump && !target && !(voice.specTooth && ['move', 'tap', 'seq'].includes(voice.specTooth.kind))) {
        blocked = true;
        done.push('場所が決まっていません。歯と場所を言うか、チャートを押してください。入力していません');
        continue;
      }
      const tg = target; // 声で返すときに、歯の名前・側を言ったかを見る
      if (!tg && voice.toothSel && toks.reduce((n, t) => n + (t.type === 'num' ? t.vals.length : 0), 0) === 1) { // 歯と側だけ選んで、まだ場所を決めていない（数字が2つ以上なら、その歯に順に入れる）
        blocked = true;
        done.push('部位（近心・中央・遠心）を言ってください。入力していません');
        continue;
      }
      // 飛び飛びで「5番 433」「右上5 433」（場所を言わずに数字だけ）：その歯の側の部位の数（6点法3・4点法2）と同じときだけ入れる（隣の歯にはみ出さない。2026-12-13）
      const pick = !tg && voice.toothPick && voice.toothPick.cur === ed.cur ? voice.toothPick : null; // 歯だけ選んで最初の部位にいる（数字の数を確かめて、隣の歯にはみ出さない）
      const nAll = toks.reduce((n, t) => n + (t.type === 'num' && !t.ban ? t.vals.length : 0), 0); // 「4 3 3 2」は数字が別々に届くことがある
      if (jump && !basic && ((((tg && tg.tooth && !tg.pos) || (!tg && voice.toothSel)) && tk.vals.length > 1) || (pick && nAll > 1))) {
        const need = is4(ed.exam) ? 2 : 3;
        if (pick ? nAll > need : tk.vals.length !== need) { // 歯だけ選んだときは、多すぎるときだけ断る（「4 3」で2か所入れて、続きはあとでもよい）
          target = null; blocked = true;
          const sel = voice.toothSel || pick, ht = tg ? tg.t : sel.t, hs = (tg && tg.side) || (sel && sel.side) || cur().k[0];
          const ord = ed.seq.filter((x) => x.t === ht && x.k[0] === hs && !x.opt).map((x) => POS[x.k[1]]).join('・');
          const m = `数字は${need}つ言ってください（${ord}の順）。入力していません`;
          if (!done.includes(m)) done.push(m);
          continue;
        }
      }
      moveToTarget();
      if (blocked) continue;
      if (back) {
        const s = cur(), v = tk.vals[0];
        setField(s, 'ppd', v);
        voice.lastSite = s;
        done.push(`${shortSite(s)} ${v}`);
        const full = basic ? `${toothName(s.t)} ${v}` : `${toothName(s.t)} ${sideName(s.t, s.k[0])} ${POS[s.k[1]]} ${v}`;
        // 短く返す：飛び飛びは、歯の名前を言った・今の歯と違うときだけ歯を、側を言った・側が変わったときだけ側を言う（「遠心 4」）。順には歯の名前つき（今と違う側なら側も）
        const short = basic ? full
          : jump ? `${tg.tooth || s.t !== ctx0.t ? `${toothName(s.t)} ` : ''}${tg.tooth || tg.sideSaid || s.k[0] !== ctx0.side ? `${sideName(s.t, s.k[0])} ` : ''}${POS[s.k[1]]} ${v}`
            : `${toothName(s.t)} ${s.k[0] !== ed.seq[back.cur].k[0] ? `${sideName(s.t, s.k[0])} ` : ''}${POS[s.k[1]]} ${v}`;
        fixes.push({ short, full });
        // 飛び飛びは、入れた所に残る（次も場所を言って入れる）。順には、元の場所に戻る
        if (!jump) { ed.cur = back.cur; voice.endedSite = back.ended; }
        specDone(s);
        continue;
      }
      const seq0 = ops.length;
      // 飛び飛び：数字を入れてもカーソルは入れた所に残す。続けて数字だけ言ったら、先に1つ進めてから入れる（「3」「3」「4」と間をあけて言っても続く）
      let lazy = jump && !tg && !!voice.specTooth && voice.specTooth.kind === 'seq' && voice.specTooth.filled;
      for (const n of tk.vals) {
        if (lazy) { const j = stepPPD(1); if (j === ed.cur) { done.push('最後の部位まで入力済みです'); break; } ed.cur = j; }
        if (T[cur().t].missing) { const j = stepPPD(1); if (j === ed.cur) break; ed.cur = j; }
        const s = cur();
        if (voice.endedSite === s) { done.push('最後の部位まで入力済みです'); break; }
        setField(s, 'ppd', n);
        voice.lastSite = s;
        done.push(`${shortSite(s)} ${n}`);
        if (jump) { lazy = true; continue; }
        const j = stepPPD(1);
        if (j === ed.cur) voice.endedSite = s; else ed.cur = j;
      }
      if (ops.length > seq0) {
        if (jump) seqOps.push(...ops.slice(seq0)); // 飛び飛びで続けて入れた分（「5 5 5」は数字3つに分かれて届くので、まとめて最後に読み上げる）
        // 入れた歯が「今の歯」。順にでカーソルが次の歯へ進んでいても、続きの「奥」「近心 2」は入れた歯に
        const l = ops[ops.length - 1];
        specDone(ed.seq[ed.seq.findIndex((x) => x.t === l.t && x.k === l.k)] || cur(), 'seq', jump);
      }
    } else if (tk.type === 'flag') {
      let s;
      let spec = false;
      if (target && (target.pos || (basic && target.named))) { const i = resolve(target); target = null; if (i < 0) { blocked = true; continue; } s = ed.seq[i]; spec = true; }
      else { moveToTarget(); if (blocked) continue; s = voice.lastSite || cur(); }
      setField(s, tk.field, tk.val);
      voice.lastSite = s;
      done.push(`${shortSite(s)} ${tk.label}`);
      if (spec) { const f = `${toothName(s.t)} ${posText(s)} ${tk.field === 'pus' ? '排膿' : tk.val ? '出血' : '出血なし'}`; fixes.push({ short: f, full: f }); specDone(s); }
    } else if (tk.type === 'undo') undoLast();
    else if (tk.type === 'prev') { moveToTarget(); ed.cur = stepPPD(-1); voice.endedSite = null; moved = true; voice.toothSel = null; }
    else if (tk.type === 'next') { moveToTarget(); ed.cur = stepPPD(1); moved = true; voice.toothSel = null; }
    else if (tk.type === 'stop') { if (!dry) voiceStop(); }
  }
  moveToTarget();
  if (seqOps.length) {
    const f = seqOps[0], vals = seqOps.map((o) => T[o.t].ppd[o.k]).join('、'), from = seqOps.length > 1 ? 'から' : '';
    echoes.push({ full: `${toothName(f.t)} ${sideName(f.t, f.k[0])} ${POS[f.k[1]]}${from} ${vals}`,
      short: `${hasTooth || f.t !== ctx0.t ? `${toothName(f.t)} ` : ''}${f.k[0] !== ctx0.side ? `${sideName(f.t, f.k[0])} ` : ''}${POS[f.k[1]]}${from} ${vals}` });
  }
  if (ops.length) { voice.toothSel = null; voice.toothPick = null; } // 入れたら、その場所に決まる
  if (moved && !ops.length) {
    done.push(voice.toothSel ? `${toothName(cur().t)}　${sideName(cur().t, cur().k[0])} へ移動しました（部位をどうぞ）` : `${siteName(cur().t, cur().k)} へ移動しました`);
    // 移動しただけのあとは、続きの「中央」「プラス」も移動先に（前に直していた歯や、前に入れた部位に付けない）
    specDone(cur(), 'move'); voice.lastSite = null;
  }
  // 「さささん」「いよいよよ」「ミニに」のように、数字の音だけでできているのに読めなかったときは、黙って捨てずに言い直しを頼む（会話などは知らせない）
  if (!toks.length && !provisional && looksLikeNumbers(raw)) done.push('数字が聞き取れませんでした。もう一度言ってください');
  const ignored = !toks.length && !done.length; // 声かけ・会話など、入力の言葉が1つもない（何も知らせない）
  if (dry) return { ops, done };
  if (voice.specTooth && voice.specTooth.cur !== ed.cur) voice.specTooth = { ...voice.specTooth, cur: ed.cur }; // 今の歯と一緒に、そのときのカーソルを覚える
  // 部位を指定して入れ終えたら（最後の言葉が数字かプラスなど）、その場で文を確定させる。部位を変えるたびに新しい文で聞き直すため
  const lastTok = toks[toks.length - 1];
  voice.jumped = moved || fixes.length > 0;
  if (provisional && fixes.length && lastTok && (lastTok.type === 'num' || lastTok.type === 'flag')) voice.specCut = true;
  // 聞き取れなかった言葉があり、文が言い終わっている（最後が数字やプラス）ときも、その場で区切って言い直しを待つ
  if (provisional && lastTok && (lastTok.type === 'num' || lastTok.type === 'flag') && done.some((d) => failSpeech(d))) voice.junkCut = true;
  // 移動したときの返事：歯の名前を言ったら声で「右上6」（場所も言ったら場所も）。場所の言葉だけなら「ポッ」（聞き取りを止めない）
  let moveItem = null;
  if (moved && !ops.length && !toks.some((t) => t.type === 'prev' || t.type === 'next')) {
    const b = cur(), reply = replyMode(), saidSite = toks.some((t) => t.type === 'side' || t.type === 'pos');
    const saidSide = toks.some((t) => t.type === 'side'), saidPos = toks.some((t) => t.type === 'pos');
    const said = b.k === 'x' ? '' : [saidSide ? sideName(b.t, b.k[0]) : '', saidPos ? POS[b.k[1]] : ''].filter(Boolean).join(' '); // 言った場所の言葉だけ（「うら」→口蓋側、「前」→近心）
    const posW = voice.toothSel ? '' : ` ${POS[b.k[1]]}`; // 歯と側だけ選んだときは、近心などを言わない
    if (reply === 'tone') moveItem = { tone: 'pop' };
    else if (quadSaid && !hasTooth) moveItem = { reply: true, text: b.k === 'x' ? `${toothName(b.t)}から` : `${toothName(b.t)} ${sideName(b.t, b.k[0])} ${POS[b.k[1]]}から` }; // 順にで「左下」：どこから測るかを言う
    else if (hasTooth && voice.toothPick && voice.toothPick.cur === ed.cur && b.k !== 'x') moveItem = { reply: true, text: `${toothName(b.t)} ${sideName(b.t, b.k[0])} ${POS[b.k[1]]}から` }; // 飛び飛びで歯だけ：どこから入るかを言う
    else if (hasTooth) moveItem = { reply: true, text: b.k === 'x' || !(reply === 'full' || saidSite) ? toothName(b.t) : reply === 'each' ? `${toothName(b.t)} ${said}` : `${toothName(b.t)} ${sideName(b.t, b.k[0])}${posW}` };
    else if (reply === 'full') moveItem = { reply: true, text: `${sideName(b.t, b.k[0])}${posW}` };
    else if (reply === 'each' && said) moveItem = { reply: true, text: said };
    else moveItem = { tone: 'pop' };
  }
  if (blkSaid && !ops.length && !moved) done.unshift(`${ctxLabel(blkSaid)} を選びました（歯の番号と場所をどうぞ）`);
  voice.lastGuide = ppdGuide(cur0, ed.cur, ops, done, complete0, ppdComplete(), moved && !ops.length, moved, moveItem);
  if (jump && echoes.length) voice.lastGuide = voice.lastGuide.filter((g) => g.tone === 'buzz'); // 飛び飛びは道案内の代わりに、入った場所を返す
  if ((fixes.length || echoes.length) && guideOn('enabled')) {
    const reply = replyMode();
    voice.lastGuide.unshift(reply === 'tone' ? { tone: 'pop' } : { reply: true, text: [...fixes, ...echoes].map((x) => x[reply === 'full' ? 'full' : 'short']).join('、') });
  }
  if (blkSaid && guideOn('enabled')) voice.lastGuide.unshift(replyMode() === 'tone' ? { tone: 'chime' } : { reply: true, tone: 'chime', text: ctxLabel(blkSaid) }); // ブロックを選んだら声で返す（聞き違いに気づけるように）
  if (undone && !ops.length && guideOn('enabled')) { // 取り消したら、どこから言い直すかを伝える
    const c = cur();
    voice.lastGuide = [{ text: `取り消しました。${c.t % 10}番 ${posText(c)}から` }];
  }

  if (ops.length) {
    voice.hist.push(ops);
    ed.undo = { kind: 'voice', ops };
    ed.flash = '音声で入力しました';
  }
  if (ignored) { voice.lastResult = '（声かけ・会話として無視）'; renderVoice(); return ops; } // 帯の表示も変えない
  voice.lastResult = done.length ? done.join('、') : '入力できる言葉がありませんでした';
  setVoiceResult(raw, done, voice.lastResult);
  touch();
  renderVoice();
  return ops;
}

// ページめくり用のフットスイッチなど：→・↓・PageDown・スペースで聞き取りの開始／停止、←・↑・PageUpで直前の音声入力を取り消す
document.addEventListener('keydown', (e) => {
  if (!settings.guide.foot || view.name !== 'editor' || !ed.exam) return;
  if (e.target.closest && e.target.closest('input, textarea, select')) return;
  if ($('#dlg').open) return;
  if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) {
    e.preventDefault();
    voiceToggle(voice.on ? voice.mode : ed.mode === 'bop' ? 'bop' : 'ppd');
  } else if (['ArrowLeft', 'ArrowUp', 'PageUp'].includes(e.key)) {
    e.preventDefault();
    if (voice.prov) { // 話している途中（仮入力）の分は、その文ごと取り消し、確定が届いても入れない
      clearTimeout(voice.timer);
      undoProv();
      voice.discard = true;
      voice.consumed = ''; voice.session = null; voice.interim = '';
      if (voice.rec) try { voice.rec.stop(); } catch { /* 停止済み */ } // この文は捨てて、聞き取りをやり直す
      ed.flash = '話している途中の入力を取り消しました';
      touch();
      voiceMsg('話している途中の入力を取り消しました');
      if (guideOn('enabled')) guide([{ text: '取り消しました' }]);
      return;
    }
    const last = popVoiceUndo();
    if (!last) { voiceMsg('取り消せる入力がありません'); if (guideOn('fail')) guide([{ tone: 'buzz', text: '取り消せる入力がありません' }]); return; }
    ed.flash = '音声の入力を取り消しました';
    touch();
    voiceMsg(`${toothName(last[0].t)}の分を取り消しました`);
    const c = ed.seq[ed.cur];
    if (guideOn('enabled')) guide([{ text: voice.mode === 'bop' ? `${last[0].t % 10}番、取り消しました` : `取り消しました。${c.t % 10}番 ${posText(c)}から` }]); // 取り消しの知らせは、復唱をオフにしても残す
  }
});

/* ================= 音声入力の読み上げテスト ================= */
// お題（正解）を出して読み上げてもらい、聞き取り結果と○×を記録する。患者の検査には書き込まない
const vt = { on: false, rec: null, item: null, log: [], onlyNG: false, interim: '', last: null, buf: '', timer: null, from: null };
const VT_MAX = 500;
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function makeTestItem() {
  const seq = buildSeq(defaultSpec());
  if (Math.random() < 0.7) {
    const t = pick(ALL);
    const [side, sname] = pick([['b', '頬側'], ['l', sideName(t, 'l')]]);
    const [pos, pname] = pick([['m', '近心'], ['d', '遠心'], ['c', '中央']]);
    const n = 1 + Math.floor(Math.random() * 9);
    const plus = Math.random() < 0.3;
    const startIdx = Math.floor(Math.random() * seq.length); // カーソルが別の場所にあっても正しく入るか
    return { kind: '部位指定', phrase: `${toothName(t)} ${sname} ${pname} ${n}${plus ? ' プラス' : ''}`, startIdx, startLabel: '', expect: [{ t, k: side + pos, n, plus }] };
  }
  const i = Math.floor(Math.random() * (seq.length - 3));
  const nums = [0, 0, 0].map(() => 1 + Math.floor(Math.random() * 9));
  const plusAt = Math.random() < 0.3 ? Math.floor(Math.random() * 3) : -1;
  return {
    kind: '連続', phrase: nums.map((n, j) => `${n}${j === plusAt ? ' プラス' : ''}`).join('、'),
    startIdx: i, startLabel: siteName(seq[i].t, seq[i].k),
    expect: nums.map((n, j) => ({ t: seq[i + j].t, k: seq[i + j].k, n, plus: j === plusAt })),
  };
}
// 入力画面と同じ読み取り方で、空の練習チャートに試し入力する
function dryRunSpeech(raw, startIdx) {
  const exam = newExam(null, today(), '', null);
  const save = { exam: ed.exam, seq: ed.seq, cur: ed.cur, lastSite: voice.lastSite, endedSite: voice.endedSite, hist: voice.hist, spec: voice.specTooth, bopT: voice.bopTooth, bopL: voice.bopLast, mode: voice.mode };
  ed.exam = exam; ed.seq = buildSeq(defaultSpec()); ed.cur = startIdx;
  voice.mode = 'ppd'; // お題はポケットの読み方。出血モードのまま読み上げテストを開いても、ポケットとして試す
  voice.lastSite = null; voice.endedSite = null; voice.hist = []; voice.specTooth = null; voice.bopTooth = null; voice.bopLast = null;
  try { return { ...handleSpeech(raw, false, true), exam }; } finally {
    ed.exam = save.exam; ed.seq = save.seq; ed.cur = save.cur;
    voice.lastSite = save.lastSite; voice.endedSite = save.endedSite; voice.hist = save.hist; voice.specTooth = save.spec; voice.bopTooth = save.bopT; voice.bopLast = save.bopL; voice.mode = save.mode;
  }
}
function judgeTest(item, r) {
  const T = r.exam.teeth;
  const hit = item.expect.every((e) => T[e.t].ppd[e.k] === e.n && !!T[e.t].bop[e.k] === e.plus);
  const extra = r.ops.some((o) => !item.expect.some((e) => e.t === o.t && e.k === o.k) && (o.field === 'ppd' || T[o.t][o.field][o.k]));
  return hit && !extra;
}

async function showVoiceTest() {
  vt.from = view.name === 'editor' ? { ...view } : null;
  voiceStop(true);
  if (vt.from) await flushSave(); // 入力画面の保存待ちを先に書き込む（戻ったときに古い記録で上書きしないように）
  view = { name: 'voicetest' };
  const saved = await DB.get('settings', 'voicetest');
  vt.log = (saved && saved.items) || [];
  vt.item = makeTestItem();
  vt.last = null;
  app().innerHTML = `
    <header class="bar"><button class="btn ghost" id="vtBack">‹ 戻る</button><h1>音声入力の読み上げテスト</h1><div class="grow"></div>
      <button class="btn" id="vtExport">記録を書き出す</button></header>
    <main class="wrap stack">
      <section class="card vtcard">
        <div class="vtlab">次の言葉を、ひと息で読んでください</div>
        <div class="vtstart" id="vtStart"></div>
        <div class="vtphrase" id="vtPhrase"></div>
        <div class="vtbtns"><button class="btn primary big" id="vtMic"></button><button class="btn big" id="vtSkip">別のお題にする</button></div>
        <div class="vtstatus" id="vtStatus"></div>
        <p class="hint">練習用の空のチャートで試すので、患者の検査には書き込みません。</p>
      </section>
      <section class="card">
        <div class="row-tools"><h2>記録</h2><span id="vtScore" class="vtscore"></span><div class="grow"></div>
          <label class="mini"><input type="checkbox" id="vtNG" ${vt.onlyNG ? 'checked' : ''}> 間違いだけ表示</label>
          <button class="btn" id="vtClear">記録を消す</button></div>
        <div class="vlog" id="vtLog"></div>
      </section>
    </main>`;
  $('#vtBack').onclick = () => { vtStop(); if (vt.from && vt.from.examId) openEditor(vt.from.examId); else showSettings(); };
  $('#vtMic').onclick = () => (vt.on ? vtStop() : vtStart());
  $('#vtSkip').onclick = () => { vt.item = makeTestItem(); vt.buf = ''; vtRender(); };
  $('#vtNG').onchange = (e) => { vt.onlyNG = e.target.checked; vtRender(); };
  $('#vtClear').onclick = async () => {
    if (!(await askConfirm('読み上げテストの記録をすべて消しますか？', '消す', true))) return;
    vt.log = []; vt.last = null; await DB.put('settings', { key: 'voicetest', items: [] }); vtRender();
  };
  $('#vtExport').onclick = () => exportCSV(`voice-test-${stamp()}.csv`, '読み上げテストの記録',
    ['時刻', '判定', '種類', 'お題（正解）', '開始位置', '聞き取った言葉', '入力した内容'],
    vt.log.map((l) => [l.time, l.ok ? '○' : '×', l.kind, l.phrase, l.start, l.heard, l.result]));
  vtRender();
}
async function vtStart() {
  if (!SR) { vt.last = { msg: 'この画面では音声認識が使えません。iPhone・iPadは iOS を新しくしてください' }; vtRender(); return; }
  await micPrepare();
  const r = new SR();
  r.lang = 'ja-JP'; r.continuous = true; r.interimResults = true;
  r.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) vt.buf += res[0].transcript; else interim += res[0].transcript;
    }
    vt.interim = interim;
    // 文が途中で区切られても1つにまとめるため、確定後しばらく続きがなければ判定する
    clearTimeout(vt.timer);
    if (vt.buf.trim() && !interim.trim()) vt.timer = setTimeout(vtJudge, 900);
    vtRender();
  };
  r.onerror = (e) => {
    if (e.error === 'no-speech' || e.error === 'aborted') return;
    vt.on = false; vt.last = { msg: 'マイクが使えません（' + esc(e.error) + '）。マイクの使用を許可してください' }; vtRender();
  };
  r.onend = () => { if (vt.on && vt.rec === r) setTimeout(() => { if (vt.on && vt.rec === r) try { r.start(); } catch { /* 再開済み */ } }, 250); };
  vt.rec = r; vt.on = true; vt.buf = '';
  try { r.start(); } catch (err) { vt.on = false; vt.last = { msg: '開始できませんでした：' + esc(err.message) }; }
  vtRender();
}
function vtStop() {
  vt.on = false; clearTimeout(vt.timer);
  const r = vt.rec; vt.rec = null; vt.interim = '';
  if (r) try { r.stop(); } catch { /* 停止済み */ }
  micRelease();
  if (view.name === 'voicetest') vtRender();
}
function vtJudge() {
  const heard = vt.buf.trim();
  vt.buf = '';
  if (!heard || !vt.item) return;
  const item = vt.item;
  const r = dryRunSpeech(heard, item.startIdx);
  const entry = {
    time: new Date().toLocaleString('ja-JP'), ok: judgeTest(item, r), kind: item.kind, phrase: item.phrase,
    start: item.startLabel, heard, result: r.done.length ? r.done.join('、') : '入力できる言葉がありませんでした',
  };
  vt.log.unshift(entry);
  vt.log.length = Math.min(vt.log.length, VT_MAX);
  DB.put('settings', { key: 'voicetest', items: vt.log }).catch(() => {});
  vt.last = entry;
  vt.item = makeTestItem();
  vtRender();
}
function vtRender() {
  if (view.name !== 'voicetest' || !$('#vtPhrase')) return;
  $('#vtStart').textContent = vt.item.startLabel ? `カーソルが「${vt.item.startLabel}」にある状態で：` : '';
  $('#vtPhrase').textContent = vt.item.phrase;
  const mic = $('#vtMic');
  mic.textContent = vt.on ? '● 聞き取り中（押すと停止）' : '🎤 読み上げを始める';
  mic.classList.toggle('rec', vt.on);
  const L = vt.last;
  $('#vtStatus').innerHTML = (vt.interim || vt.buf ? `<div class="vi">聞き取り中：${esc(vt.buf + vt.interim)}…</div>` : '')
    + (L && L.msg ? `<div class="ng">${L.msg}</div>` : '')
    + (L && L.phrase ? `<div class="${L.ok ? 'ok' : 'ng'}">${L.ok ? '○ 正しく入りました' : '× 違う内容が入りました'}：お題「${esc(L.phrase)}」→ 聞き取り「${esc(L.heard)}」→ ${esc(L.result)}</div>` : '');
  const n = vt.log.length, ok = vt.log.filter((l) => l.ok).length;
  $('#vtScore').textContent = n ? `○ ${ok} / ${n}（${Math.round((ok / n) * 100)}%）` : '';
  const rows = vt.log.filter((l) => !vt.onlyNG || !l.ok).map((l) => `<tr class="${l.ok ? '' : 'ngrow'}"><td class="nw">${l.ok ? '○' : '×'}</td><td>${esc(l.phrase)}</td><td>${esc(l.start)}</td><td>「${esc(l.heard)}」</td><td>${esc(l.result)}</td><td class="nw">${esc(l.time)}</td></tr>`).join('');
  $('#vtLog').innerHTML = rows
    ? `<table><thead><tr><th>判定</th><th>お題（正解）</th><th>開始位置</th><th>聞き取った言葉</th><th>入力した内容</th><th>時刻</th></tr></thead><tbody>${rows}</tbody></table>`
    : '<p class="empty">まだ記録がありません</p>';
}

/* ================= 経過（時系列のグラフ） ================= */
const TRENDS = [
  { key: 'boppct', label: 'BOP（出血）', pct: true, better: 'down', desc: '検査で歯ぐきから出血した部位の割合。少ないほど炎症が落ち着いています。' },
  { key: 'ge4pct', label: 'ポケット4mm以上', pct: true, better: 'down', desc: '歯周ポケットが4mm以上ある部位の割合。' },
  { key: 'pcr', label: 'PCR（プラーク）', pct: true, better: 'down', desc: '歯の表面にプラーク（歯垢）が付いていた割合。少ないほど磨けています。' },
  { key: 'mean', label: '平均ポケット', unit: 'mm', dec: 1, better: 'down', desc: '測ったすべての部位の、ポケットの深さの平均。' },
  { key: 'ge6', label: 'ポケット6mm以上', unit: '部位', better: 'down', desc: '歯周ポケットが6mm以上ある部位の数。' },
  { key: 'present', label: '現在歯数', unit: '本', better: 'up', desc: '残っている歯の数。' },
  { key: 'furT', label: '分岐部病変', unit: '歯', better: 'down', desc: '奥歯の根の分かれ目に病変がある歯の数。' },
];
const fmtTrend = (m, v) => (v == null ? '—' : m.pct ? `${Math.round(v)}%` : m.dec ? `${v.toFixed(m.dec)}${m.unit}` : `${v}${m.unit}`);
const SERIES = '#0d9488';
// 前回からの変化。▼▲は向き、色は良し悪し（改善＝青、悪化＝橙）。文字は本文の色のまま
function trendDelta(m, vals) {
  // 今回（いちばん新しい検査）と同じ種類どうしで比べる。今回その項目を測っていなければ出さない
  const now = vals[vals.length - 1];
  if (!now || now.v == null) return '';
  const pts = vals.filter((p) => p.v != null && (p.kind || '') === (now.kind || ''));
  if (pts.length < 2) return '';
  const a = pts[pts.length - 2].v, b = pts[pts.length - 1].v;
  const d = m.pct ? Math.round(b) - Math.round(a) : m.dec ? Math.round((b - a) * 10) / 10 : b - a;
  if (d === 0) return '<span class="tdelta"><span class="ic same">＝</span>前回と同じ</span>';
  const good = (d < 0) === (m.better === 'down');
  const amt = m.pct ? `${Math.abs(d)}ポイント` : m.dec ? `${Math.abs(d).toFixed(m.dec)}${m.unit}` : `${Math.abs(d)}${m.unit}`;
  return `<span class="tdelta"><span class="ic ${good ? 'good' : 'bad'}">${d < 0 ? '▼' : '▲'}</span>前回より${amt}${d < 0 ? '減' : '増'}（${good ? '改善' : '悪化'}）</span>`;
}
function niceMax(v) { if (v <= 4) return 4; if (v <= 5) return 5; const step = v <= 10 ? 2 : v <= 20 ? 5 : 10; return Math.ceil(v / step) * step; }
function lineChartSVG(m, vals, opt = {}) {
  const W = opt.w || 320, H = opt.h || 140, L = 34, R = 14, T = 12, B = 24;
  const pts = vals.map((p, i) => ({ ...p, i })).filter((p) => p.v != null);
  if (!pts.length) return '<p class="tempty">まだ記録がありません</p>';
  const max = m.pct ? 100 : niceMax(Math.max(...pts.map((p) => p.v)) * 1.1);
  const ticks = m.pct ? [0, 50, 100] : [0, max / 2, max];
  const tms = pts.map((p) => new Date(p.date).getTime());
  const t0 = Math.min(...tms), t1 = Math.max(...tms);
  const x = (tm) => (t1 === t0 ? (L + W - R) / 2 : L + ((tm - t0) / (t1 - t0)) * (W - L - R));
  const y = (v) => T + (1 - v / max) * (H - T - B);
  const xy = pts.map((p, j) => [x(tms[j]), y(p.v)]);
  // 基本検査（1歯1点）と精密検査は数え方が違うので、線は種類ごとにつなぐ。精密＝実線・塗りの点、基本＝点線・白抜きの点
  const kinds = [...new Set(pts.map((p) => p.kind))];
  const lineOf = (k) => xy.filter((_, j) => pts[j].kind === k).map(([a, b], j) => `${j ? 'L' : 'M'}${a.toFixed(1)},${b.toFixed(1)}`).join('');
  const line = kinds.length === 1 ? lineOf(kinds[0]) : '';
  const area = line && xy.length > 1 ? `${line}L${xy[xy.length - 1][0].toFixed(1)},${y(0)}L${xy[0][0].toFixed(1)},${y(0)}Z` : '';
  const tl = (v) => (m.pct ? `${v}%` : Number.isInteger(v) ? v : v.toFixed(1));
  const dlab = (d) => d.slice(2).replace(/-/g, '/'); // 26/03/02
  const last = xy[xy.length - 1];
  const xlabels = pts.length === 1 ? [[last[0], pts[0].date]] : [[xy[0][0], pts[0].date], [last[0], pts[pts.length - 1].date]];
  return `<svg class="tsvg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(m.label)}の推移">
    ${ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="tgrid"/><text x="${L - 6}" y="${y(v) + 3.5}" class="tax" text-anchor="end">${tl(v)}</text>`).join('')}
    ${xlabels.map(([xx, d], j) => `<text x="${xx}" y="${H - 6}" class="tax" text-anchor="${pts.length === 1 ? 'middle' : j ? 'end' : 'start'}">${dlab(d)}</text>`).join('')}
    ${area ? `<path d="${area}" fill="${SERIES}" fill-opacity="0.1"/>` : ''}
    ${kinds.map((k) => `<path d="${lineOf(k)}" fill="none" stroke="${SERIES}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"${k === 'basic' ? ' stroke-dasharray="5 4"' : ''}/>`).join('')}
    ${xy.map(([a, b], j) => (pts[j].kind === 'basic'
    ? `<circle cx="${a}" cy="${b}" r="4" fill="#fff" stroke="${SERIES}" stroke-width="2"/>`
    : `<circle cx="${a}" cy="${b}" r="4" fill="${SERIES}" stroke="#fff" stroke-width="2"/>`)).join('')}
    ${opt.noHover ? '' : xy.map(([a, b], j) => `<circle cx="${a}" cy="${b}" r="16" fill="transparent" data-tip="${fmtDate(pts[j].date)}　${pts[j].kind === 'basic' ? '基本検査' : '精密検査'}　${esc(m.label)} ${fmtTrend(m, pts[j].v)}"/>`).join('')}
  </svg>`;
}

function trendCardsHTML(liveAsc, opt = {}) {
  const stats = liveAsc.map((e) => ({ date: e.date, kind: examKind(e), s: calcStats(e) }));
  return TRENDS.filter((m) => !opt.keys || opt.keys.includes(m.key)).map((m) => {
    const vals = stats.map(({ date, kind, s }) => ({ date, kind, v: s[m.key] }));
    const latest = vals[vals.length - 1]; // いちばん新しい検査の値（その検査で測っていなければ —）
    const mixed = new Set(vals.map((p) => p.kind)).size > 1;
    const mu = latest && latest.kind === 'basic' && m.unit === '部位' ? { ...m, unit: '歯' } : m; // 基本検査は歯で数える
    const tag = latest && mixed ? `<small class="tkind">${latest.kind === 'basic' ? '基本' : '精密'}</small>` : '';
    return `<div class="tcard"><div class="ttitle">${esc(m.label)}</div>
      <div class="tval">${latest && latest.v != null ? fmtTrend(mu, latest.v) : '—'}${tag}</div>${latest && latest.v == null && latest.kind === 'basic' ? '<span class="tdelta">基本検査では測りません</span>' : trendDelta(m, vals)}
      ${lineChartSVG(m, vals, opt)}
      ${mixed ? '<div class="tlegend"><span><i class="lp"></i>精密検査</span><span><i class="lb"></i>基本検査（1歯1点）</span></div>' : ''}</div>`;
  }).join('');
}
// グラフの点に触れると、日付と値を出す
document.addEventListener('pointerover', (e) => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); });
document.addEventListener('pointerout', (e) => { if (e.target.closest && e.target.closest('[data-tip]')) hideTip(); });
document.addEventListener('click', (e) => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); else hideTip(); });
function showTip(el) {
  let tip = $('#tip');
  if (!tip) { tip = document.createElement('div'); tip.id = 'tip'; document.body.appendChild(tip); }
  tip.textContent = el.dataset.tip;
  const r = el.getBoundingClientRect();
  tip.style.left = `${Math.min(window.innerWidth - 10, Math.max(10, r.left + r.width / 2))}px`;
  tip.style.top = `${r.top - 8}px`;
  tip.hidden = false;
}
function hideTip() { const tip = $('#tip'); if (tip) tip.hidden = true; }

/* ================= 印刷 ================= */
function printHTML(p, ex) {
  const age = ageAt(p.birth, ex.date);
  return `<div class="pr-head"><div class="pr-title">${isBasic(ex) ? '歯周基本検査' : '歯周組織検査（ペリオチャート）'}</div><div class="pr-clinic">${esc(settings.clinicName)}</div></div>
    <table class="pr-info">
      <tr><th>氏名</th><td>${esc(p.name)} 様</td><th>ふりがな</th><td>${esc(p.kana || '')}</td><th>カルテ番号</th><td>${esc(p.chartNo || '')}</td></tr>
      <tr><th>生年月日</th><td>${p.birth ? `${fmtDate(p.birth)}（${age}歳）` : ''}</td><th>検査日</th><td>${fmtDate(ex.date)}</td><th>検査者</th><td>${esc(ex.examiner || '')}</td></tr>
    </table>
    ${chartHTML(ex, { print: true })}
    <div class="pr-stats">${statsHTML(calcStats(ex))}</div>
    <div class="pr-legend"><span><i class="lg bop"></i>出血（BOP）</span><span><i class="lg pus"></i>排膿</span>
      <span><i class="lg p4"></i>PPD 4〜5mm</span><span><i class="lg p6"></i>PPD 6mm以上</span>
      ${isBasic(ex) ? '<span>ポケットは1歯1点（いちばん深い所）</span>' : `${is4(ex) ? '<span>4点法（中央は深い所だけ）</span>' : ''}<span><i class="lg fu"></i>根分岐部病変（Lindhe分類 Ⅰ〜Ⅲ度）</span><span><i class="lg pl"></i>プラーク付着</span>`}
      <span>動揺度 0〜3</span><span>斜線：欠損歯</span></div>`;
}
function setPage(orientation) {
  let st = $('#pagestyle');
  if (!st) { st = document.createElement('style'); st.id = 'pagestyle'; document.head.appendChild(st); }
  st.textContent = `@media print { @page { size: A4 ${orientation}; margin: ${orientation === 'portrait' ? '10mm 11mm' : '8mm 9mm'}; } }`;
}
async function printExam(p, ex) {
  setPage('landscape');
  document.body.classList.remove('pr-portrait');
  $('#print').innerHTML = printHTML(p, ex);
  setTimeout(() => window.print(), 50);
}
// 患者さん説明用（A4縦）：前回との比較表・推移グラフ・前回との差つきのチャート・コメント欄
function trendSheetHTML(p, liveAsc) {
  const cur = liveAsc[liveAsc.length - 1];
  const prev = [...liveAsc.slice(0, -1)].reverse().find((e) => examKind(e) === examKind(cur)) || null; // 前回は同じ種類の検査
  const sc = calcStats(cur), sp = prev ? calcStats(prev) : null;
  const rows = TRENDS.map((m) => {
    const vals = liveAsc.map((e) => ({ date: e.date, kind: examKind(e), v: calcStats(e)[m.key] }));
    return `<tr><th>${esc(m.label)}</th><td>${sp ? fmtTrend(m, sp[m.key]) : '—'}</td><td class="now">${fmtTrend(m, sc[m.key])}</td><td>${trendDelta(m, vals) || '—'}</td><td class="desc">${esc(m.desc)}</td></tr>`;
  }).join('');
  const dc = diffCounts(cur, prev);
  return `<div class="pr-head"><div class="pr-title">歯周病検査の結果と経過</div><div class="pr-clinic">${esc(settings.clinicName)}</div></div>
    <div class="ts-who"><b>${esc(p.name)}</b> 様　　今回の検査：${fmtDate(cur.date)}${prev ? `　　前回：${fmtDate(prev.date)}` : ''}　　検査の回数：${liveAsc.length}回</div>
    <table class="ts-table"><thead><tr><th>項目</th><th>前回</th><th>今回</th><th>変化</th><th>見かた</th></tr></thead><tbody>${rows}</tbody></table>
    ${liveAsc.length > 1 ? `<div class="ts-charts">${trendCardsHTML(liveAsc, { keys: ['boppct', 'ge4pct', 'pcr', 'mean'], noHover: true, w: 240, h: 120 })}</div>` : ''}
    <div class="ts-sub">今回のチャート${prev && !dc.other ? `（前回より${DIFF_MIN}mm以上変わった${isBasic(cur) ? '歯' : '部位'}に印：<i class="dif dn">−</i>浅くなった ${dc.better}${unitOf(cur)}／<i class="dif up">+</i>深くなった ${dc.worse}${unitOf(cur)}）` : ''}</div>
    ${chartHTML(cur, { print: true, prev })}
    <div class="ts-comment"><div>担当者より</div></div>`;
}
function printTrend(p, liveAsc) {
  setPage('portrait');
  document.body.classList.add('pr-portrait');
  $('#print').innerHTML = trendSheetHTML(p, liveAsc);
  setTimeout(() => window.print(), 50);
}

// 紙カルテ用（当院の「精密・再評価検査」の1回分の欄と同じ並び）：横150mm×縦42mm。切って紙カルテの空いた欄に貼る
// 並び：動揺度／頬側／口蓋側／プラーク／歯の番号／プラーク／舌側／頬側／動揺度。1歯3マス、出血は赤丸、欠損は斜線
const STRIP = { w: 150, h: 42, lab: 17 };
// iPhone・iPad の Safari は印刷で少し大きく刷る（2026-11-14 の実測：150×42mm が 160×44.5mm に）。その分を先に縮める。設定画面で測った寸法から直せる
const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const stripScale = () => settings.stripScale || (isIOS() ? { x: 150 / 160, y: 42 / 44.5 } : { x: 1, y: 1 });
const warekiShort = (iso) => { const [y, m, d] = (iso || '').split('-').map(Number); return y ? `R${y - 2018}.${m}.${d}` : ''; };
function stripMarkup(ex, o = {}) { // 枠の中身（座標は mm、横150×縦42）。o.values＝線・見出し・歯の番号を描かず、数字・出血などだけ（欄が印刷されたシールに重ねて刷る）
  const { w, h, lab } = STRIP, tw = (w - lab) / 16, cw = tw / 3, rh = h / 9, V = !!o.values;
  const T = ex.teeth, basic = isBasic(ex);
  const out = [];
  const f2 = (n) => n.toFixed(2);
  const line = (x1, y1, x2, y2, sw = 0.2, extra = '') => out.push(`<line x1="${f2(x1)}" y1="${f2(y1)}" x2="${f2(x2)}" y2="${f2(y2)}" stroke="#222" stroke-width="${sw}" ${extra}/>`);
  const text = (x, y, str, size, extra = '') => out.push(`<text x="${f2(x)}" y="${f2(y)}" font-size="${size}" text-anchor="middle" dominant-baseline="central" ${extra}>${esc(String(str))}</text>`);
  const tx = (i) => lab + i * tw; // i 番目の歯の左端
  const sub = lab * 0.48; // 見出しの「ポケット」と「頬側・口蓋」の境
  if (!V) {
  // 外枠と横の線
  out.push(`<rect x="0" y="0" width="${w}" height="${h}" fill="none" stroke="#222" stroke-width="0.35"/>`);
  for (let r = 1; r < 9; r++) {
    const inPocket = r === 2 || r === 7; // 「ポケット」の見出しの中は、右側だけ線を引く
    line(inPocket ? sub : 0, r * rh, w, r * rh, r === 4 || r === 5 ? 0.3 : 0.2);
  }
  line(lab, 0, lab, h, 0.3);
  line(sub, rh, sub, rh * 3); line(sub, rh * 6, sub, rh * 8);
  // 見出し
  const L = (r, str, x = lab / 2, size = 2.1) => text(x, (r + 0.5) * rh, str, size, 'font-weight="600"');
  L(0, '動揺度検査'); L(8, '動揺度検査'); L(3, 'プラーク'); L(5, 'プラーク');
  text(sub / 2, 2 * rh, 'ポケット', 1.8, 'font-weight="600"'); text(sub / 2, 7 * rh, 'ポケット', 1.8, 'font-weight="600"');
  const sx = (sub + lab) / 2;
  L(1, '頬側', sx); L(2, '口蓋', sx); L(6, '舌側', sx); L(7, '頬側', sx);
  // 縦の線（歯の境目は実線、1歯の中の3マスは点線）
  for (let i = 0; i <= 16; i++) {
    const x = tx(i);
    if (i > 0 && i < 16) line(x, 0, x, h, i === 8 ? 0.45 : 0.2);
    if (i < 16) for (const j of [1, 2]) for (const r of [1, 2, 6, 7]) line(x + j * cw, r * rh, x + j * cw, (r + 1) * rh, 0.12, 'stroke-dasharray="0.5 0.5"');
  }
  }
  if (o.date) text(lab / 2, 4.5 * rh, o.date, 2.3, 'font-weight="700"'); // 歯の番号の段の見出し（空いているマス）に日付
  const rows = [
    { r: 0, row: UPPER, kind: 'mob' }, { r: 1, row: UPPER, kind: 'ppd', side: 'b' }, { r: 2, row: UPPER, kind: 'ppd', side: 'l' },
    { r: 3, row: UPPER, kind: 'pl' }, { r: 4, row: UPPER, kind: 'num' }, { r: 5, row: LOWER, kind: 'pl' },
    { r: 6, row: LOWER, kind: 'ppd', side: 'l' }, { r: 7, row: LOWER, kind: 'ppd', side: 'b' }, { r: 8, row: LOWER, kind: 'mob' },
  ];
  for (const { r, row, kind, side } of rows) row.forEach((t, i) => {
    const x = tx(i), y = r * rh, th = T[t];
    if (kind === 'num') { if (!V) text(x + tw / 2, y + rh / 2, t % 10, 2.4); return; }
    if (kind === 'pl') { // 紙と同じ×の枠。プラークの付いた面を薄く塗る
      const up = isUpper(t), rt = isPtRight(t);
      const map = { top: up ? 'b' : 'l', bottom: up ? 'l' : 'b', left: rt ? 'd' : 'm', right: rt ? 'm' : 'd' };
      const P = (a, b) => `${f2(a)},${f2(b)}`, c = P(x + tw / 2, y + rh / 2);
      const tri = { top: [P(x, y), P(x + tw, y)], bottom: [P(x, y + rh), P(x + tw, y + rh)], left: [P(x, y), P(x, y + rh)], right: [P(x + tw, y), P(x + tw, y + rh)] };
      for (const k of Object.keys(tri)) if (!basic && !th.missing && th.pl && th.pl[map[k]]) out.push(`<polygon points="${tri[k].join(' ')} ${c}" fill="#bbb"/>`);
      if (!V) { line(x, y, x + tw, y + rh, 0.12); line(x + tw, y, x, y + rh, 0.12); }
      return;
    }
    if (th.missing) { if (kind === 'ppd') line(x + 0.6, y + rh - 0.6, x + tw - 0.6, y + 0.6, 0.3); return; }
    if (kind === 'mob') { if (th.mob != null) text(x + tw / 2, y + rh / 2, th.mob, 2.6); return; }
    // ポケット：基本検査は頬側の真ん中のマスに1つだけ
    const keys = basic ? (side === 'b' ? [null, 'x', null] : [null, null, null]) : screenKeys(t, side);
    keys.forEach((k, j) => {
      if (!k) return;
      const v = th.ppd[k];
      const cx = x + (j + 0.5) * cw, cy = y + rh / 2;
      if (v != null) text(cx, cy, v, v >= 10 ? 2 : 2.7, v >= 4 ? 'font-weight="700"' : '');
      if (th.bop && th.bop[k]) out.push(`<circle cx="${f2(cx)}" cy="${f2(cy)}" r="${f2(Math.min(cw, rh) / 2 - 0.1)}" fill="none" stroke="#d00" stroke-width="0.3"/>`);
      if (th.pus && th.pus[k]) out.push(`<polygon points="${f2(cx + cw / 2 - 1.1)},${f2(y + 0.3)} ${f2(cx + cw / 2 - 0.2)},${f2(y + 0.3)} ${f2(cx + cw / 2 - 0.65)},${f2(y + 1.1)}" fill="#b45309"/>`);
    });
  });
  return out.join('');
}
function stripSVG(ex) {
  const { w, h } = STRIP, sc = stripScale();
  return `<svg class="strip-svg" xmlns="http://www.w3.org/2000/svg" width="${(w * sc.x).toFixed(2)}mm" height="${(h * sc.y).toFixed(2)}mm" viewBox="0 0 ${w} ${h}" font-family="-apple-system, 'Hiragino Sans', sans-serif" fill="#111">${stripMarkup(ex)}</svg>`;
}
const rulerSVG = (sc) => `<svg width="${(102 * sc.x).toFixed(2)}mm" height="${(5 * sc.y).toFixed(2)}mm" viewBox="-1 0 102 5" preserveAspectRatio="none"><line x1="0" y1="4.5" x2="100" y2="4.5" stroke="#333" stroke-width="0.3"/>${Array.from({ length: 11 }, (_, i) => `<line x1="${i * 10}" y1="${i % 5 ? 2.5 : 0.5}" x2="${i * 10}" y2="4.5" stroke="#333" stroke-width="0.3"/>`).join('')}</svg>`;
const stripDateHTML = (p, ex) => `<div class="strip-date">${esc(warekiShort(ex.date))}${isBasic(ex) ? '　基本検査' : ''}<span class="strip-who">${esc(p.chartNo ? `No.${p.chartNo}` : '')}</span></div>`;
function stripSheetHTML(p, ex) {
  // A4に刷って、四隅の外の目印で切る。下に大きさを確かめる 10cm の物差し（枠と同じ倍率）
  const sc = stripScale();
  return `<div class="strip-page">
    ${stripDateHTML(p, ex)}
    <div class="strip-box">${stripSVG(ex)}<i class="cm tl"></i><i class="cm tr"></i><i class="cm bl"></i><i class="cm br"></i></div>
    <div class="strip-ruler">${rulerSVG(sc)}<span>この線が 10cm なら、大きさは合っています</span></div>
  </div>`;
}
// 横150mm×縦94mm の紙（手で切った紙）に刷る：枠を「ポストカード（100×148mm）1枚分の画像」にして、共有→プリントで刷る。
// Safari の印刷は上下に約13mm の余白（URL・ページ番号）を取り、150mm の枠が入らないため（2026-11-14 iPhone で2ページに分かれた）。
// 紙は短い辺から入れる。枠は90度回して、紙の長い辺に沿わせる。プリンターは画像を紙の刷れる範囲に縮めて刷る（フチなしでなければ端に余白が残る）。
// 紙を横長に持って読むとき：左＝先に入る辺、上＝画像の右。上下の位置は settings.stripOff.c（mm、＋で上へ）
const CARD = { w: 100, h: 148, pxmm: 12 };
const stripOff = () => ({ c: 0, ...(settings.stripOff || {}) });
// PDF にして刷る（2026-12-05）：画像だと iPhone・プリンターが余白を取って縮め、枠が長さ約10〜13cm になった。
// PDF のページを用紙と同じ 100×148mm にし、枠を90度回して長い辺に沿わせる。枠の長さは settings.cardLen（初期140mm、130〜148mm）
const CARD_LEN0 = 140;
const cardLen = () => Math.max(130, Math.min(CARD.h, Number(settings.cardLen) || CARD_LEN0));
function cardSize() {
  const off = stripOff(), PW = CARD.w, PH = CARD.h, L = cardLen(), k = L / STRIP.w, Hs = STRIP.h * k, dateH = 6, blockH = dateH + Hs;
  return { PW, PH, L, k, Hs, dateH, blockH, off };
}
function cardPageSVG(p, ex) {
  const { PH, PW, L, Hs, dateH, blockH, off } = cardSize();
  const X0 = (PW - blockH) / 2 + off.c; // ＋で上へ（紙を横長に持ったとき）
  const Y0 = (PH - L) / 2;
  const date = `${esc(warekiShort(ex.date))}${isBasic(ex) ? '　基本検査' : ''}`;
  const no = esc(p.chartNo ? `No.${p.chartNo}` : '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${PW * CARD.pxmm}" height="${PH * CARD.pxmm}" viewBox="0 0 ${PW} ${PH}">
    <rect x="0" y="0" width="${PW}" height="${PH}" fill="#fff"/>
    <g transform="translate(${(X0 + blockH).toFixed(2)} ${Y0.toFixed(2)}) rotate(90)" font-family="'Hiragino Sans', 'Hiragino Kaku Gothic ProN', sans-serif" fill="#111">
      <text x="2" y="4.3" font-size="3.6" font-weight="700">${date}</text><text x="32" y="4.3" font-size="3.2" fill="#555">${no}</text>
      <svg x="0" y="${dateH}" width="${L}" height="${Hs.toFixed(2)}" viewBox="0 0 ${STRIP.w} ${STRIP.h}">${stripMarkup(ex)}</svg>
    </g></svg>`;
}
async function cardPageCanvas(p, ex) {
  const url = URL.createObjectURL(new Blob([cardPageSVG(p, ex)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('印刷用の画像を作れませんでした')); img.src = url; });
    const { PW, PH } = cardSize();
    const cv = document.createElement('canvas');
    cv.width = Math.round(PW * CARD.pxmm); cv.height = Math.round(PH * CARD.pxmm);
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  } finally { URL.revokeObjectURL(url); }
}
// 1ページの PDF（ページ＝wmm×hmm、JPEG を1枚ページいっぱいに置く）を作る。外部の部品は使わない
function jpegPDF(jpg, wpx, hpx, wmm, hmm) {
  const pt = (mm) => (mm * 72 / 25.4).toFixed(2), W = pt(wmm), H = pt(hmm);
  const enc = new TextEncoder(), parts = [], offs = [];
  let len = 0;
  const add = (x) => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, body) => { offs[n] = len; add(`${n} 0 obj\n`); body(); add('\nendobj\n'); };
  const content = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
  add('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'));
  obj(3, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`));
  obj(4, () => { add(`<< /Type /XObject /Subtype /Image /Width ${wpx} /Height ${hpx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`); add(jpg); add('\nendstream'); });
  obj(5, () => add(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`));
  const xref = len;
  add(`xref\n0 6\n0000000000 65535 f \n${offs.slice(1).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  add(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
async function cardPagePDF(p, ex) {
  const cv = await cardPageCanvas(p, ex);
  const jb = await new Promise((res) => cv.toBlob(res, 'image/jpeg', 0.95));
  const jpg = new Uint8Array(await jb.arrayBuffer());
  return { pdf: jpegPDF(jpg, cv.width, cv.height, CARD.w, CARD.h), png: await new Promise((res) => cv.toBlob(res, 'image/png')) };
}
async function printStripCard(p, ex) {
  openDialog(`<div class="dlg-body"><div class="spin"></div><p class="dlg-msg" style="text-align:center">印刷用のPDFを作っています…</p></div>`);
  let out;
  try { out = await cardPagePDF(p, ex); } catch (e) { closeDialog(); await notify(String(e.message || e)); return; }
  const file = new File([out.pdf], `perio-${(p.chartNo || 'chart').replace(/[^\w-]/g, '')}-${ex.date || ''}.pdf`, { type: 'application/pdf' });
  const view = URL.createObjectURL(out.png);
  openDialog(`<div class="dlg-body"><h2>150×94mm の紙に刷る</h2>
    <div class="cardprev"><img src="${view}" alt="印刷する内容（ポストカード1枚分）"></div>
    <p class="sub" style="text-align:center">ポストカード（100×148mm）1枚分のPDF・枠の長さ ${cardLen()}mm</p>
    <ol class="cardsteps"><li>下の「共有・プリント」→ 共有の画面で「<b>プリント</b>」</li><li>用紙サイズは「<b>ポストカード</b>」</li><li>紙は<b>短い辺から</b>プリンターに入れる</li></ol>
    <div class="dlg-actions"><button class="btn" data-close>閉じる</button><button class="btn primary big" id="cardShare">共有・プリント</button></div></div>`);
  const d = $('#dlg');
  d.onclose = () => URL.revokeObjectURL(view);
  $('#cardShare').onclick = () => saveFile(file, 'ペリオチャート').catch(() => {}); // 押した瞬間に共有の画面を出す（画像は先に作ってある）
}
function printStrip(p, ex) {
  let st = $('#pagestyle');
  if (!st) { st = document.createElement('style'); st.id = 'pagestyle'; document.head.appendChild(st); }
  st.textContent = '@media print { @page { size: A4 portrait; margin: 15mm 15mm; } }'; // A4に刷って切る（iPhone は用紙の大きさの指定を使わない）
  document.body.classList.add('pr-portrait');
  $('#print').innerHTML = stripSheetHTML(p, ex);
  setTimeout(() => window.print(), 50);
}
// 設定画面：紙カルテ用の印刷（150×94mm の紙の位置／A4の大きさ）
function stripSettingsHTML() {
  const sc = stripScale(), off = stripOff(), pct = (v) => `${(v * 100).toFixed(1)}%`;
  return `<section class="card"><h2>紙カルテ用の印刷</h2>
    <h3 class="exh">150×94mm の紙（PDFにして刷る）</h3>
    <p class="sub">共有の画面で「プリント」、用紙サイズは「ポストカード」、紙は短い辺から入れます。枠が紙の上か下に寄るときは、ここで動かします（紙を横長に、文字が読める向きで持ったとき）。</p>
    <div class="row-tools stmove"><button class="btn" data-mv="up">↑ 上へ 1mm</button><button class="btn" data-mv="down">↓ 下へ 1mm</button>
      <span class="sub">いま：${off.c === 0 ? '真ん中' : off.c > 0 ? `上へ ${off.c}mm` : `下へ ${-off.c}mm`}</span></div>
    <p class="sub">枠の長さ：両端が切れたら縮め、余白が残ったら伸ばします（${130}〜${CARD.h}mm）。</p>
    <div class="row-tools stmove"><button class="btn" data-len="-1">− 1mm</button><span class="sub">いま：<b>${cardLen()}mm</b>${settings.cardLen ? '' : '（初期値）'}</span><button class="btn" data-len="1">＋ 1mm</button>
      <button class="btn primary" id="stprint">試しに刷る</button></div>
    <h3 class="exh">A4に刷って切る（枠 横${STRIP.w}mm×縦${STRIP.h}mm）</h3>
    <p class="sub">今の倍率：横 ${pct(sc.x)}・縦 ${pct(sc.y)}${settings.stripScale ? '' : (isIOS() ? '（iPhone の初期値）' : '')}。刷れた枠の横と縦を測って入れると、次から合います。</p>
    <div class="row-tools"><label class="hfield">刷れた枠の横 <input id="stw" type="number" inputmode="decimal" step="0.5" class="text" style="width:90px" placeholder="${STRIP.w}"> mm</label>
      <label class="hfield">縦 <input id="sth" type="number" inputmode="decimal" step="0.5" class="text" style="width:80px" placeholder="${STRIP.h}"> mm</label>
      <button class="btn primary" id="stfit">大きさを合わせる</button><button class="btn" id="stprintA4">試しに刷る（A4）</button></div>
    <div class="row-tools"><button class="btn" id="streset">位置と大きさを初期値に戻す</button></div></section>`;
}
function bindStripSettings() {
  $('#stfit').onclick = async () => {
    const mw = parseFloat($('#stw').value), mh = parseFloat($('#sth').value);
    const ok = (v, t) => v > t * 0.7 && v < t * 1.3; // 大きく外れた数字（cm で入れた など）は受け付けない
    if (!ok(mw, STRIP.w) || !ok(mh, STRIP.h)) { await notify(`刷れた枠の横と縦を mm で入れてください（横はおよそ${STRIP.w}、縦はおよそ${STRIP.h}）。`); return; }
    const sc = stripScale();
    settings.stripScale = { x: sc.x * STRIP.w / mw, y: sc.y * STRIP.h / mh };
    await saveSettings();
    showSettings();
    notify('倍率を直しました。もう一度刷って、枠が横150mm×縦42mm になったか確かめてください。');
  };
  document.querySelectorAll('[data-mv]').forEach((b) => (b.onclick = async () => {
    const off = stripOff();
    off.c = Math.max(-20, Math.min(20, off.c + (b.dataset.mv === 'up' ? 1 : -1)));
    settings.stripOff = off;
    await saveSettings();
    showSettings();
  }));
  document.querySelectorAll('[data-len]').forEach((b) => (b.onclick = async () => {
    settings.cardLen = Math.max(130, Math.min(CARD.h, cardLen() + Number(b.dataset.len)));
    await saveSettings();
    showSettings();
  }));
  $('#streset').onclick = async () => { delete settings.stripScale; delete settings.stripOff; delete settings.cardLen; await saveSettings(); showSettings(); };
  $('#stprint').onclick = () => { const { patient, exams } = makeDemo(); printStripCard(patient, exams[0]); };
  $('#stprintA4').onclick = () => { const { patient, exams } = makeDemo(); printStrip(patient, exams[0]); };
}
// シール用紙（横182.5×縦257.5mm、ほぼB5）：「精密・再評価検査」の欄（横150×縦42mm）が印刷されたシールが縦に5枚。
// 欄の線はもう印刷してあるので、数字・出血・動揺度・欠損などだけを、選んだ1枚に重ねて刷る。画像にして共有→プリント（用紙サイズ B5）。
// 位置：sheetGeo＝用紙の上の端→1枚目の欄の上の線・左の端→欄の左の線・欄の上の線→次の欄の上の線（mm。初期値は 2026-11-14 の写真からの推定）
// sheetCal＝プリンターのずれの補正（画像の中で、用紙の真ん中を中心に sx・sy 倍し、dx・dy ずらす）。試し刷りで測った値から合わせる
const SHEET = { w: 182.5, h: 257.5, n: 5, pxmm: 12 };
const SHEET_GEO0 = { top: 8.2, left: 16.2, pitch: 47.4 };
const sheetGeo = () => ({ ...SHEET_GEO0, ...(settings.sheetGeo || {}) });
const sheetCal = () => ({ sx: 1, sy: 1, dx: 0, dy: 0, ...(settings.sheetCal || {}) });
function sheetSVG(items, o = {}) { // items：[{ slot: 0〜4, ex }]。o.test＝欄の線も描く（試し刷り）、o.ghost＝欄を薄く描く（画面の見本）
  const g = sheetGeo(), c = sheetCal(), Cx = SHEET.w / 2, Cy = SHEET.h / 2;
  const f = (n) => (+n).toFixed(3);
  const empty = { teeth: Object.fromEntries([...UPPER, ...LOWER].map((t) => [t, { ppd: {}, bop: {}, pus: {}, pl: {} }])) };
  const body = [];
  for (let i = 0; i < SHEET.n; i++) {
    const it = items.find((x) => x.slot === i), y = g.top + i * g.pitch;
    const inner = [];
    if (o.ghost) inner.push(`<g opacity="0.22">${stripMarkup(empty)}</g>`);
    if (o.test) inner.push(stripMarkup(it ? it.ex : empty, { date: it && it.ex.date ? warekiShort(it.ex.date) : '' }));
    else if (it) inner.push(stripMarkup(it.ex, { values: true, date: warekiShort(it.ex.date) + (isBasic(it.ex) ? ' 基本' : '') }));
    if (inner.length) body.push(`<svg x="${f(g.left)}" y="${f(y)}" width="${STRIP.w}" height="${STRIP.h}" viewBox="0 0 ${STRIP.w} ${STRIP.h}" overflow="visible">${inner.join('')}</svg>`);
  }
  if (o.test) { // 物差し（10cm）と説明
    const y5 = g.top + (SHEET.n - 1) * g.pitch + STRIP.h + 3, x0 = g.left;
    body.push(`<g stroke="#333" stroke-width="0.3"><line x1="${f(x0)}" y1="${f(y5 + 4)}" x2="${f(x0 + 100)}" y2="${f(y5 + 4)}"/>${Array.from({ length: 11 }, (_, i) => `<line x1="${f(x0 + i * 10)}" y1="${f(y5 + (i % 5 ? 2 : 0))}" x2="${f(x0 + i * 10)}" y2="${f(y5 + 4)}"/>`).join('')}</g>`);
    body.push(`<text x="${f(x0 + 103)}" y="${f(y5 + 3.5)}" font-size="2.6">← 10cm（試し刷り）</text>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.round(SHEET.w * SHEET.pxmm)}" height="${Math.round(SHEET.h * SHEET.pxmm)}" viewBox="0 0 ${SHEET.w} ${SHEET.h}" font-family="'Hiragino Sans', 'Hiragino Kaku Gothic ProN', sans-serif" fill="#111">
    <rect x="0" y="0" width="${SHEET.w}" height="${SHEET.h}" fill="#fff"/>
    <g transform="translate(${f(Cx + c.dx)} ${f(Cy + c.dy)}) scale(${f(c.sx)} ${f(c.sy)}) translate(${f(-Cx)} ${f(-Cy)})">${body.join('')}</g></svg>`;
}
async function svgToPNG(svg, wpx, hpx) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error('画像を作れませんでした')); img.src = url; });
    const cv = document.createElement('canvas');
    cv.width = wpx; cv.height = hpx;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    g.drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise((res) => cv.toBlob(res, 'image/png'));
  } finally { URL.revokeObjectURL(url); }
}
const sheetPNG = (items, o) => svgToPNG(sheetSVG(items, o), Math.round(SHEET.w * SHEET.pxmm), Math.round(SHEET.h * SHEET.pxmm));
const SHEET_STEPS = `<ol class="cardsteps"><li>「共有・プリント」→ 共有の画面で「<b>プリント</b>」</li><li>用紙サイズは「<b>B5</b>」</li><li>シール用紙は、<b>1枚目（いちばん上）の欄が先に入る向き</b>で入れる（向きは試し刷りで確かめる）</li></ol>`;
async function shareSheet(items, o, title, note, after) {
  openDialog(`<div class="dlg-body"><div class="spin"></div><p class="dlg-msg" style="text-align:center">印刷用の画像を作っています…</p></div>`);
  let blob;
  try { blob = await sheetPNG(items, o); } catch (e) { closeDialog(); await notify(String(e.message || e)); return; }
  const file = new File([blob], `perio-sheet-${Date.now()}.png`, { type: 'image/png' });
  const view = URL.createObjectURL(blob);
  openDialog(`<div class="dlg-body"><h2>${title}</h2>${note || ''}
    <div class="cardprev sheetprev"><img src="${view}" alt="印刷する画像"></div>${SHEET_STEPS}
    <div class="dlg-actions"><button class="btn" data-close>閉じる</button><button class="btn primary big" id="sheetShare">共有・プリント</button></div></div>`);
  $('#dlg').onclose = () => URL.revokeObjectURL(view);
  $('#sheetShare').onclick = () => { saveFile(file, 'ペリオチャート').catch(() => {}); if (after) after(); };
}
function printSheet(p, ex) { // どのシールに刷るか選ぶ（使い残しのシールにも刷れる）
  let slot = Math.max(0, Math.min(SHEET.n - 1, (settings.sheetNext || 1) - 1));
  const draw = () => {
    $('#sheetSlots').innerHTML = Array.from({ length: SHEET.n }, (_, i) => `<button class="btn${i === slot ? ' primary' : ''}" data-slot="${i}">${i + 1}枚目</button>`).join('');
    $('#sheetMini').innerHTML = sheetSVG([{ slot, ex }], { ghost: true }).replace(/ width="\d+" height="\d+"/, ' class="sheetmini"');
    document.querySelectorAll('[data-slot]').forEach((b) => (b.onclick = () => { slot = +b.dataset.slot; draw(); }));
  };
  openDialog(`<div class="dlg-body"><h2>シール用紙に刷る</h2>
    <p class="sub">どのシールに刷りますか？（上から数えて。使い残しのシールにも刷れます）</p>
    <div class="row-tools sheetslots" id="sheetSlots"></div>
    <div class="cardprev" id="sheetMini"></div>
    <p class="sub">欄の線・歯の番号は用紙に印刷してあるので、数字・出血（赤丸）・動揺度・欠損（斜線）・プラークと、空いているマスに日付だけを刷ります。</p>
    <div class="dlg-actions"><button class="btn" data-close>やめる</button><button class="btn primary big" id="sheetGo">印刷の画像を作る</button></div></div>`);
  draw();
  $('#sheetGo').onclick = () => shareSheet([{ slot, ex }], {}, `シール用紙の${slot + 1}枚目に刷る`, '', async () => { settings.sheetNext = (slot + 1) % SHEET.n + 1; await saveSettings(); });
}
// 設定画面：シール用紙の位置合わせ
function sheetSettingsHTML() {
  const g = sheetGeo(), c = sheetCal();
  const num = (id, v, w = 80) => `<input id="${id}" type="number" inputmode="decimal" step="0.1" class="text" style="width:${w}px" value="${v}">`;
  const blank = (id, ph) => `<input id="${id}" type="number" inputmode="decimal" step="0.5" class="text" style="width:80px" placeholder="${ph}">`;
  const mv = (v, a, b) => (Math.abs(v) < 0.05 ? 'そのまま' : `${v > 0 ? a : b} ${Math.abs(v).toFixed(1)}mm`);
  return `<section class="card"><h2>シール用紙（B5・5枚）に刷る</h2>
    <p class="sub">欄が印刷されたシール用紙（横182.5×縦257.5mm）に、数字などだけを重ねて刷ります。共有の画面で「プリント」、用紙サイズは「B5」。</p>
    <h3 class="exh">① 用紙の欄の位置（定規で測る）</h3>
    <div class="row-tools"><label class="hfield">上の端 → 1枚目の欄の上の線 ${num('sgTop', g.top)} mm</label>
      <label class="hfield">左の端 → 欄の左の線 ${num('sgLeft', g.left)} mm</label>
      <label class="hfield">欄の上の線 → 次の欄の上の線 ${num('sgPitch', g.pitch)} mm</label>
      <button class="btn primary" id="sgSave">保存</button></div>
    <h3 class="exh">② 試し刷り（普通紙に刷って、シール用紙と重ねて光に透かす）</h3>
    <div class="row-tools"><button class="btn primary" id="sgTest">試しに刷る</button></div>
    <p class="sub">試し刷りの1枚目の欄を測って入れると、次から合います（分からない所は空けたままでよい）。</p>
    <div class="row-tools"><label class="hfield">欄の横 ${blank('scW', STRIP.w)} mm</label><label class="hfield">縦 ${blank('scH', STRIP.h)} mm</label>
      <label class="hfield">上の端から ${blank('scT', g.top)} mm</label><label class="hfield">左の端から ${blank('scL', g.left)} mm</label>
      <button class="btn primary" id="scFit">合わせる</button></div>
    <h3 class="exh">③ 少しずつ動かす</h3>
    <div class="row-tools stmove"><button class="btn" data-smv="up">↑ 0.5mm</button><button class="btn" data-smv="down">↓ 0.5mm</button><button class="btn" data-smv="left">← 0.5mm</button><button class="btn" data-smv="right">→ 0.5mm</button></div>
    <p class="sub">いま：上下 ${mv(-c.dy, '上へ', '下へ')}・左右 ${mv(c.dx, '右へ', '左へ')}・大きさ 横 ${(c.sx * 100).toFixed(1)}%・縦 ${(c.sy * 100).toFixed(1)}%</p>
    <div class="row-tools"><button class="btn" id="sgReset">シール用紙の位置を初期値に戻す</button></div></section>`;
}
function bindSheetSettings() {
  const val = (id) => parseFloat($('#' + id).value);
  const save = async (msg) => { await saveSettings(); showSettings(); if (msg) notify(msg); };
  $('#sgSave').onclick = async () => {
    const top = val('sgTop'), left = val('sgLeft'), pitch = val('sgPitch');
    if (!(top >= 0 && top < 40 && left >= 0 && left < 40 && pitch >= STRIP.h && pitch < 60)) { await notify('mm で入れてください（上の端はおよそ8、左の端はおよそ16、次の欄まではおよそ47）。'); return; }
    settings.sheetGeo = { top, left, pitch };
    await save('用紙の欄の位置を保存しました。');
  };
  $('#sgTest').onclick = () => { const { exams } = makeDemo(); shareSheet([0, 1, 2, 3, 4].map((slot) => ({ slot, ex: exams[0] })), { test: true }, 'シール用紙の試し刷り',
    '<p class="sub">普通紙に刷り、シール用紙と重ねて光に透かして、線が重なるか見ます。ずれていたら1枚目の欄を測って、設定の②に入れます。</p>'); };
  $('#scFit').onclick = async () => {
    // 刷れた位置＝O＋k×(画像の中の位置)。測った値から k（プリンターの倍率）と O（ずれ）を出し、ちょうどになる補正を逆算する
    const g = sheetGeo(), c = sheetCal(), Cx = SHEET.w / 2, Cy = SHEET.h / 2;
    const W = val('scW'), H = val('scH'), T = val('scT'), L = val('scL');
    const ok = (v, t) => v > t * 0.7 && v < t * 1.3;
    if ((W && !ok(W, STRIP.w)) || (H && !ok(H, STRIP.h)) || (T && !(T > 0 && T < 40)) || (L && !(L > 0 && L < 40)) || !(W || H || T || L)) { await notify(`試し刷りの1枚目の欄を mm で入れてください（横はおよそ${STRIP.w}、縦はおよそ${STRIP.h}）。`); return; }
    const kx = W ? W / (STRIP.w * c.sx) : 1 / c.sx, ky = H ? H / (STRIP.h * c.sy) : (W ? kx : 1 / c.sy); // 縦を測っていなければ横と同じ倍率とみなす
    const n = { ...c, sx: 1 / kx, sy: 1 / ky };
    const imgX = Cx + c.dx + c.sx * (g.left - Cx), imgY = Cy + c.dy + c.sy * (g.top - Cy); // 1枚目の欄の左上（画像の中）
    if (L) { const Ox = L - kx * imgX; n.dx = (g.left - Ox) / kx - Cx - n.sx * (g.left - Cx); } else n.dx = c.dx;
    if (T) { const Oy = T - ky * imgY; n.dy = (g.top - Oy) / ky - Cy - n.sy * (g.top - Cy); } else n.dy = c.dy;
    settings.sheetCal = n;
    await save('補正しました。もう一度試し刷りをして、重なるか確かめてください。');
  };
  document.querySelectorAll('[data-smv]').forEach((b) => (b.onclick = async () => {
    const c = sheetCal(), d = b.dataset.smv;
    if (d === 'up') c.dy -= 0.5; if (d === 'down') c.dy += 0.5; if (d === 'left') c.dx -= 0.5; if (d === 'right') c.dx += 0.5;
    c.dx = Math.max(-20, Math.min(20, c.dx)); c.dy = Math.max(-20, Math.min(20, c.dy));
    settings.sheetCal = c;
    await save();
  }));
  $('#sgReset').onclick = async () => { delete settings.sheetGeo; delete settings.sheetCal; await save(); };
}
// 印刷ボタン：どの形で印刷するか選ぶ
function choosePrint(p, ex) {
  openDialog(`<div class="dlg-body"><h2>印刷</h2>
    <div class="prchoice">
      <button class="btn big" id="prSheet"><b>シール用紙（B5・5枚）</b><small>欄が印刷されたシールに、数字などだけを重ねて刷る。用紙サイズは「B5」</small></button>
      <button class="btn big" id="prCard"><b>紙カルテ用：150×94mm の紙</b><small>画像にして共有→プリント。用紙サイズは「ポストカード」、紙は短い辺から</small></button>
      <button class="btn big" id="prStrip"><b>紙カルテ用：A4に刷って切る</b><small>四隅の目印で切る</small></button>
      <button class="btn big" id="prA4"><b>検査表（A4横）</b><small>チャート・集計・凡例</small></button>
    </div>
    <div class="dlg-actions"><button class="btn" data-close>やめる</button></div></div>`);
  $('#prSheet').onclick = () => { closeDialog(); printSheet(p, ex); };
  $('#prCard').onclick = () => { closeDialog(); printStripCard(p, ex); };
  $('#prStrip').onclick = () => { closeDialog(); printStrip(p, ex); };
  $('#prA4').onclick = () => { closeDialog(); printExam(p, ex); };
}

/* ================= 設定：音声の案内 ================= */
const GUIDE_ITEMS = [
  ['知らせ', [['fail', '聞き取れなかったとき', '警告音＋「6番、部位をもう一度」'], ['area', 'エリアが変わったとき（出血）', 'チャイム（声なし。聞き取りは止めない）'], ['start', '始めたとき・モードを替えたとき', 'チャイム＋「出血モード、右上頬側から」']]],
  ['ポケットの道案内', [['boundary', '区切り', 'エリアの最後まで入ったらチャイム＋確定し、「次、左上頬側。1番」'], ['tooth', '歯の番号', '話している最中は次の歯に移るたびに「ポッ」、話し終えたら「5番」'], ['missing', '欠損歯を飛ばすとき', '「7番は欠損、6番へ」'], ['done', '全部位の入力完了', 'チャイム＋「全部位、入力しました」']]],
  ['確認', [['echo', '入れた内容の復唱', '「3、3、4」「7番 遠心 近心」（ポケットは数字が6個以下のとき）。そのぶん待ち時間が増えます'], ['okBeep', '正しく入ったときの小さな音', '入るたびに「ポッ」']]],
];
const OP_ITEMS = [['where', '「今どこ？」に答える', '「右上5、頬側、遠心です」'], ['modeVoice', '声でモード切り替え', '「出血モード」「ポケットモード」と言って切り替え'],
  ['foot', 'フットスイッチ（キー操作）', 'Bluetoothのページめくり用スイッチなど。→・スペースで聞き取りの開始／停止、←で直前の音声入力を取り消し']];
function guideSettingsHTML() {
  const g = settings.guide;
  const sw = ([k, l, d], dis) => `<label class="sw${dis ? ' dis' : ''}"><input type="checkbox" data-g="${k}" ${g[k] ? 'checked' : ''} ${dis ? 'disabled' : ''}><span><b>${l}</b><small>${d}</small></span></label>`;
  return `<section class="card"><h2>音声の案内</h2>
      <p class="sub">画面を見なくても入力できるように、声とチャイムで知らせます。音（ポッ・チャイム）の間は聞き取りを止めないので、話し続けて大丈夫です。言葉の案内（「次、左上頬側」など）の間（1〜3秒）だけ聞き取りを止めるので、案内が終わってから話してください。入力画面の「🔈 案内」で、その場だけ止めることもできます。</p>
      ${sw(['enabled', '音声の案内を使う', 'オフにすると、下の案内をすべて止めます'], false)}
      ${GUIDE_ITEMS.map(([h, list]) => `<div class="swgroup"><div class="swh">${h}</div>${list.map((it) => sw(it, !g.enabled)).join('')}</div>`).join('')}
      <div class="swgroup"><div class="swh">声の返し方（歯を選んだとき・場所を言って入れたとき）</div>
        <p class="sub">声で返す間（約1秒）は聞き取りを止めます。音（ポッ）は止めません。</p>
        <div class="row-tools">${[['each', '歯の名前・場所・数字をそれぞれ短く（「右上6」「近心」「近心 3」）'], ['short', '歯の名前と、入った数字だけ（場所はポッ）'], ['full', '全部（「右上6」「頬側 近心」「右上6 頬側 近心 3」）'], ['tone', '音だけ（ポッ）']].map(([v, l]) => `<label class="mini"><input type="radio" name="greply" value="${v}" ${replyMode() === v ? 'checked' : ''}> ${l}</label>`).join('')}</div></div>
      <div class="swgroup"><div class="swh">アプリの声と音の大きさ</div>
        <p class="sub">iPhone の音量とは別に、アプリの声と音だけを調整します（聞き取り中は iPhone の音量をゼロにできないため）。0% で無音になります。</p>
        <div class="row-tools"><input type="range" id="gvol" min="0" max="100" step="10" value="${Math.round(guideVol() * 100)}" style="width:220px"><b id="gvolv">${Math.round(guideVol() * 100)}%</b></div></div>
      <div class="swgroup"><div class="swh">声の速さ</div><div class="row-tools">
        ${[['normal', 'ふつう'], ['mid', '少し速い'], ['fast', '速い']].map(([v, l]) => `<label class="mini"><input type="radio" name="grate" value="${v}" ${g.rate === v ? 'checked' : ''}> ${l}</label>`).join('')}
        <button class="btn" id="gtest">試しに聞く</button></div></div>
    </section>
    <section class="card"><h2>声・スイッチでの操作</h2>${OP_ITEMS.map((it) => sw(it, false)).join('')}
      <div class="swgroup"><div class="swh">黙ったら区切る</div>
        <p class="sub">話の途中で、この時間だけ黙ったら、そこまでの言葉を確定します（仮入力が出ないまま、まとめて入るのを防ぐ）。区切ったあとの再開に0.3〜1秒かかるので、短すぎると話し始めの言葉が抜けることがあります。</p>
        <div class="row-tools">${[[0, 'しない'], [0.7, '0.7秒'], [1, '1秒'], [1.5, '1.5秒'], [2, '2秒']].map(([v, l]) => `<label class="mini"><input type="radio" name="csil" value="${v}" ${silenceSec() === v ? 'checked' : ''}> ${l}</label>`).join('')}</div></div></section>`;
}
function bindGuideSettings() {
  document.querySelectorAll('input[name=csil]').forEach((r) => (r.onchange = () => { settings.cutSilence = Number(r.value); saveSettings(); }));
  document.querySelectorAll('[data-g]').forEach((c) => (c.onchange = async () => {
    settings.guide[c.dataset.g] = c.checked;
    await saveSettings();
    if (c.dataset.g === 'enabled') showSettings();
  }));
  document.querySelectorAll('input[name=grate]').forEach((r) => (r.onchange = () => { settings.guide.rate = r.value; saveSettings(); }));
  $('#gvol').oninput = () => { $('#gvolv').textContent = `${$('#gvol').value}%`; };
  $('#gvol').onchange = () => { settings.guide.vol = Number($('#gvol').value); saveSettings(); unlockAudio(); guide([{ tone: 'chime', text: '左上、頬側' }]); };
  document.querySelectorAll('input[name=greply]').forEach((r) => (r.onchange = () => { settings.guide.reply = r.value; saveSettings(); }));
  $('#gtest').onclick = () => { unlockAudio(); guide([{ tone: 'chime', text: '左上、頬側' }, { tone: 'buzz', text: '6番、部位をもう一度' }]); };
}

/* ================= 測る順番の設定 ================= */
// id：'default'＝いつもの順番、'new'＝人を追加、ほか＝登録した人
function orderDialog(id) {
  const person = id === 'default' ? null : id === 'new' ? { id: uid(), name: '', order: null, basicOrder: null, isNew: true } : settings.examiners.find((e) => e.id === id);
  const clone = (x) => (x ? JSON.parse(JSON.stringify(x)) : null);
  const w = person
    ? { name: person.name, useDefault: !person.order, spec: clone(person.order) || clone(defaultSpec()), basic: clone(person.basicOrder) }
    : { spec: clone(defaultSpec()), basic: clone(settings.basicOrder) };
  openDialog(`<div class="dlg-body ord"><h2>${person ? (person.isNew ? '検査する人を追加' : `${esc(person.name)} の順番`) : 'いつもの順番'}</h2>
    ${person ? `<label class="field"><span>名前</span><input id="oname" value="${esc(w.name)}" placeholder="例：〇〇先生" autocomplete="off"></label>` : ''}
    <div id="oedit"></div>
    <div class="dlg-actions"><button class="btn" data-close>キャンセル</button><div class="grow"></div><button class="btn primary" id="osave">保存</button></div></div>`, true);
  const draw = () => {
    const sp = w.spec, custom = sp.preset === 'custom';
    const blocks = orderBlocks(sp), prob = custom ? orderProblems(blocks) : { miss: [], dup: [] };
    const sel = (cls, i, opts, v) => `<select class="${cls}" data-i="${i}">${opts.map(([k, l]) => `<option value="${k}" ${String(v) === String(k) ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    const QOPT = [[1, '右上'], [2, '左上'], [3, '左下'], [4, '右下']], DOPT = [['in', '8→1'], ['out', '1→8']];
    // 測り方は、道すじの図を押して選ぶ（図は今の「先に測る側」「始める所」で描く）
    const cur = person && w.useDefault ? 'default' : sp.preset;
    const st = { start: sp.start || 'R', first: sp.first || 'b' };
    const tile = (key, label, desc, bl, badge = '', merge = true) => `<button type="button" class="otile${cur === key ? ' on' : ''}" data-tile="${key}">${routeSVG(bl, merge)}
      <b>${label}${badge ? `<span class="badge">${badge}</span>` : ''}</b><small>${desc}</small></button>`;
    const chip = (attr, v, l, on) => `<button type="button" class="exchip${on ? ' on' : ''}" ${attr}="${v}">${l}</button>`;
    const precise = `<div class="otiles">
        ${person ? tile('default', 'いつもの順番', esc(orderSummary(defaultSpec())), orderBlocks(defaultSpec()), '標準') : ''}
        ${tile('z', '列ごと', ORDER_PRESETS.z.desc, orderBlocks({ preset: 'z', ...st }))}
        ${tile('loop', '一筆書き', ORDER_PRESETS.loop.desc, orderBlocks({ preset: 'loop', ...st }))}
        ${tile('tooth', '1歯ずつ', '1本ごとに頬側と舌側を測ってから次の歯へ', orderBlocks({ preset: 'tooth', ...st }))}
        ${tile('custom', '自分で作る', '上のどれにも当てはまらない人向け。区間を自由に並べる', custom ? blocks : [], '', false)}</div>
      <p class="onote">図：上から 上の頬側・上の口蓋側・下の舌側・下の頬側。左が患者さんの右。数字は測る順</p>
      ${cur === 'default' ? `<p class="sub">いつもの順番（${esc(orderSummary(defaultSpec()))}）で入力します。いつもの順番が変わると、この人も変わります。</p>`
      : !custom ? `<div class="osub">${sp.preset === 'tooth' ? `<div class="olab">先に測る側</div><div class="exchips">${chip('data-first', 'b', '頬側', st.first === 'b')}${chip('data-first', 'l', '舌側（口蓋側）', st.first === 'l')}</div>` : ''}
          <div class="olab">始める所</div><div class="exchips">${chip('data-start', 'R', '右上8から', st.start === 'R')}${chip('data-start', 'L', '左上8から', st.start === 'L')}</div>
          ${orderPreviewHTML(blocks)}</div>`
      : `<div class="osub"><div class="oblocks">${blocks.map((b, i) => `<div class="oblock"><b>${i + 1}</b>${sel('obq', i, QOPT, b.q)}${sel('obs', i, Object.entries(SIDE_LABEL), b.side)}${sel('obd', i, DOPT, b.dir)}
          <label class="mini"><input type="checkbox" class="obf" data-i="${i}" ${b.flip ? 'checked' : ''}> 1歯の中を逆に</label>
          <button class="tool" data-mv="${i}" data-d="-1" ${i ? '' : 'disabled'}>↑</button><button class="tool" data-mv="${i}" data-d="1" ${i < blocks.length - 1 ? '' : 'disabled'}>↓</button><button class="tool" data-rm="${i}">✕</button></div>`).join('')}
        <button class="btn" id="obadd">＋ 区間を追加</button>
        ${prob.miss.length || prob.dup.length ? `<p class="owarn">${prob.miss.length ? `入っていない所：${prob.miss.join('・')}　` : ''}${prob.dup.length ? `重なっている所：${prob.dup.join('・')}` : ''}</p>` : '<p class="ook">✓ 全部の部位が1回ずつ入っています</p>'}</div>
        <div class="obig">${routeSVG(blocks, false)}</div>${orderPreviewHTML(blocks)}</div>`}`;
    const bs = w.basic && w.basic.preset === 'custom' ? w.basic : null;
    const bq = bs ? [1, 2, 3, 4].filter((q) => bs.blocks.filter((b) => b.q === q).length !== 1).map((q) => QNAME[q]) : [];
    const basicSeqNow = basicSeqFrom(w.basic, person && w.useDefault ? defaultSpec() : w.spec);
    $('#oedit').innerHTML = `
      <h3 class="exh">精密検査（6点）の測り方 <small class="olab">図を押して選ぶ</small></h3>
      ${precise}
      <h3 class="exh">基本検査（1歯1点）</h3>
      <div class="orow">${[['same', '精密検査と同じ流れ'], ['custom', '自分で作る']].map(([v, l]) => `<label class="mini"><input type="radio" name="obasic" value="${v}" ${(bs ? 'custom' : 'same') === v ? 'checked' : ''}> ${l}</label>`).join('')}</div>
      ${bs ? `<div class="oblocks">${bs.blocks.map((b, i) => `<div class="oblock"><b>${i + 1}</b>${sel('bbq', i, QOPT, b.q)}${sel('bbd', i, DOPT, b.dir)}
          <button class="tool" data-bmv="${i}" data-d="-1" ${i ? '' : 'disabled'}>↑</button><button class="tool" data-bmv="${i}" data-d="1" ${i < bs.blocks.length - 1 ? '' : 'disabled'}>↓</button><button class="tool" data-brm="${i}">✕</button></div>`).join('')}
        <button class="btn" id="bbadd">＋ ブロックを追加</button>
        ${bq.length ? `<p class="owarn">右上・左上・左下・右下を1回ずつにしてください（${bq.join('・')}）</p>` : ''}</div>` : ''}
      <p class="ofirst">歯の順：${basicSeqNow.slice(0, 32).map((x) => toothName(x.t)).join(' → ')}</p>`;
    bind();
  };
  const blocksNow = () => orderBlocks(w.spec);
  const toCustom = () => { if (w.spec.preset !== 'custom') w.spec = { preset: 'custom', blocks: blocksNow() }; };
  const bind = () => {
    const d = $('#oedit');
    const on = (sel, ev, fn) => d.querySelectorAll(sel).forEach((el) => (el[ev] = () => { fn(el); draw(); }));
    on('[data-tile]', 'onclick', (el) => {
      const k = el.dataset.tile;
      if (k === 'default') { w.useDefault = true; return; }
      w.useDefault = false;
      if (k === 'custom') toCustom(); else w.spec = { preset: k, start: w.spec.start || 'R', first: w.spec.first || 'b' };
    });
    on('[data-first]', 'onclick', (el) => { w.spec.first = el.dataset.first; });
    on('[data-start]', 'onclick', (el) => { w.spec.start = el.dataset.start; });
    const B = () => w.spec.blocks;
    on('.obq', 'onchange', (el) => { B()[el.dataset.i].q = Number(el.value); });
    on('.obs', 'onchange', (el) => { B()[el.dataset.i].side = el.value; });
    on('.obd', 'onchange', (el) => { B()[el.dataset.i].dir = el.value; });
    on('.obf', 'onchange', (el) => { B()[el.dataset.i].flip = el.checked; });
    on('[data-mv]', 'onclick', (el) => { const i = Number(el.dataset.mv), j = i + Number(el.dataset.d); [B()[i], B()[j]] = [B()[j], B()[i]]; });
    on('[data-rm]', 'onclick', (el) => { B().splice(Number(el.dataset.rm), 1); });
    on('#obadd', 'onclick', () => { const l = B()[B().length - 1]; B().push({ q: l ? l.q : 1, side: l ? (l.side === 'b' ? 'l' : 'b') : 'b', dir: l ? (l.dir === 'in' ? 'out' : 'in') : 'in', flip: false }); });
    on('input[name=obasic]', 'onchange', (el) => { w.basic = el.value === 'custom' ? { preset: 'custom', blocks: [[1, 'in'], [2, 'out'], [3, 'in'], [4, 'out']].map(([q, dir]) => ({ q, dir })) } : null; });
    const BB = () => w.basic.blocks;
    on('.bbq', 'onchange', (el) => { BB()[el.dataset.i].q = Number(el.value); });
    on('.bbd', 'onchange', (el) => { BB()[el.dataset.i].dir = el.value; });
    on('[data-bmv]', 'onclick', (el) => { const i = Number(el.dataset.bmv), j = i + Number(el.dataset.d); [BB()[i], BB()[j]] = [BB()[j], BB()[i]]; });
    on('[data-brm]', 'onclick', (el) => { BB().splice(Number(el.dataset.brm), 1); });
    on('#bbadd', 'onclick', () => { BB().push({ q: 1, dir: 'in' }); });
  };
  draw();
  $('#osave').onclick = async () => {
    const custom = w.spec.preset === 'custom' && !(person && w.useDefault);
    if (custom) { const pr = orderProblems(orderBlocks(w.spec)); if (pr.miss.length || pr.dup.length) { $('.owarn').scrollIntoView({ block: 'center' }); return; } }
    if (w.basic && [1, 2, 3, 4].some((q) => w.basic.blocks.filter((b) => b.q === q).length !== 1)) return;
    if (person) {
      const name = $('#oname').value.trim();
      if (!name) { $('#oname').focus(); return; }
      if ((settings.examiners || []).some((e) => e.id !== person.id && e.name === name)) { await notify(`「${name}」はもう登録されています。`); return orderDialog(id); }
      const rec = { id: person.id, name, order: w.useDefault ? null : w.spec, basicOrder: w.basic };
      settings.examiners = [...(settings.examiners || []).filter((e) => e.id !== person.id), rec];
    } else {
      settings.orderSpec = w.spec; settings.basicOrder = w.basic;
      if (['z', 'loop'].includes(w.spec.preset) && w.spec.start !== 'L') settings.order = w.spec.preset; // 読み上げテストなどの古い設定も合わせる
    }
    await saveSettings();
    closeDialog();
    showSettings();
  };
}
// 測る道すじの図（4段：上の頬側・上の口蓋側・下の舌側・下の頬側。左が患者さんの右）。続いている区間は1本の矢印にまとめ、数字は測る順
function routeSVG(blocks, merge = true) { // merge=false（自分で作る）は区間ごとに描き、番号を下の一覧と合わせる
  const Y = { ub: 14, ul: 34, ll: 58, lb: 78 };
  const segs = [];
  for (const b of blocks) {
    const up = b.q <= 2, both = b.side.length === 2;
    const firstSide = both ? b.side[0] : b.side;
    const row = (sd) => (up ? (sd === 'b' ? 'ub' : 'ul') : (sd === 'b' ? 'lb' : 'll'));
    const key = both ? `z${up}${b.side}` : row(b.side);
    const right = (b.q === 1 || b.q === 4) === (b.dir === 'in'); // 画面で右へ進む
    const [lo, hi] = b.q === 1 || b.q === 4 ? [10, 78] : [82, 150];
    const x0 = right ? lo : hi, x1 = right ? hi : lo;
    const last = segs[segs.length - 1];
    if (merge && last && last.key === key && last.right === right && Math.abs(last.x1 - x0) <= 6) { last.x1 = x1; continue; } // 正中をまたいで続く
    segs.push({ key, right, x0, x1, both, rowA: row(firstSide), rowB: both ? row(b.side[1]) : null });
  }
  const paths = segs.map((g, i) => {
    const d = g.right ? 1 : -1, sx = g.x0 + d * 9;
    let path;
    if (!g.both) path = `M${sx} ${Y[g.rowA]}H${g.x1 - (merge ? 0 : d * 3)}`;
    else { // 1歯ずつ：2つの段を行き来する
      const pts = []; let x = sx, k = 0;
      while ((g.x1 - x) * d > 0) { pts.push(`${x.toFixed(1)} ${Y[k % 2 ? g.rowB : g.rowA]}`); x += d * 7; k++; }
      path = `M${pts.join(' L')}`;
    }
    const ny = Y[g.rowA];
    return `<path d="${path}"/><g class="rn"><circle cx="${g.x0}" cy="${ny}" r="7"/><text x="${g.x0}" y="${ny + 3.5}">${i + 1}</text></g>`;
  }).join('');
  return `<svg class="route" viewBox="0 0 160 92" aria-hidden="true"><g class="rrow">${[6, 26, 50, 70].map((y) => `<rect x="4" y="${y}" width="152" height="16" rx="3"/>`).join('')}</g>
    <line x1="80" y1="2" x2="80" y2="90" class="rmid"/>
    <defs><marker id="rarr" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 8 4 0 8z" class="rhead"/></marker></defs>
    <g class="rpath" marker-end="url(#rarr)">${paths.replace(/<g class="rn">[\s\S]*?<\/g>/g, '')}</g>${(paths.match(/<g class="rn">[\s\S]*?<\/g>/g) || []).join('')}
    ${blocks.length ? '' : '<text x="80" y="54" class="rpen">✏️</text>'}</svg>`;
}
function orderPreviewHTML(blocks) {
  const first = seqFromBlocks(blocks).slice(0, 9).map((x) => `${toothName(x.t)}${sideName(x.t, x.k[0])[0]}${POS[x.k[1]][0]}`);
  return `<p class="ofirst">最初の9か所：${first.join(' → ')} …</p>`;
}

/* ================= 設定・バックアップ ================= */
// 開いた画面を覚えておき、「戻る」でそこへ帰る（入力画面なら音声を止めて保存してから）
let settingsFrom = null;
async function openSettingsFrom() {
  if (view.name === 'settings') return;
  if (view.name === 'editor') { voiceStop(true); await flushSave(); }
  settingsFrom = ['editor', 'patient', 'paper', 'paperdraft'].includes(view.name) ? { ...view } : null;
  showSettings();
}
const SETTINGS_BACK = { editor: '入力画面', patient: '患者画面', paper: '取り込み一覧', paperdraft: '取り込み' };
function leaveSettings() {
  const f = settingsFrom;
  settingsFrom = null;
  if (!f) return showList();
  if (f.name === 'editor') return openEditor(f.examId);
  if (f.name === 'patient') return showPatient(f.pid, f.showDeleted);
  if (f.name === 'paper') return showPaperList();
  if (f.name === 'paperdraft') return showPaperDraft(f.id);
  showList();
}
// 5 自分の読み替え（2026-12-13）：聞き取りの記録の × と「正しくは」から、2回以上出た聞き違いを候補にし、本人が登録する。辞書は端末ごとに1つ（settings.myFix）
let myFixTrial = null; // 候補を試すあいだだけ、辞書の代わりに使う
const myFixList = () => myFixTrial || settings.myFix || [];
const MYFIX_MIN = 2;
const myFixReCache = new Map();
const myFixRe = (from) => { // 文字の間に空白が入っていても合うように
  if (!myFixReCache.has(from)) myFixReCache.set(from, new RegExp([...from].map((c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*'), 'g'));
  return myFixReCache.get(from);
};
const vlogToks = (raw, mode) => JSON.stringify(tokenizeSpeech(mode === '出血' ? bopBack(raw) : raw).map((t) => { const { label, ...x } = t; return x; }));
// 「正しくは」はかなで書かれることが多い（「きんしん」「みぎうえ6」）ので、言葉にそろえてから比べる
const KANA_TERM = [['こうがいそく', '口蓋側'], ['きょうそく', '頬側'], ['ぜっそく', '舌側'], ['きんしん', '近心'], ['えんしん', '遠心'], ['ちゅうおう', '中央'],
  ['みぎうえ', '右上'], ['ひだりうえ', '左上'], ['みぎした', '右下'], ['ひだりした', '左下'], ['うしろ', '遠心'], ['まんなか', '中央'], ['ばん', '番'], ['はいのう', '排膿'], ['ぷらす', 'プラス'], ['まいなす', 'マイナス'],
  ['いち', '1'], ['なな', '7'], ['はち', '8'], ['さん', '3'], ['よん', '4'], ['ろく', '6'], ['ご', '5'], ['に', '2']];
function correctToTerms(t) {
  let s = String(t || '').normalize('NFKC');
  for (const [k, v] of KANA_TERM) s = s.split(k).join(v);
  return s;
}
// 聞き取った言葉と正しくはを比べ、違う所を1つだけ取り出す（前後の同じ部分を外す）。短すぎるときは前後1文字ずつ広げる
function fixDiff(heard, right) {
  const a = stripChatter(String(heard || '').normalize('NFKC')).replace(/[\s、。,.・]/g, ''), b = correctToTerms(right).replace(/[\s、。,.・]/g, '');
  if (!a || !b || a === b) return null;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  let j = 0;
  while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  let from = a.slice(i, a.length - j), to = b.slice(i, b.length - j);
  if (!from || !to) return null; // 抜けた言葉・余計な言葉は、読み替えでは直せない
  if (/^[\d\s]+$/.test(from) && /^[\d\s]+$/.test(to)) return null; // 数字の聞き違い（8→3）は読み替えにしない（深さの値を変えてしまう）
  if (from.length < 2) { const pre = i > 0 ? a[i - 1] : '', post = j > 0 ? a[a.length - j] : ''; from = pre + from + post; to = pre + to + post; }
  if (from.length < 2 || from.length > 8 || to.length > 8 || /^\d+$/.test(from) || /[ぁ-ゖ]{3,}/.test(to)) return null; // to にかなが続く＝メモ書き（「…なのに7近心に入ってた」） // 1文字・長すぎる・数字だけは、ほかの言葉を壊しやすい
  return { from, to };
}
// 候補：× で正しくはのある行から。今の読み替えで直っている・登録済み・外した ものは出さない
function myFixCandidates(log = voice.log) {
  const by = new Map(), mine = myFixList(), no = settings.myFixNo || [];
  for (const l of log) {
    if (l.ok !== false || !l.correct) continue;
    if (vlogToks(l.raw, l.mode) === vlogToks(correctToTerms(l.correct), l.mode)) continue;
    const d = fixDiff(l.raw, l.correct);
    if (!d || mine.some((f) => f.from === d.from) || no.includes(d.from)) continue;
    const key = `${d.from}→${d.to}`, c = by.get(key) || { ...d, n: 0, dates: [] };
    c.n++;
    const day = String(l.time || '').replace(/\s.*$/, '');
    if (!c.dates.includes(day)) c.dates.push(day);
    by.set(key, c);
  }
  const list = [...by.values()].filter((c) => c.n >= MYFIX_MIN);
  for (const a of myFixAutoPairs(log)) { // 入らなかった直後の言い直しから（1回でも候補。2026-12-20）
    if (mine.some((f) => f.from === a.from) || no.includes(a.from)) continue;
    const same = list.find((c) => c.from === a.from && c.to === a.to);
    if (same) { same.auto = a.n; same.exams = a.exams; } else list.push({ ...a, auto: a.n });
  }
  return list.sort((a, b) => b.n - a.n).map((c) => ({ ...c, ...myFixCheck(c, log) }));
}
// 入らなかった言葉（または声かけとして無視された短い言葉）のすぐあと（10秒以内・同じ検査）に、言い直して入ったら、その組を読み替えの候補にする（2026-12-20）
// 例：「吉田りえ足」（無視）→「左上」（左上を選んだ）＝「吉田りえ足」→「左上」。決めるのは本人（検査のあとにまとめて聞く）
const MYFIX_PAIR_MS = 10000;
const vlogTime = (t) => { const m = String(t || '').match(/^(\d+)\/(\d+)\/(\d+)\s+(\d+):(\d+):(\d+)/); return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime() : NaN; };
function myFixAutoPairs(log = voice.log) {
  const by = new Map();
  const failed = (l) => WARN_RE.test(l.result || '') || /声かけ・会話として無視/.test(l.result || '');
  for (let i = 0; i + 1 < log.length; i++) {
    const good = log[i], bad = log[i + 1]; // 記録は新しい順
    if (!good.raw || !bad.raw || good.exam !== bad.exam || good.mode !== bad.mode) continue;
    if (failed(good) || good.ok === false || good.fixed || !failed(bad)) continue;
    const dt = vlogTime(good.time) - vlogTime(bad.time);
    if (!(dt >= 0 && dt <= MYFIX_PAIR_MS)) continue;
    const from = stripChatter(bad.raw.normalize('NFKC')).replace(/[\s、。,.・]/g, ''), to = stripChatter(good.raw.normalize('NFKC')).replace(/[\s、。,.・]/g, '');
    if (!from || !to || from === to || from.length > 8 || to.length > 8 || to.includes(from) || from.includes(to)) continue;
    if (/です|ます|ください|ね$|よ$/.test(from)) continue; // 患者さんへの声かけ・会話
    if (![...from].some((ch) => to.includes(ch))) continue; // 言い直しなら、どこか同じ字がある（「喘息」→「絶息」、「吉左右強速」→「左上」）。ない組は会話のあとの指示
    if (/\d/.test(from) || /\d/.test(to)) continue; // 数字の入った言い直しは、深さの値を変えてしまうので候補にしない（ブロック名・部位の言葉だけ）
    if (!tokenizeSpeech(to).length) continue;
    const key = `${from}→${to}`, c = by.get(key) || { from, to, n: 0, dates: [], exams: [] };
    c.n++;
    const day = String(good.time || '').replace(/\s.*$/, '');
    if (!c.dates.includes(day)) c.dates.push(day);
    if (!c.exams.includes(good.exam)) c.exams.push(good.exam);
    by.set(key, c);
  }
  return [...by.values()];
}
// 「完了」を押したとき：この検査で見つかった候補を並べて「覚える／いいえ」（2026-12-20）
function offerMyFix(ex) {
  const key = String(ex.id || '').replace(/-/g, '').slice(0, 6);
  const list = myFixCandidates().filter((c) => c.auto && (c.exams || []).includes(key));
  if (!list.length) return Promise.resolve();
  return new Promise((resolve) => {
    const draw = () => {
      openDialog(`<div class="dlg-body"><h2>聞き違いを覚えますか？</h2>
        <p class="sub">入らなかった言葉のすぐあとに、言い直して入った組です。「覚える」と、次からこの端末では最初の言葉を右の言葉として聞きます（あとで「聞き取りの記録」から やめられます）。</p>
        ${list.map((c, i) => `<div class="mfx"><span class="mfrom">${esc(c.from)}</span>→<span class="mto">${esc(c.to)}</span>${c.done ? `<small>${c.done}</small>`
          : `<button class="btn primary sm" data-mfo="${i}">覚える</button><button class="btn sm" data-mfn="${i}">いいえ</button>`}${c.broke && !c.done ? `<small class="ng">今まで入っていた${c.broke}件の読み取りが変わります</small>` : ''}</div>`).join('')}
        <div class="dlg-actions"><div class="grow"></div><button class="btn primary" data-close>閉じる</button></div></div>`);
      const d = $('#dlg');
      d.onclose = () => resolve();
      d.querySelectorAll('[data-mfo]').forEach((b) => (b.onclick = async () => {
        const c = list[+b.dataset.mfo];
        settings.myFix = [...(settings.myFix || []), { from: c.from, to: c.to, at: Date.now() }];
        await saveSettings(); c.done = '覚えました'; d.onclose = null; draw();
      }));
      d.querySelectorAll('[data-mfn]').forEach((b) => (b.onclick = async () => {
        const c = list[+b.dataset.mfn];
        settings.myFixNo = [...(settings.myFixNo || []), c.from];
        await saveSettings(); c.done = '候補から外しました'; d.onclose = null; draw();
      }));
    };
    draw();
  });
}
// 登録したらどうなるかを、端末の中の記録全部で試す：× の行が正しくはどおりになる数・○（そのまま入った）の行で読み取りが変わってしまう数
function myFixCheck(c, log = voice.log) {
  const base = settings.myFix || [];
  let fixed = 0, broke = 0;
  for (const l of log) {
    if (!l.raw || !myFixRe(c.from).test(l.raw.normalize('NFKC'))) continue;
    myFixRe(c.from).lastIndex = 0;
    const before = vlogToks(l.raw, l.mode);
    myFixTrial = [...base, { from: c.from, to: c.to }];
    let after;
    try { after = vlogToks(l.raw, l.mode); } finally { myFixTrial = null; }
    if (before === after) continue;
    if (l.ok === false && l.correct) { if (after === vlogToks(correctToTerms(l.correct), l.mode)) fixed++; }
    else if (l.ok === true || (!WARN_RE.test(l.result || '') && !l.fixed)) broke++;
  }
  return { fixed, broke };
}
const ds0 = (data) => data.settings || {};
function myFixHTML() {
  const mine = settings.myFix || [], cands = myFixCandidates();
  const item = (f, btns, note) => `<div class="mfx"><span class="mfrom">${esc(f.from)}</span>→<span class="mto">${esc(f.to)}</span>${btns}${note ? `<small>${note}</small>` : ''}</div>`;
  return `<h3 class="costh">自分の読み替え</h3><p class="sub">× を付けて「正しくは」を書いた行から${MYFIX_MIN}回以上出た聞き違いと、入らなかった直後に言い直して入った組を候補にします。登録すると、この端末の音声入力だけに効きます（いつでもやめられます）。</p>
    ${cands.length ? cands.map((c, i) => item(c, `<button class="btn primary sm" data-mfadd="${i}">登録する</button><button class="btn sm" data-mfno="${i}">候補から外す</button>`,
      c.auto && c.auto === c.n ? `入らなかった直後に言い直した組（${c.n}回・${c.dates.map((d) => d.replace(/^\d+\//, '')).join('・')}）。登録すると${c.broke ? `<b class="ng">今まで入っていた${c.broke}件の読み取りが変わります（よく確かめて）</b>` : '今まで入っていた行は変わりません'}`
      : `×が${c.n}回（${c.dates.map((d) => d.replace(/^\d+\//, '')).join('・')}）。登録すると記録の${c.fixed}件が正しくなり${c.broke ? `、<b class="ng">今まで入っていた${c.broke}件の読み取りが変わります（よく確かめて）</b>` : '、今まで入っていた行は変わりません'}`)).join('')
      : '<p class="sub">今は候補がありません。</p>'}
    ${mine.length ? `<p class="mfh">登録した読み替え（${mine.length}）</p>${mine.map((f, i) => item(f, `<button class="btn sm" data-mfdel="${i}">やめる</button>`, '')).join('')}` : ''}`;
}
function bindMyFix(redo) {
  const cands = myFixCandidates();
  document.querySelectorAll('[data-mfadd]').forEach((b) => (b.onclick = async () => {
    const c = cands[+b.dataset.mfadd];
    if (c.broke && !(await askConfirm(`「${c.from}」→「${c.to}」を登録すると、今まで正しく入っていた${c.broke}件の読み取りが変わります。登録しますか？`))) return;
    settings.myFix = [...(settings.myFix || []), { from: c.from, to: c.to, at: Date.now() }];
    await saveSettings(); redo();
  }));
  document.querySelectorAll('[data-mfno]').forEach((b) => (b.onclick = async () => {
    settings.myFixNo = [...(settings.myFixNo || []), cands[+b.dataset.mfno].from];
    await saveSettings(); redo();
  }));
  document.querySelectorAll('[data-mfdel]').forEach((b) => (b.onclick = async () => {
    const f = settings.myFix[+b.dataset.mfdel];
    if (!(await askConfirm(`読み替え「${f.from}」→「${f.to}」をやめますか？`))) return;
    settings.myFix = settings.myFix.filter((_, i) => i !== +b.dataset.mfdel);
    await saveSettings(); redo();
  }));
}
// 6 聞き取りの成績：週（月曜から）ごとに、話した回数（声かけ・会話は除く）・そのまま入った・入らなかった・あとで直した・×（2026-12-13）
function vlogWeekly(log = voice.log, weeks = 6) {
  const by = new Map();
  for (const l of log) {
    const m = String(l.time || '').match(/^(\d+)\/(\d+)\/(\d+)/);
    if (!m || /声かけ・会話として無視/.test(l.result || '')) continue;
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    const key = `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    const w = by.get(key) || { key, at: d.getTime(), n: 0, miss: 0, fixed: 0, ng: 0, ok: 0 };
    w.n++;
    const miss = WARN_RE.test(l.result || '');
    if (miss) w.miss++;
    if (l.fixed) w.fixed++;
    if (l.ok === false) w.ng++;
    if (!miss && !l.fixed && l.ok !== false) w.ok++;
    by.set(key, w);
  }
  return [...by.values()].sort((a, b) => b.at - a.at).slice(0, weeks);
}
function vlogWeeklyHTML() {
  const ws = vlogWeekly();
  if (!ws.length) return '';
  const pct = (a, n) => (n ? `${Math.round((a / n) * 100)}%` : '—');
  return `<h3 class="costh">週ごとの成績</h3><p class="sub">声かけ・会話は数えません。「そのまま入った」＝入らなかった・あとで直した・× のどれでもない回。</p>
    <div class="vweek"><table><thead><tr><th>週（月曜から）</th><th>回数</th><th>そのまま入った</th><th>入らなかった</th><th>あとで直した</th><th>×</th></tr></thead><tbody>
    ${ws.map((w) => `<tr><td>${esc(w.key)}〜</td><td>${w.n}</td><td><b>${pct(w.ok, w.n)}</b> <small>${w.ok}</small></td><td>${w.miss}</td><td>${w.fixed}</td><td>${w.ng}</td></tr>`).join('')}
    </tbody></table></div>`;
}
function vlogSettingsInner() {
  const n = voice.log.length, ng = voice.log.filter((l) => l.ok === false).length, fx = voice.log.filter((l) => l.fixed).length;
  const first = n ? voice.log[n - 1].time : '';
  return `<p>音声入力で話した内容を、患者さんをまたいで1回ずつ記録しています（新しい${VOICE_LOG_MAX}件まで）。聞き取った言葉・入った内容・あとで直した所・アプリの返事・検査の種類・入れ方・端末などが入ります。患者さんの名前は入りません。「書き出す」で表（CSV）にして送ると、聞き間違いの原因と直し方を分析できます。</p>
    <p class="vlogsum">${n ? `${n}件（${esc(first)} から）　<b class="ng">× ${ng}</b>　あとで直した ${fx}` : 'まだ記録がありません'}</p>
    <div class="row-tools"><button class="btn primary" id="vsExport" ${n ? '' : 'disabled'}>記録を書き出す</button><button class="btn" id="vsShow">記録を見る</button><button class="btn" id="vsClear" ${n ? '' : 'disabled'}>記録を消す</button></div>
    ${vlogWeeklyHTML()}
    ${myFixHTML()}
    <h3 class="costh">読み上げテスト</h3><p class="sub">お題を読み上げて、正しく聞き取れるかを確かめます。結果は別に記録され、テストの画面から書き出せます。</p><button class="btn" id="vtOpen">読み上げテストを開く</button>`;
}
function bindVlogSettings() {
  const box = $('#vlogset');
  if (!box) return;
  const redo = () => { box.innerHTML = `<h2>音声入力の記録（分析用）</h2>${vlogSettingsInner()}`; bindVlogSettings(); };
  $('#vsExport').onclick = exportVoiceLog;
  bindMyFix(redo);
  $('#vsShow').onclick = () => { showVoiceLog(); const d = $('#dlg'); if (d) d.addEventListener('close', redo, { once: true }); };
  $('#vsClear').onclick = async () => { if (await clearVoiceLog()) redo(); };
  $('#vtOpen').onclick = showVoiceTest;
}
async function showSettings() {
  view = { name: 'settings' };
  const persisted = navigator.storage && navigator.storage.persisted ? await navigator.storage.persisted() : null;
  app().innerHTML = `
    <header class="bar"><button class="btn ghost" id="setback">‹ ${settingsFrom ? SETTINGS_BACK[settingsFrom.name] : '患者一覧'}</button><h1>設定・バックアップ</h1><div class="grow"></div></header>
    <main class="wrap stack">
      <section class="card"><h2>医院名（印刷に表示されます）</h2><input id="clinic" class="text" value="${esc(settings.clinicName)}" placeholder="例：〇〇歯科医院" autocomplete="off"></section>
      ${sheetSettingsHTML()}
      ${stripSettingsHTML()}
      <section class="card"><h2>ポケットを測る順番</h2>
        <p class="sub">新しい検査で検査者を選ぶと、その人の順番で入力できます（音声入力も同じ順番）。登録していない人は「いつもの順番」です。</p>
        <div class="exrow"><div class="exname">いつもの順番</div><div class="exord"><span>精密：${esc(orderSummary(defaultSpec()))}</span><span>基本：${esc(basicSummary(settings.basicOrder))}</span></div>
          <button class="btn" data-ord="default">変える</button></div>
        <h3 class="exh">検査する人（ドクター・衛生士）</h3>
        ${(settings.examiners || []).map((x) => `<div class="exrow"><div class="exname">${esc(x.name)}</div>
          <div class="exord"><span>精密：${x.order ? esc(orderSummary(x.order)) : 'いつもの順番'}</span><span>基本：${x.order || x.basicOrder ? esc(basicSummary(x.basicOrder)) : 'いつもの順番'}</span></div>
          <button class="btn" data-ord="${esc(x.id)}">変える</button><button class="btn danger" data-exdel="${esc(x.id)}">削除</button></div>`).join('') || '<p class="sub">まだ登録していません。</p>'}
        <button class="btn" data-ord="new">＋ 人を追加</button>
        <p class="hint">名前と順番は、この端末の中にだけ保存します（バックアップには入ります）。</p></section>
      <section class="card"><h2>バックアップ</h2>
        <p>データはこの端末（iPhone・iPad）の中だけに保存されています。故障・紛失に備えて、定期的に書き出してパソコンや iCloud Drive などに保存してください。</p>
        <p class="sub">最終バックアップ：${settings.lastBackupAt ? new Date(settings.lastBackupAt).toLocaleString('ja-JP') : 'まだありません'}</p>
        <div class="row-tools"><button class="btn primary" data-act="backup">バックアップを書き出す</button>
          <label class="btn">バックアップから読み込む<input type="file" id="imp" class="vh" accept="application/json,.json"></label></div>
        <p class="sub">保存領域の保護：${persisted === null ? '不明' : persisted ? '有効（ブラウザが自動で消さない設定）' : '未設定（ホーム画面に追加して使うと安定します）'}</p></section>
      <section class="card"><h2>紙の取り込み：AIで読み取る</h2>
        <p>紙のチャートの写真を中継サーバー経由で AI（Claude）に送り、数字を読み取ります。1枚 約10〜30円（推定）。写真に写った内容（カルテ番号・ポケットの値・日付など）が外部のAIに送られます。写真も結果もサーバーには残りません。</p>
        <label class="hfield">合言葉 <input id="aipass" type="password" class="text" style="width:240px;font-weight:400" autocomplete="off" placeholder="音声カルテと同じ合言葉"></label>
        <p class="sub" id="aipassst"></p>
        <h3 class="costh">💰 かかった金額</h3>
        <div id="aicost" class="aicost"><p class="sub">合言葉を入れると表示されます</p></div></section>
      ${micSettingsHTML()}
      ${guideSettingsHTML()}
      <section class="card" id="vlogset"><h2>音声入力の記録（分析用）</h2>${vlogSettingsInner()}</section>
      <section class="card"><h2>見本データ</h2><p>動作確認用に、架空の患者「見本 太郎」と3回分の検査を追加します。</p><button class="btn" id="demo">見本データを追加</button></section>
    </main>`;
  $('#setback').onclick = leaveSettings;
  $('#clinic').onchange = (e) => { settings.clinicName = e.target.value.trim(); saveSettings(); };
  bindSheetSettings();
  bindStripSettings();
  document.querySelectorAll('[data-ord]').forEach((b) => (b.onclick = () => orderDialog(b.dataset.ord)));
  document.querySelectorAll('[data-exdel]').forEach((b) => (b.onclick = async () => {
    const x = settings.examiners.find((e) => e.id === b.dataset.exdel);
    if (!(await askConfirm(`「${x.name}」を検査者の一覧から消しますか？\n（これまでの検査の記録はそのまま残ります）`, '消す', true))) return showSettings();
    settings.examiners = settings.examiners.filter((e) => e !== x);
    await saveSettings();
    showSettings();
  }));
  $('#imp').onchange = (e) => { const f = e.target.files[0]; if (f) importBackup(f); e.target.value = ''; };
  bindVlogSettings();
  const passSt = (p) => ($('#aipassst').textContent = p ? '合言葉は入力済みです（この端末の中だけに保存。バックアップには入りません）' : 'まだ入力されていません');
  passSt(await aiPass());
  $('#aipass').onchange = async (e) => { const pass = e.target.value.trim(); await DB.put('settings', { key: 'aiRead', pass }); e.target.value = ''; passSt(pass); loadAiCost(); };
  loadAiCost();
  bindGuideSettings();
  bindMicSettings();
  $('#demo').onclick = async () => {
    const { patient, exams } = makeDemo();
    await DB.put('patients', patient);
    for (const ex of exams) await DB.put('exams', ex);
    showPatient(patient.id);
  };
}

// iPadは共有シート（AirDropなど）、Macはダウンロードフォルダへ
async function saveFile(file, title) {
  if (navigator.maxTouchPoints > 0 && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title });
  } else {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(file);
    a.download = file.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
}
const stamp = () => { const d = new Date(); return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`; };
const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
async function exportCSV(name, title, header, rows) {
  const text = '\ufeff' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
  try { await saveFile(new File([text], name, { type: 'text/csv' }), title); } catch (err) {
    if (err && err.name === 'AbortError') return;
    await notify('書き出せませんでした：' + err);
  }
}

async function exportBackup() {
  const data = { app: 'perio-chart', version: 1, exportedAt: new Date().toISOString(), patients: await DB.all('patients'), exams: await DB.all('exams'), settings };
  const d = new Date();
  const name = `perio-backup-${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}.json`;
  const file = new File([JSON.stringify(data)], name, { type: 'application/json' });
  try {
    await saveFile(file, 'ペリオチャートのバックアップ');
  } catch (err) {
    if (err && err.name === 'AbortError') return; // 共有シートを閉じた
    await notify('バックアップを書き出せませんでした：' + err);
    return;
  }
  settings.lastBackupAt = Date.now();
  await saveSettings();
  if ($('#imp')) showSettings();
  else if ($('.banner')) $('.banner').remove();
}

async function importBackup(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { await notify('ファイルを読み込めませんでした。'); return; }
  if (!data || data.app !== 'perio-chart') { await notify('このアプリのバックアップファイルではありません。'); return; }
  data.patients = Array.isArray(data.patients) ? data.patients : [];
  data.exams = Array.isArray(data.exams) ? data.exams : [];
  if (!(await askConfirm(`患者 ${data.patients.length}名・検査 ${data.exams.length}件 を読み込みます。\n今あるデータは消えず、同じ記録は新しいほうが残ります。`, '読み込む'))) return;
  let np = 0, ne = 0;
  for (const [store, rows] of [['patients', data.patients], ['exams', data.exams]]) {
    for (const r of rows) {
      const cur = await DB.get(store, r.id);
      if (!cur || (r.updatedAt || 0) > (cur.updatedAt || 0)) {
        await DB.put(store, r);
        if (store === 'patients') np++; else ne++;
      }
    }
  }
  if (!settings.clinicName && data.settings && data.settings.clinicName) { settings.clinicName = data.settings.clinicName; await saveSettings(); }
  if (Array.isArray(ds0(data).myFix) && ds0(data).myFix.length) {
    const list = [...(settings.myFix || [])];
    for (const f of ds0(data).myFix) { const i = list.findIndex((x) => x.from === f.from); if (i >= 0) list[i] = f; else list.push(f); }
    settings.myFix = list; await saveSettings();
  }
  // 検査者と測る順番。この端末にまだ何もなければそのまま、あれば聞いてから（同じ人は置き換え、この端末にだけいる人は残す）
  const ds = data.settings || {}, dsEx = Array.isArray(ds.examiners) ? ds.examiners : [];
  let exNote = '';
  if (dsEx.length || 'orderSpec' in ds || 'basicOrder' in ds) {
    const empty = !(settings.examiners || []).length && !settings.orderSpec && !settings.basicOrder;
    if (empty || await askConfirm(`バックアップの検査者（${dsEx.length}人）と測る順番も読み込みますか？\n同じ人は置き換え、この端末にだけいる人は残します。いつもの順番はバックアップのものになります。`, '読み込む')) {
      // 同じ id か同じ名前の人は、バックアップのほうで置き換える（端末ごとに同じ名前で登録していても2人にならない）
      const list = [...(settings.examiners || [])];
      for (const x of dsEx) {
        const i = list.findIndex((y) => y.id === x.id || (y.name || '').trim() === (x.name || '').trim());
        if (i >= 0) list[i] = x; else list.push(x);
      }
      settings.examiners = list;
      if ('orderSpec' in ds) settings.orderSpec = ds.orderSpec ?? null;
      if ('basicOrder' in ds) settings.basicOrder = ds.basicOrder ?? null;
      if (ds.order) settings.order = ds.order;
      await saveSettings();
      exNote = `・検査者${dsEx.length}人と測る順番`;
    }
  }
  await notify(`読み込みました（患者 ${np}件・検査 ${ne}件を追加・更新${exNote}）`);
  showSettings();
}

/* ================= 見本データ ================= */
function makeDemo() {
  let seed = 7;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  const patient = { id: uid(), chartNo: '9999', name: '見本 太郎', kana: 'みほん たろう', birth: '1968-04-12', note: '動作確認用の架空の患者', createdAt: Date.now(), updatedAt: Date.now() };
  const missing = [18, 28, 38, 48, 36];
  const base = {};
  for (const t of ALL) {
    base[t] = {};
    for (const k of SITES) {
      let v = 2 + Math.floor(rnd() * 2);
      if (isMolar(t) && rnd() < 0.5) v += 2 + Math.floor(rnd() * 3);
      if (t % 10 <= 3 && rnd() < 0.15) v += 2;
      base[t][k] = v;
    }
  }
  const furBase = { 16: { b: 2, dp: 1 }, 17: { mp: 1 }, 26: { b: 1 }, 46: { b: 2, l: 1 }, 37: { b: 1 } };
  const dates = ['2026-03-02', '2026-06-15', '2026-09-28'];
  const exams = dates.map((date, i) => {
    const ex = newExam(patient.id, date, '歯科衛生士A', null);
    ex.createdAt = Date.now() + i;
    for (const t of ALL) {
      const th = ex.teeth[t];
      if (missing.includes(t)) { th.missing = true; continue; }
      for (const k of SITES) {
        const b = base[t][k];
        const v = Math.max(1, b - (b >= 4 ? i : 0) - (rnd() < 0.2 ? 1 : 0));
        th.ppd[k] = v;
        if (rnd() < (v >= 4 ? 0.6 : 0.12) * (1 - i * 0.25)) th.bop[k] = true;
        if (v >= 6 && i === 0 && rnd() < 0.3) th.pus[k] = true;
      }
      th.mob = isMolar(t) && base[t].bc >= 5 && i < 2 ? 1 : 0;
      for (const s of PL) if (rnd() < 0.55 - i * 0.15) th.pl[s] = true;
      if (isMolar(t)) for (const f of furcKeys(t)) th.fur[f] = (furBase[t] && furBase[t][f]) || 0;
    }
    ex.updatedAt = Date.now();
    return ex;
  });
  return { patient, exams };
}

/* ================= 紙のチャートから取り込み ================= */
// 当院の紙（精密・再評価検査）：1枚に検査が最大5回分。1歯につき頬側2点・口蓋（舌）側2点のポケットと、動揺度1つ。
// 斜線＝欠損、「C4」＝残根（欠損として取り込む）、［ ］＝ブリッジ（ポンティックは欠損、上の数字は支台歯の動揺度）。赤丸（BOP）は取り込まない。
// 下書きは settings ストアに 'paper:ID' で保存する：
//   { key, id, createdAt, updatedAt, chartNo, photo(Blob), source('ai'|'file'|'manual'), doneAt, patientId,
//     exams: [{ dateText, date, teeth: { [歯]: { st:'ok'|'miss'|'c4', mob, b:[左,中,右], l:[左,中,右] } }, unsure: { '17:b0': true } }] }
// b＝頬側の段、l＝上顎は口蓋の段・下顎は舌側の段。紙の1歯は点線で3マス。ふだんは両端（遠心・近心）に書き、深いときは真ん中（中央）にも書く。
// [左,中,右] は紙の左→右の順（アプリの表示と同じ向き）
const PAPER_ROWS_UP = [['mob', '動揺度'], ['b', '頬側'], ['l', '口蓋']];
const PAPER_ROWS_LO = [['l', '舌側'], ['b', '頬側'], ['mob', '動揺度']];
// 入力の順番（紙を上から読む順）：上顎 動揺度→頬側→口蓋、下顎 舌側→頬側→動揺度
const PAPER_ORDER = [['U', 'mob'], ['U', 'b'], ['U', 'l'], ['L', 'l'], ['L', 'b'], ['L', 'mob']];
const paperBlankTooth = () => ({ st: 'ok', mob: null, b: [null, null, null], l: [null, null, null] });
function paperBlankExam() {
  const teeth = {};
  for (const t of ALL) teeth[t] = paperBlankTooth();
  return { dateText: '', date: '', teeth, unsure: {} };
}
// 和暦「R7.4.9」「R.8.4.24」→ 2025-04-09（令和N年＝2018＋N年）
function reiwaToISO(text) {
  const m = String(text || '').normalize('NFKC').match(/(\d{1,2})\D+(\d{1,2})\D+(\d{1,2})/);
  if (!m) return '';
  const y = 2018 + Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return '';
  return `${y}-${pad2(mo)}-${pad2(d)}`;
}
// 読み込んだ形（AI・ファイル）を、下書きの形にそろえる
function paperNormalizeExam(x) {
  const e = paperBlankExam();
  e.dateText = String(x.dateText || x.date_text || '');
  e.date = /^\d{4}-\d{2}-\d{2}$/.test(x.date || '') ? x.date : reiwaToISO(e.dateText);
  const src = x.teeth || {};
  const list = Array.isArray(src) ? src : Object.entries(src).map(([t, v]) => ({ ...v, tooth: t }));
  const num = (v, max) => (Number.isInteger(v) && v >= 0 && v <= max ? v : null);
  for (const v of list) {
    const t = Number(v.tooth);
    if (!e.teeth[t]) continue;
    const st = v.st || ({ present: 'ok', missing: 'miss', c4: 'c4' })[v.status] || 'ok';
    // 2つ＝[左,右]、3つ＝[左,中,右]
    const trio = (a) => (!Array.isArray(a) ? [null, null, null] : a.length >= 3 ? [num(a[0], 15), num(a[1], 15), num(a[2], 15)] : [num(a[0], 15), null, num(a[1], 15)]);
    const rb = v.b || v.buccal, rl = v.l || v.lingual;
    e.teeth[t] = { st: ['ok', 'miss', 'c4'].includes(st) ? st : 'ok', mob: num(v.mob ?? v.mobility, 3), b: trio(rb), l: trio(rl) };
    e.len = e.len || {};
    e.len[t] = { b: Array.isArray(rb) ? rb.length : 2, l: Array.isArray(rl) ? rl.length : 2 };
    for (const u of v.unsure || []) e.unsure[`${t}:${{ buccal_left: 'b0', buccal_center: 'b1', buccal_right: 'b2', lingual_left: 'l0', lingual_center: 'l1', lingual_right: 'l2', mobility: 'mob', status: 'st' }[u] || u}`] = true;
  }
  // ファイルの「歯:b1」は、その歯の値が2つなら右、3つなら真ん中
  for (const u of x.unsure || []) {
    if (typeof u !== 'string') continue;
    const m = u.match(/^(\d+):([bl])([01])$/);
    if (m && m[3] === '1' && (!e.len || !e.len[m[1]] || e.len[m[1]][m[2]] < 3)) e.unsure[`${m[1]}:${m[2]}2`] = true;
    else e.unsure[u] = true;
  }
  delete e.len;
  if (Number.isInteger(x.row) && x.row >= 1 && x.row <= 5) e.row = x.row;
  return e;
}
// 紙から取り込むのは最新の1回だけ（いちばん新しい日付の回。日付がなければいちばん下の回）。
// 写真をその回へ動かすため、紙の上から何番目の枠か（row）を覚えておく
function paperLatest(exams) {
  if (!exams.length) return [paperBlankExam()];
  exams.forEach((e, i) => { e.row ??= i + 1; });
  let best = exams[exams.length - 1];
  for (const e of exams) if (e.date && (!best.date || e.date >= best.date)) best = e;
  return [best];
}
const paperDrafts = async () => (await DB.all('settings')).filter((r) => String(r.key).startsWith('paper:')).sort((a, b) => b.createdAt - a.createdAt);
const savePaper = (d) => { d.updatedAt = Date.now(); return DB.put('settings', d); };
function newPaperDraft(fields = {}) {
  const id = uid();
  return { key: `paper:${id}`, id, createdAt: Date.now(), updatedAt: Date.now(), chartNo: '', photo: null, source: 'manual', doneAt: null, patientId: null, exams: [paperBlankExam()], ...fields };
}
// 写真は長い辺 2576px までに縮めて保存する（AIで読める最大の大きさ。iPadの写真はそのままだと大きすぎる）
async function shrinkPhoto(file, max = 2576) {
  const bmp = await createImageBitmap(file);
  const r = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * r); c.height = Math.round(bmp.height * r);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.9));
}

// ---- AIで読み取る ----
// 写真を中継サーバー（Cloudflare Workers。音声カルテと共用）へ送り、Claude が読み取った形で受け取る。
// 写真も読み取った値もサーバーには残らない。合言葉は設定画面で入れ、settings ストアの 'aiRead' に置く（バックアップには入れない）
const AI_API = location.hostname === 'localhost' ? 'http://localhost:8790' : 'https://onsei-karte.kinmon-push.workers.dev';
const aiPass = async () => ((await DB.get('settings', 'aiRead')) || {}).pass || '';
async function paperReadAI(d) {
  if (!d.photo) return;
  const pass = await aiPass();
  if (!pass) { await notify('AIで読み取るには、設定画面の「紙の取り込み：AIで読み取る」で合言葉を一度入れてください。'); return; }
  const filled = d.exams.some((e) => Object.values(e.teeth).some((t) => t.st !== 'ok' || t.mob != null || [...t.b, ...t.l].some((v) => v != null)));
  // 送る前に毎回確かめる：写真が外部のAIに届くこと・費用・氏名が写っていないか（表に数字があれば置き換わることも）
  if (!(await askConfirm(`写真を外部のAI（中継サーバー経由）に送って、数字を読み取ります。1枚 約10〜30円（推定）。\n紙に患者さんの氏名が写っていないか確かめてください。${filled ? '\n今の表の数字は、読み取った数字に置き換わります。' : ''}`, '送って読み取る'))) return;
  const ctl = new AbortController();
  let stopped = false;
  const timer = setTimeout(() => ctl.abort(), 180000); // 3分で時間切れ
  openDialog(`<div class="dlg-body"><div class="spin"></div><p class="dlg-msg" style="text-align:center">AIが写真を読み取っています…<br><small class="sub">1〜2分ほどかかります。この画面のままお待ちください</small></p>
    <div class="dlg-actions"><div class="grow"></div><button class="btn" id="aiStop">中止</button><div class="grow"></div></div></div>`);
  const dlg = $('#dlg');
  dlg.oncancel = (e) => e.preventDefault(); // 読み取り中は、中止ボタン以外では閉じない
  $('#aiStop').onclick = () => { stopped = true; ctl.abort(); };
  let r, err;
  try {
    const res = await fetch(`${AI_API}/api/perio-read`, { method: 'POST', headers: { 'Content-Type': d.photo.type || 'image/jpeg', 'X-Passphrase': pass, 'X-Device': encodeURIComponent('ペリオ') }, body: d.photo, signal: ctl.signal });
    r = await res.json().catch(() => ({}));
    if (!res.ok) err = r.error || `読み取れませんでした（${res.status}）`;
  } catch (e) {
    err = stopped ? '読み取りを中止しました。'
      : e && e.name === 'AbortError' ? '3分たっても返事がないので、読み取りを止めました。少し待ってから、もう一度お試しください。'
        : 'サーバーにつながりませんでした。インターネットの接続を確かめてください。';
  }
  clearTimeout(timer);
  dlg.oncancel = null;
  closeDialog();
  if (err) { await notify(err); return; }
  const sheet = r.sheet || {};
  if (!d.chartNo && sheet.chartNo) d.chartNo = String(sheet.chartNo).trim();
  d.exams = paperLatest((sheet.exams || []).map(paperNormalizeExam));
  d.source = 'ai';
  d.aiRuns = [...(d.aiRuns || []), r.yen || 0];
  d.aiYen = (d.aiYen || 0) + (r.yen || 0);
  await savePaper(d);
  await showPaperDraft(d.id);
  const uns = d.exams.reduce((n, e) => n + Object.keys(e.unsure).length, 0);
  await notify(`最新の回（${d.exams[0].dateText || fmtDate(d.exams[0].date) || '日付なし'}）を読み取りました（${yenText(r.yen || 0)}）。\n${uns ? `黄色の${uns}か所（自信がない所）から、` : ''}写真と見比べて確かめてから登録してください。`);
}

// ---- かかった金額（秘書アプリ・音声カルテと同じ形） ----
// 1枚ごとの金額は取り込みの下書き（aiRuns・aiYen）に、月ごと・日ごとは中継サーバーの記録（全部のiPadの合計）から
const yenText = (v) => `約${v < 100 ? v.toFixed(1) : Math.round(v).toLocaleString()}円`;
const aiCostOf = (d) => (d.aiYen ? `AI ${yenText(d.aiYen)}${(d.aiRuns || []).length > 1 ? `（${d.aiRuns.length}回分）` : ''}` : '');
async function aiUsage(action) {
  const res = await fetch(`${AI_API}/api/usage`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Passphrase': await aiPass() }, body: JSON.stringify({ action }) });
  const r = await res.json().catch(() => ({}));
  if (!res.ok || r.error) throw new Error(r.error || `読み込めませんでした（${res.status}）`);
  return r;
}
const WD = '日月火水木金土';
async function loadAiCost() {
  const box = $('#aicost');
  if (!box) return;
  if (!(await aiPass())) { box.innerHTML = '<p class="sub">合言葉を入れると表示されます</p>'; return; }
  box.innerHTML = '<p class="sub">読み込み中…</p>';
  let st;
  try { st = (await aiUsage('perio')).perio; } catch (e) { box.innerHTML = `<p class="sub">${esc(e.message)}</p>`; return; }
  if (!$('#aicost')) return; // 読み込み中に画面を移った
  if (!st || !st.months.length) { box.innerHTML = '<p class="sub">まだ使っていません（0円）</p>'; return; }
  const now = new Date(), thisKey = `${now.getFullYear()}-${pad2(now.getMonth() + 1)}`;
  const cur = st.months.find((m) => m.key === thisKey) || { n: 0, yen: 0 };
  const total = st.months.reduce((a, m) => a + m.yen, 0), count = st.months.reduce((a, m) => a + m.n, 0);
  const monthRow = (m) => { const [y, mo] = m.key.split('-'); return `<tr><td>${y}年${Number(mo)}月<small>${m.n}回・1回 ${yenText(m.yen / m.n)}</small></td><td class="r">${yenText(m.yen)}</td></tr>`; };
  const dayRow = (d) => { const dt = new Date(d.key + 'T00:00:00'); return `<tr><td>${dt.getMonth() + 1}/${dt.getDate()}(${WD[dt.getDay()]})<small>${d.n}回</small></td><td class="r">${yenText(d.yen)}</td></tr>`; };
  box.innerHTML = `
    <div class="costnow"><span>今月</span><b>${yenText(cur.yen)}</b><span class="sub">${cur.n}回</span></div>
    <table class="costtbl">${st.months.map(monthRow).join('')}
      <tr class="sum"><td>これまでの合計<small>${count}回・${new Date(st.first).toLocaleDateString('ja-JP')}から</small></td><td class="r">${yenText(total)}</td></tr></table>
    <details><summary>日ごと</summary><table class="costtbl">${st.days.map(dayRow).join('')}</table></details>
    <div class="row-tools"><button class="btn" id="aicsv">1回ごとの記録をCSVで書き出す（Excel・Numbers用）</button></div>
    <p class="sub">すべての端末の合計。1ドル150円で計算した目安です。「読み直す」も1回に数えます。写真や読み取った数字は記録しません（日時・待ち時間・金額だけ）。</p>`;
  $('#aicsv').onclick = async () => {
    let csv;
    try { csv = (await aiUsage('perio-csv')).csv; } catch (e) { await notify('書き出せませんでした：' + e.message); return; }
    try { await saveFile(new File([csv], `ペリオ_AI読み取りの記録_${stamp()}.csv`, { type: 'text/csv' }), 'AI読み取りの記録'); } catch { /* 閉じただけ */ }
  };
}

// ---- 取り込みの一覧 ----
async function showPaperList() {
  view = { name: 'paper' };
  const drafts = await paperDrafts();
  const row = (d) => {
    const n = d.exams.length, uns = d.exams.reduce((s, e) => s + Object.keys(e.unsure || {}).length, 0);
    return `<button class="prow" data-draft="${d.id}">
      ${d.photo ? '<span class="avatar">📷</span>' : '<span class="avatar">📄</span>'}
      <span class="pname">${d.chartNo ? `No.${esc(d.chartNo)}` : 'カルテ番号 未入力'}<small>${n}回分・${{ ai: 'AIで読み取り', file: 'ファイルから', manual: '手で入力' }[d.source] || ''}${d.aiYen ? `（${yenText(d.aiYen)}）` : ''}・${new Date(d.createdAt).toLocaleDateString('ja-JP')}</small></span>
      <span class="pkeys">${d.doneAt ? '<span class="kchip ok">登録済み</span>' : uns ? `<span class="kchip warn">要確認 ${uns}か所</span>` : '<span class="kchip">確認中</span>'}</span>
      <span class="chev">›</span></button>`;
  };
  app().innerHTML = `
    <header class="bar"><button class="btn ghost" data-go="list">‹ 患者一覧</button><h1>紙のチャートから取り込み</h1><div class="grow"></div>${gearBtn()}</header>
    <main class="wrap stack">
      <section class="card">
        <h2>新しく取り込む</h2>
        <p class="sub">紙のチャートを撮影して、<b>最新の1回だけ</b>を取り込みます。紙と同じ並びの表で確かめてから登録します。登録すると、カルテ番号の患者に検査が追加されます（いない患者は「No.番号」の名前で新しく作ります）。</p>
        <div class="row-tools">
          <label class="btn primary big">📷 撮影する<input type="file" id="pphoto" class="vh" accept="image/*" capture="environment"></label>
          <label class="btn primary big">🖼 写真を選ぶ<input type="file" id="pphotoPick" class="vh" accept="image/*"></label>
          <button class="btn primary big" id="pclip">📋 コピーした内容で読み込む</button>
          <label class="btn">読み取り済みのファイルを読み込む<input type="file" id="pfile" class="vh" accept="application/json,.json,text/plain,.txt"></label>
          <button class="btn" id="ppaste">貼り付けで読み込む</button>
        </div>
        <p class="sub">撮影したあと「🤖 AIで読み取る」を押すと、数字が自動で入ります（1枚 約10〜30円）。写真を見ながら手で入れることもできます。どちらも、写真と見比べて直してから登録します。</p>
      </section>
      <section class="card list">${drafts.length ? drafts.map(row).join('') : '<p class="empty">まだ取り込み中のものはありません</p>'}</section>
    </main>`;
  $('#pphoto').onchange = $('#pphotoPick').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    const photo = await shrinkPhoto(f);
    const d = newPaperDraft({ photo });
    await savePaper(d);
    await showPaperDraft(d.id);
  };
  $('#pfile').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (f) await importPaperFile(f);
  };
  $('main').onclick = (e) => { const b = e.target.closest('[data-draft]'); if (b) showPaperDraft(b.dataset.draft); };
  $('#pclip').onclick = () => paperFromClipboard();
  $('#ppaste').onclick = () => paperPasteDialog();
}
// 共有シートの「コピー」や、ショートカット「ペリオに取り込む」でコピーした読み取りデータを、ボタン1つで読み込む。
// iPhone は読むときに「ペースト」の吹き出しを出す。読めなければ、貼り付けの欄を出す
async function paperFromClipboard() {
  let t;
  try { t = await navigator.clipboard.readText(); } catch { paperPasteDialog('コピーした内容を読めませんでした。下の欄を長押しして「ペースト」してください。'); return; }
  if (!paperTextJSON(t)) { await notify('コピーした内容に、紙の取り込みデータが見つかりません。\n届いたファイルを開き、共有 →「コピー」をしてから、もう一度押してください。'); return; }
  await importPaperText(t);
}
// ファイルを渡せないとき：読み取った内容（文字）をコピーして、ここに貼り付ける
function paperPasteDialog(msg) {
  openDialog(`<div class="dlg-body"><h2>貼り付けで読み込む</h2>
    <p class="sub">${msg ? esc(msg) : '読み取った内容（{"kind":"perio-paper" で始まる文字）をコピーして、下の欄に貼り付けてください。'}</p>
    <textarea id="ptext" class="text" rows="8" placeholder="ここを長押し →「ペースト」" style="font-family:monospace;font-size:13px"></textarea>
    <div class="dlg-actions"><button class="btn" data-close>キャンセル</button><button class="btn primary" id="ptextok">読み込む</button></div></div>`, true);
  $('#ptextok').onclick = async () => {
    if (!paperTextJSON($('#ptext').value)) { await notify('読み取った内容が見つかりません。{"kind":"perio-paper" で始まる文字をすべて貼り付けてください。'); return; }
    closeDialog();
    await importPaperText($('#ptext').value);
  };
}
// メモなどから貼り付けると、引用符が “ ” に変わったり前後に文字が付いたりするので整える。見つからなければ ''
function paperTextJSON(text) {
  const t = String(text || '').replace(/[“”„]/g, '"').replace(/[‘’]/g, "'").trim();
  const i = t.indexOf('{'), j = t.lastIndexOf('}');
  return i >= 0 && j > i && t.includes('perio-paper') ? t.slice(i, j + 1) : '';
}
const importPaperText = (text) => importPaperFile(new File([paperTextJSON(text)], 'paste.txt', { type: 'text/plain' }));
// Claude Code などで読み取ったファイル（1枚分、または sheets に複数枚）を下書きにする
async function importPaperFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { await notify('ファイルを読み込めませんでした。'); return; }
  const sheets = data && data.kind === 'perio-paper' ? (data.sheets || [data]) : null;
  if (!sheets) { await notify('紙のチャートの読み取りファイルではありません。'); return; }
  let first = null;
  for (const s of sheets) {
    const d = newPaperDraft({ chartNo: String(s.chartNo || ''), source: 'file', exams: paperLatest((s.exams || []).map(paperNormalizeExam)) });
    await savePaper(d);
    first ||= d;
  }
  await notify(`${sheets.length}枚分の最新の回を読み込みました。写真と見比べて確かめてから登録してください。`);
  if (sheets.length === 1) showPaperDraft(first.id); else showPaperList();
}

// ---- 確認・修正の画面 ----
const pd = { draft: null, ei: 0, sel: null, zoom: 1, url: null };
async function showPaperDraft(id) {
  const d = await DB.get('settings', `paper:${id}`);
  if (!d) return showPaperList();
  view = { name: 'paperdraft', id };
  if (pd.url) URL.revokeObjectURL(pd.url);
  Object.assign(pd, { draft: d, ei: 0, sel: null, url: d.photo ? URL.createObjectURL(d.photo) : null });
  app().innerHTML = `
    <header class="bar paperbar"><button class="btn ghost" id="pback">‹ 取り込み一覧</button>
      <label class="hfield"><span class="wlab">カルテ番号 </span>No.<input id="pno" value="${esc(d.chartNo)}" inputmode="numeric" autocomplete="off" placeholder="例：3927"></label>
      <span class="sub" id="pmatch"></span><div class="grow"></div><span class="brk"></span>
      <label class="btn">📷 撮影<span class="wlab">${d.photo ? 'し直す' : 'する'}</span><input type="file" id="pphoto2" class="vh" accept="image/*" capture="environment"></label>
      <label class="btn">🖼 <span class="wlab">写真を</span>選ぶ<input type="file" id="pphoto2Pick" class="vh" accept="image/*"></label>
      ${d.photo ? `<button class="btn${d.source === 'ai' ? '' : ' primary'}" id="pai">🤖 ${d.source === 'ai' ? 'AIで読み直す' : 'AIで読み取る'}</button>` : ''}
      ${d.aiYen ? `<span class="sub pcost">${aiCostOf(d)}</span>` : ''}
      ${gearBtn(false)}
      <button class="btn danger" id="pdel">削除</button>
      <button class="btn primary" id="preg">${d.doneAt ? '登録済み' : '登録する'}</button></header>
    <div class="paperwrap">
      ${pd.url ? `<div class="pphoto" id="pph"><img src="${pd.url}" alt="紙のチャートの写真" id="pimg"></div>
        <div class="pzoom"><button class="tool" data-zoom="-1">－</button><button class="tool" data-zoom="0">全体</button><button class="tool" data-zoom="1">＋</button><span class="sub">写真は指で動かせます。紙と見比べて、黄色の数字（自信がない所）から確かめてください</span></div>` : '<p class="sub pnophoto">写真がありません。「📷 写真を付ける」で付けると、見比べながら確かめられます。</p>'}
      <div class="ptabs" id="ptabs"></div>
      <div id="pgrid"></div>
      <div class="pad ppad" id="ppad"></div>
    </div>`;
  $('#pback').onclick = () => showPaperList();
  $('#pno').oninput = (e) => { d.chartNo = e.target.value.trim(); savePaper(d); paperMatch(); };
  $('#pdel').onclick = async () => {
    if (!(await askConfirm('この取り込みを削除しますか？（登録済みの検査は消えません）', '削除する', true))) return;
    await DB.req(DB.store('settings', 'readwrite').delete(d.key));
    showPaperList();
  };
  $('#preg').onclick = () => paperRegister();
  if ($('#pai')) $('#pai').onclick = () => paperReadAI(d);
  $('#pphoto2').onchange = $('#pphoto2Pick').onchange = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    d.photo = await shrinkPhoto(f);
    await savePaper(d);
    showPaperDraft(d.id);
  };
  document.querySelectorAll('[data-zoom]').forEach((b) => (b.onclick = () => {
    const z = Number(b.dataset.zoom);
    pd.zoom = z === 0 ? 1 : Math.max(1, Math.min(5, pd.zoom + z * 0.75));
    $('#pimg').style.width = `${pd.zoom * 100}%`;
  }));
  paperMatch();
  paperRender();
  if ($('#pimg')) $('#pimg').onload = () => paperFocusPhoto();
}
async function paperMatch() {
  const no = pd.draft.chartNo, el = $('#pmatch');
  if (!el) return;
  if (!no) { el.textContent = ''; return; }
  const p = (await DB.all('patients')).find((x) => (x.chartNo || '').trim() === no);
  el.innerHTML = p ? `→ ${esc(p.name)} 様に追加` : '→ 新しい患者「No.' + esc(no) + '」として登録';
}
// 写真を、今の回（・選んだ歯）のあたりへ動かす。紙の書式の大まかな位置から（1枚に5回分、表は横幅の約2割〜9.6割）
function paperFocusPhoto() {
  const box = $('#pph'), img = $('#pimg');
  if (!box || !img || !img.naturalHeight) return;
  if (pd.zoom < 1.6) { pd.zoom = 1.6; img.style.width = '160%'; }
  const h = img.clientHeight, w = img.clientWidth;
  const row = (pd.draft.exams[pd.ei].row || pd.ei + 1) - 1; // 紙の上から何番目の枠か（最新の回だけ取り込むので、たいてい下のほう）
  const top = h * (0.04 + row * 0.18 + (pd.sel && pd.sel.t > 30 ? 0.085 : 0)) - 6; // 下顎を選んだら、その回の下半分へ
  box.scrollTop = Math.max(0, top);
  if (pd.sel) {
    const row = (pd.sel.t > 30 ? LOWER : UPPER).indexOf(pd.sel.t);
    const x = w * (0.22 + (row + 0.5) * (0.68 / 16));
    box.scrollLeft = Math.max(0, x - box.clientWidth / 2);
  }
}
function paperRender() {
  const d = pd.draft, e = d.exams[pd.ei];
  $('#ptabs').innerHTML = d.exams.map((x, i) => {
    const u = Object.keys(x.unsure || {}).length;
    return `<button class="seg${i === pd.ei ? ' on' : ''}" data-ei="${i}">${i + 1}回目 ${esc(x.dateText || (x.date ? fmtDate(x.date) : '日付なし'))}${u ? ` <i class="ubadge">${u}</i>` : ''}</button>`;
  }).join('') + `<button class="seg add" data-ei="add">＋ 回を追加</button>
    <span class="pdate">検査日 <input type="date" id="pdatein" value="${esc(e.date)}"> <input id="pdtext" value="${esc(e.dateText)}" placeholder="紙の日付（R7.4.9）" autocomplete="off"></span>
    ${d.exams.length > 1 ? '<button class="tool undo" id="pdelex">この回を削除</button>' : ''}`;
  $('#ptabs').querySelector('.seg.on')?.scrollIntoView({ inline: 'nearest', block: 'nearest' });
  // iPhone の縦では表が横に動くので、描き直しても見ていた所のままにし、選んだ所が隠れていれば見える所へ動かす
  const g = $('#pgrid'), gx = g.scrollLeft;
  g.innerHTML = paperGridHTML(e);
  g.scrollLeft = gx;
  const on = g.querySelector('.pc.on');
  if (on && g.scrollWidth > g.clientWidth) {
    const r = on.getBoundingClientRect(), gr = g.getBoundingClientRect(), lab = g.querySelector('tr > th').offsetWidth;
    if (r.left < gr.left + lab || r.right > gr.right) g.scrollLeft += r.left - (gr.left + lab + (gr.width - lab) / 2) + r.width / 2;
  }
  $('#ppad').innerHTML = paperPadHTML();
  $('#ptabs').onclick = (ev) => {
    const b = ev.target.closest('[data-ei]');
    if (!b) return;
    if (b.dataset.ei === 'add') { d.exams.push(paperBlankExam()); pd.ei = d.exams.length - 1; } else pd.ei = Number(b.dataset.ei);
    pd.sel = null; savePaper(d); paperRender(); paperFocusPhoto();
  };
  $('#pdatein').onchange = (ev) => { e.date = ev.target.value; savePaper(d); };
  $('#pdtext').onchange = (ev) => { e.dateText = ev.target.value.trim(); if (!e.date) { e.date = reiwaToISO(e.dateText); $('#pdatein').value = e.date; } savePaper(d); paperRender(); };
  if ($('#pdelex')) $('#pdelex').onclick = async () => {
    if (!(await askConfirm(`${pd.ei + 1}回目を削除しますか？`, '削除する', true))) return;
    d.exams.splice(pd.ei, 1); pd.ei = Math.max(0, pd.ei - 1); pd.sel = null; savePaper(d); paperRender();
  };
  $('#pgrid').onclick = (ev) => {
    const st = ev.target.closest('[data-pst]');
    if (st) { paperCycleStatus(Number(st.dataset.pst)); return; }
    const c = ev.target.closest('[data-pc]');
    if (!c) return;
    const [t, r, i] = c.dataset.pc.split(':');
    pd.sel = { t: Number(t), r, i: Number(i || 0) };
    paperRender(); paperFocusPhoto();
  };
  $('#ppad').onclick = (ev) => { const b = ev.target.closest('[data-pk]'); if (b) paperKey(b.dataset.pk); };
}
const paperCellKey = (t, r, i) => (r === 'mob' ? `${t}:mob` : `${t}:${r}${i}`);
function paperGridHTML(e) {
  const jaw = (teeth, rows, up) => {
    const head = `<tr class="pnum"><th></th>${teeth.map((t) => {
      const s = e.teeth[t].st;
      return `<th colspan="3" class="${s !== 'ok' ? 'gone' : ''}${e.unsure[`${t}:st`] ? ' unsure' : ''}${isMid(t) ? ' mid' : ''}" data-pst="${t}">${t % 10}${s === 'miss' ? '<small>欠損</small>' : s === 'c4' ? '<small>C4</small>' : ''}</th>`;
    }).join('')}</tr>`;
    const body = rows.map(([r, label]) => `<tr class="prow-${r}"><th>${label}</th>${teeth.map((t) => {
      const th = e.teeth[t], gone = th.st !== 'ok';
      const cell = (i) => {
        const k = paperCellKey(t, r, i), v = r === 'mob' ? th.mob : th[r][i];
        const on = pd.sel && pd.sel.t === t && pd.sel.r === r && (r === 'mob' || pd.sel.i === i);
        return `<td ${r === 'mob' ? 'colspan="3" ' : ''}class="pc${i === 1 ? ' ctr' : ''}${on ? ' on' : ''}${e.unsure[k] ? ' unsure' : ''}${gone ? ' gone' : ''}${v >= 4 && r !== 'mob' ? (v >= 6 ? ' p6' : ' p4') : ''}${isMid(t) && (r === 'mob' || i === 0) ? ' mid' : ''}" data-pc="${t}:${r}:${i}">${gone ? '' : v ?? ''}</td>`;
      };
      return r === 'mob' ? cell(0) : cell(0) + cell(1) + cell(2);
    }).join('')}</tr>`).join('');
    const cols = `<colgroup><col class="lab">${teeth.map(() => '<col class="side"><col class="ctr"><col class="side">').join('')}</colgroup>`;
    return `<table class="pgrid ${up ? 'up' : 'lo'}">${cols}${up ? body + head : head + body}</table>`;
  };
  return jaw(UPPER, PAPER_ROWS_UP, true) + jaw(LOWER, PAPER_ROWS_LO, false);
}
function paperPadHTML() {
  const s = pd.sel, e = pd.draft.exams[pd.ei];
  if (!s) return '<p class="sub phint">表の数字を押すと、ここで入力・修正できます。歯の番号を押すと「歯あり → 欠損 → C4」が切り替わります。</p>';
  const th = e.teeth[s.t];
  const where = `${toothName(s.t)} ${s.r === 'mob' ? '動揺度' : `${sideName(s.t, s.r)}の${['左', '真ん中', '右'][s.i]}`}`;
  const nums = s.r === 'mob' ? [0, 1, 2, 3] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  return `<div class="pwhere">入力中：<b>${where}</b>${th.st !== 'ok' ? `<span class="sub">（${th.st === 'c4' ? 'C4' : '欠損'}の歯です）</span>` : ''}</div>
    <div class="keys ${s.r === 'mob' ? 'n4' : 'n12'}">${nums.map((n) => `<button class="key${s.r !== 'mob' && n >= 6 ? ' hi6' : s.r !== 'mob' && n >= 4 ? ' hi4' : ''}" data-pk="${n}">${n}</button>`).join('')}</div>
    <div class="row-tools"><button class="tool" data-pk="prev">◀ 戻る</button><button class="tool" data-pk="next">進む ▶</button><button class="tool" data-pk="clear">空欄に</button><button class="tool" data-pk="ok">この値で正しい（黄色を消す）</button></div>`;
}
// 次の入力欄（紙を読む順：同じ段を左→右、段の終わりで次の段へ。欠損の歯は飛ばす）
function paperStep(dir) {
  const e = pd.draft.exams[pd.ei], cells = [];
  for (const [j, r] of PAPER_ORDER) for (const t of j === 'U' ? UPPER : LOWER) {
    if (e.teeth[t].st !== 'ok') continue;
    if (r === 'mob') cells.push({ t, r, i: 0 }); else cells.push({ t, r, i: 0 }, { t, r, i: 2 }); // 真ん中は飛ばす（書いてあるときだけ押して入れる）
  }
  const s = pd.sel;
  if (s.i === 1) { pd.sel = { ...s, i: dir > 0 ? 2 : 0 }; return; } // 真ん中から：その歯の右（次）／左（前）へ
  const at = cells.findIndex((c) => c.t === s.t && c.r === s.r && c.i === s.i);
  const n = cells[at + dir];
  if (n) pd.sel = n;
}
function paperKey(k) {
  const d = pd.draft, e = d.exams[pd.ei], s = pd.sel;
  if (!s) return;
  const th = e.teeth[s.t], key = paperCellKey(s.t, s.r, s.i);
  if (k === 'prev' || k === 'next') paperStep(k === 'next' ? 1 : -1);
  else if (k === 'ok') delete e.unsure[key];
  else if (k === 'clear') { if (s.r === 'mob') th.mob = null; else th[s.r][s.i] = null; delete e.unsure[key]; }
  else {
    const v = Number(k);
    if (th.st !== 'ok') th.st = 'ok';
    if (s.r === 'mob') th.mob = v; else th[s.r][s.i] = v;
    delete e.unsure[key];
    paperStep(1);
  }
  savePaper(d);
  paperRender();
}
function paperCycleStatus(t) {
  const d = pd.draft, e = d.exams[pd.ei], th = e.teeth[t];
  th.st = { ok: 'miss', miss: 'c4', c4: 'ok' }[th.st];
  delete e.unsure[`${t}:st`];
  savePaper(d);
  paperRender();
}

// ---- 登録：下書き → 患者・検査 ----
// 紙の2点（遠心・近心）を4点法の検査として入れる。中央は紙の真ん中に書いてあるときだけ（2026-12-11 利用者の指定。以前は2点の小さい方を入れていた）
function paperToExam(x, patientId) {
  const ex = newExam(patientId, x.date, '', null, false, 'precise', 4);
  for (const t of ALL) {
    const p = x.teeth[t], th = ex.teeth[t];
    if (!p || p.st !== 'ok') { th.missing = true; continue; }
    th.mob = p.mob ?? null;
    for (const side of ['b', 'l']) {
      const [a, mid, b] = p[side];
      const [dist, mes] = isPtRight(t) ? [a, b] : [b, a]; // 紙で左側の歯（患者の右）は左が遠心
      if (dist != null) th.ppd[side + 'd'] = dist;
      if (mes != null) th.ppd[side + 'm'] = mes;
      if (mid != null) th.ppd[side + 'c'] = mid; // 中央：真ん中に書いてあればその値。なければ空欄
    }
  }
  ex.note = `紙のチャートから取り込み（${x.dateText || x.date}）`;
  ex.source = 'paper';
  return ex;
}
const paperHasData = (x) => ALL.some((t) => { const p = x.teeth[t]; return p.st === 'ok' && (p.mob != null || [...p.b, ...p.l].some((v) => v != null)); });
async function paperRegister() {
  const d = pd.draft;
  if (!d.chartNo) { await notify('カルテ番号を入れてください。'); $('#pno').focus(); return; }
  const patients = await DB.all('patients');
  let p = patients.find((x) => (x.chartNo || '').trim() === d.chartNo);
  const existing = p ? (await DB.byPatient(p.id)).filter((e) => !e.deletedAt) : [];
  const plan = d.exams.map((x, i) => {
    const why = !x.date ? '検査日がない' : !paperHasData(x) ? '数字がない' : existing.some((e) => e.date === x.date) ? 'この日の検査がすでにある' : '';
    return { x, i, why };
  });
  const ok = plan.filter((r) => !r.why);
  const uns = ok.reduce((s, r) => s + Object.keys(r.x.unsure || {}).length, 0);
  if (!ok.length) { await notify(`登録できる回がありません。\n${plan.map((r) => `${r.i + 1}回目：${r.why}`).join('\n')}`); return; }
  const msg = `${p ? `${p.name} 様（No.${d.chartNo}）` : `新しい患者「No.${d.chartNo}」`}に、検査を${ok.length}回分登録します。\n`
    + plan.map((r) => `・${r.i + 1}回目 ${r.x.date ? fmtDate(r.x.date) : '日付なし'}${r.why ? `：登録しない（${r.why}）` : ''}`).join('\n')
    + (uns ? `\n\n⚠ 黄色（自信がない所）が${uns}か所残っています。紙と見比べましたか？` : '')
    + '\n\n4点法の検査として登録します。中央は、紙の真ん中に書いてあるときだけ入れます。出血（赤丸）は取り込みません。';
  if (!(await askConfirm(msg, '登録する'))) return;
  if (!p) {
    p = { id: uid(), chartNo: d.chartNo, name: `No.${d.chartNo}`, kana: '', birth: '', note: '紙のチャートから取り込み（氏名は未入力）', createdAt: Date.now(), updatedAt: Date.now() };
    await DB.put('patients', p);
  }
  for (const r of ok) await DB.put('exams', paperToExam(r.x, p.id));
  d.doneAt = Date.now(); d.patientId = p.id;
  await savePaper(d);
  await notify(`登録しました（${ok.length}回分）。${p.name.startsWith('No.') ? '患者画面の「患者情報を編集」で氏名を入れてください。' : ''}`);
  showPatient(p.id);
}

/* ================= 新しいバージョンの確認 ================= */
// プログラムのファイルが書き換わったら、画面上部にお知らせを出す（自動では再読み込みしない）
const UPDATE_FILES = ['index.html', 'app.js', 'app.css'];
const UPDATE_INTERVAL = 20000;
let updateBase = null;
function hashText(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return h; }
async function filesSignature() {
  const parts = await Promise.all(UPDATE_FILES.map(async (f) => {
    const r = await fetch(f, { cache: 'no-store' });
    if (!r.ok) throw new Error(f);
    return hashText(await r.text());
  }));
  return parts.join('-');
}
async function checkUpdate() {
  try {
    const sig = await filesSignature();
    if (updateBase === null) updateBase = sig;
    else if (sig !== updateBase) showUpdateBanner();
  } catch { /* オフラインなどは無視 */ }
}
function showUpdateBanner() {
  const u = $('#update');
  if (!u.hidden) return;
  u.innerHTML = '<span>新しいバージョンがあります</span><button class="btn primary" id="doUpdate">更新する</button>';
  u.hidden = false;
  $('#doUpdate').onclick = applyUpdate;
}
async function applyUpdate() {
  if (view.name === 'editor') await flushSave();
  try { sessionStorage.setItem('perio-v2-reopen', JSON.stringify({ ...view, mode: ed.mode })); } catch { /* 保存できなくても更新はする */ }
  location.reload();
}
async function reopenView() {
  let v = null;
  try { v = JSON.parse(sessionStorage.getItem('perio-v2-reopen')); sessionStorage.removeItem('perio-v2-reopen'); } catch { v = null; }
  if (v && v.name === 'editor' && (await DB.get('exams', v.examId))) {
    await openEditor(v.examId);
    if (edModes().some(([m]) => m === v.mode)) { ed.mode = v.mode; refresh(); }
  } else if (v && v.name === 'patient') await showPatient(v.pid, v.showDeleted);
  else if (v && v.name === 'settings') await showSettings();
  else if (v && v.name === 'voicetest') await showVoiceTest();
  else if (v && v.name === 'paper') await showPaperList();
  else if (v && v.name === 'paperdraft') await showPaperDraft(v.id);
  else await showList();
}

/* ================= 起動 ================= */
// ショートカット「ペリオに取り込む」は、読み取りデータをコピーしてから …/v2/#paste を開く。
// コピーした内容を読むには画面を押す必要があるので、大きなボタンを1つ出す
async function openPasteFromShortcut() {
  history.replaceState(null, '', location.pathname + location.search);
  await showPaperList();
  openDialog(`<div class="dlg-body"><h2>紙の取り込み</h2>
    <p class="sub">コピーした読み取りデータを読み込みます。押したあと、iPhone が出す「ペースト」を押してください。</p>
    <div class="dlg-actions"><button class="btn" data-close>あとで</button><button class="btn primary big" id="pclip2">📋 読み込む</button></div></div>`);
  $('#pclip2').onclick = () => { closeDialog(); paperFromClipboard(); };
}

(async function init() {
  if (location.hash === '#print-sample') {
    // 印刷レイアウトの確認用（保存はしない）
    const { patient, exams } = makeDemo();
    settings.clinicName = '（医院名）';
    document.body.classList.add('print-sample');
    if (location.search.includes('sheet')) { document.body.classList.add('sheet-sample'); $('#print').innerHTML = sheetSVG(location.search.includes('test') ? [0, 1, 2, 3, 4].map((slot) => ({ slot, ex: exams[0] })) : [{ slot: 1, ex: exams[0] }], { test: location.search.includes('test'), ghost: location.search.includes('ghost') }).replace(/ width="\d+" height="\d+"/, ' width="182.5mm" height="257.5mm"'); }
    else if (location.search.includes('strip')) { document.body.classList.add('pr-portrait', 'strip-sample'); $('#print').innerHTML = stripSheetHTML(patient, exams[0]); }
    else if (location.search.includes('trend')) { setPage('portrait'); document.body.classList.add('pr-portrait'); $('#print').innerHTML = trendSheetHTML(patient, exams); }
    else { setPage('landscape'); $('#print').innerHTML = printHTML(patient, exams[0]); }
    return;
  }
  try { await DB.open(); } catch (err) {
    app().innerHTML = `<p class="wrap">データベースを開けませんでした：${esc(err)}</p>`;
    return;
  }
  await loadSettings();
  const vlog = await DB.get('settings', 'voicelog');
  if (vlog && vlog.items) voice.log = vlog.items;
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  await reopenView();
  if (location.hash === '#paste') await openPasteFromShortcut();
  checkUpdate();
  setInterval(checkUpdate, UPDATE_INTERVAL);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
})();
