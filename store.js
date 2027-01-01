// 資料格式：把資料庫裡的牌局文件轉成畫面和計分用的牌局，並產生「只改一小塊」的更新
//
// 每一把存在 handMap.{編號}，每次座位變動存在 lineupMap.{編號}，更新時只寫自己那一格，
// 所以兩支手機同時記、或離線後補傳，都不會蓋掉對方的紀錄。
// 先後順序看 o（通常就是記錄時間）；刪除只做記號（del），不真的拿掉。
// 舊牌局的 hands、lineups 陣列原封不動，修改時用 handMap.h{第幾個} 疊在上面。
(function (root) {
  const MJ = typeof module !== 'undefined' && module.exports ? require('./logic.js') : root.MJ;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DUP_MS = 3 * 60 * 1000;

  // 把 map 裡的內容疊到舊陣列上，再照順序排好（同順序時結果在每支手機上都一樣）
  function overlay(base, map) {
    const m = map || {};
    const known = new Set(base.map((x) => x.id));
    const merged = base.map((x) => (m[x.id] ? Object.assign({ o: x.o }, clone(m[x.id]), { id: x.id }) : x));
    Object.keys(m).filter((id) => !known.has(id)).sort().forEach((id) => merged.push(Object.assign(clone(m[id]), { id })));
    return merged.filter((x) => !x.del).sort((a, b) => a.o - b.o);
  }

  function fromDoc(id, doc) {
    const g = clone(doc);
    delete g.handMap;
    delete g.lineupMap;
    g.id = id;
    let prev = 0;
    const baseHands = (doc.hands || []).map((h, i) => {
      prev = Math.max(prev + 1, h.t || 0);
      return Object.assign(clone(h), { id: 'h' + i, o: prev });
    });
    const baseLineups = MJ.lineupsOf(doc).map((l, i) => {
      const before = baseHands[Math.min(l.from, baseHands.length) - 1];
      return Object.assign(clone(l), { id: 'l' + i, o: before ? before.o + 0.5 : 0 });
    });
    g.hands = overlay(baseHands, doc.handMap);
    g.lineups = overlay(baseLineups, doc.lineupMap);
    g.lineups.forEach((l) => { l.from = g.hands.filter((h) => h.o < l.o).length; });
    return g;
  }

  const newId = (now) => 'n' + now.toString(36) + Math.random().toString(36).slice(2, 8);

  // 新的一把或新的座位要排在現有的後面，就算這支手機的時鐘比較慢
  function nextOrder(g, now) {
    const last = Math.max(0, ...g.hands.map((h) => h.o), ...g.lineups.map((l) => l.o));
    return Math.max(now, Math.floor(last) + 1);
  }

  function cell(field, item, extra) {
    const v = Object.assign(clone(item), extra);
    delete v.id;
    if (field === 'lineupMap') delete v.from;
    return { [field + '.' + item.id]: v };
  }
  const putHand = (hand) => cell('handMap', hand);
  const dropHand = (hand) => cell('handMap', hand, { del: true });
  const putLineup = (lineup) => cell('lineupMap', lineup);

  // 跟 Firestore 的 update() 一樣：'a.b' 只換掉 a 裡面的 b
  function applyPatch(doc, patch) {
    const next = clone(doc);
    Object.keys(patch).forEach((path) => {
      const keys = path.split('.');
      let at = next;
      keys.slice(0, -1).forEach((k) => { if (!at[k]) at[k] = {}; at = at[k]; });
      at[keys[keys.length - 1]] = clone(patch[path]);
    });
    return next;
  }

  const result = (h) => JSON.stringify([h.type, h.winner, h.loser, h.tai || 0, h.tais || null]);

  // 兩支手機在幾分鐘內各記了一把一樣的，很可能是同一把
  function looksDuplicate(prev, hand) {
    return !!(prev && hand && !hand.ok && prev.by && hand.by && prev.by !== hand.by
      && Math.abs((hand.t || 0) - (prev.t || 0)) <= DUP_MS && result(prev) === result(hand));
  }

  // ---------- 備份 ----------
  const APP = 'mahjong-ledger';
  const makeBackup = (docs, now) => ({ app: APP, version: 1, exportedAt: now, games: Object.keys(docs).map((id) => ({ id, data: docs[id] })) });

  const seatNo = (p) => Number.isInteger(p) && p >= 0 && p <= 3;
  const amount = (n) => Number.isFinite(n) && n >= 0;
  const optional = (v, ok) => v == null || ok(v);
  function validHand(h) {
    if (!h || typeof h !== 'object' || !optional(h.t, Number.isFinite) || !optional(h.o, Number.isFinite)) return false;
    if (h.type === 'draw') return true;
    if (h.type === 'ron') return seatNo(h.winner) && seatNo(h.loser) && h.winner !== h.loser && amount(h.tai);
    if (h.type === 'tsumo') return seatNo(h.winner) && amount(h.tai);
    return h.type === 'triple' && seatNo(h.loser) && Array.isArray(h.tais) && h.tais.length === 4 && h.tais.every(amount);
  }
  function validLineup(l) {
    return !!l && optional(l.dealer, seatNo) && Array.isArray(l.seats) && l.seats.length === 4 && l.seats.every((s) =>
      s && Array.isArray(s.members) && s.members.length > 0 && s.members.every((n) => typeof n === 'string' && n) && Number.isInteger(s.on) && s.on >= 0 && s.on < s.members.length);
  }
  function validDoc(d) {
    const ids = (m) => Object.keys(m || {}).every((k) => /^[A-Za-z0-9]{1,40}$/.test(k));
    return !!d && typeof d === 'object' && Number.isFinite(d.createdAt) && !!d.settings
      && ['startedAt', 'endedAt', 'deletedAt'].every((k) => optional(d[k], Number.isFinite))
      && optional(d.location, (v) => typeof v === 'string')
      && amount(d.settings.base) && amount(d.settings.perTai) && optional(d.settings.pot, amount)
      && optional(d.hands, Array.isArray) && (d.hands || []).every(validHand)
      && (Array.isArray(d.lineups) ? d.lineups.length > 0 : Array.isArray(d.players) && d.players.length === 4)
      && MJ.lineupsOf(d).every((l) => validLineup(l) && Number.isInteger(l.from))
      && ids(d.handMap) && ids(d.lineupMap)
      && Object.values(d.handMap || {}).every((h) => validHand(h) && Number.isFinite(h.o))
      && Object.values(d.lineupMap || {}).every((l) => validLineup(l) && Number.isFinite(l.o));
  }

  // 欄位順序不同也算一樣
  function stable(v) {
    if (Array.isArray(v)) return '[' + v.map(stable).join(',') + ']';
    if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + stable(v[k])).join(',') + '}';
    return JSON.stringify(v);
  }

  // 讀備份檔，跟現在的資料比對：missing 是現在沒有的，differ 是兩邊內容不同的
  function readBackup(text, docs) {
    let b;
    try { b = JSON.parse(text); } catch (e) { return { error: '這個檔案讀不出來，請選從這裡下載的備份檔。' }; }
    if (!b || b.app !== APP || !Array.isArray(b.games)) return { error: '這不是麻將帳本的備份檔。' };
    if (!b.games.every((x) => x && /^[A-Za-z0-9]{1,40}$/.test(x.id) && validDoc(x.data))) return { error: '備份檔的內容不完整，沒有還原任何東西。' };
    const missing = b.games.filter((x) => !docs[x.id]);
    const differ = b.games.filter((x) => docs[x.id] && stable(docs[x.id]) !== stable(x.data));
    return { exportedAt: b.exportedAt, total: b.games.length, missing, differ };
  }

  const api = { fromDoc, newId, nextOrder, putHand, dropHand, putLineup, applyPatch, looksDuplicate, makeBackup, readBackup, validDoc };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MJStore = api;
})(this);
