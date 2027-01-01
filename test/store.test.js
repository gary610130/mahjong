const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const MJ = require('../logic.js');
const S = require('../store.js');

const settings = { base: 50, perTai: 20, tsumoTai: true, dealerTai: false, drawStreak: true };
const seats = (names) => names.map((n) => ({ members: [n], on: 0 }));
const T = 1800000000000;
const newGame = () => ({
  createdAt: T, endedAt: null, location: '', settings,
  lineups: [{ from: 0, restart: true, dealer: 0, seats: seats(['東', '南', '西', '北']) }], hands: [],
});
// 在某支手機看到的版本上記一把，回傳要寫進資料庫的更新
const record = (doc, now, hand, by) => {
  const g = S.fromDoc('g1', doc);
  return S.putHand(Object.assign({ id: S.newId(now), o: S.nextOrder(g, now), t: now, by }, hand));
};
const apply = (doc, ...patches) => patches.reduce(S.applyPatch, doc);
const legacy = () => ({
  createdAt: T, endedAt: null, settings,
  lineups: [
    { from: 0, restart: true, dealer: 0, seats: seats(['東', '南', '西', '北']) },
    { from: 2, restart: false, dealer: 0, seats: seats(['東', '新', '西', '北']) },
  ],
  hands: [0, 1, 2, 3].map((i) => ({ type: 'ron', winner: 0, loser: 1, tai: i, t: T + i * 1000 })),
});

// 1. 離線的手機補傳時，兩邊記的都要留著，順序照記錄時間
{
  const base = apply(newGame(), record(newGame(), T + 1000, { type: 'draw', tai: 0 }, 'A'));
  const online1 = record(base, T + 2000, { type: 'ron', winner: 1, loser: 2, tai: 1 }, 'B');
  const online2 = record(apply(base, online1), T + 4000, { type: 'ron', winner: 1, loser: 2, tai: 2 }, 'B');
  const offline = record(base, T + 3000, { type: 'tsumo', winner: 3, tai: 3 }, 'A');
  const one = S.fromDoc('g1', apply(base, online1, online2, offline));
  const two = S.fromDoc('g1', apply(base, offline, online1, online2));
  assert.deepEqual(one.hands.map((h) => h.tai), [0, 1, 3, 2]);
  assert.deepEqual(MJ.replay(one), MJ.replay(two)); // 不管哪邊先傳到，結果都一樣
}

// 2. 修改期間別人刪掉前面一把，改到的還是原本那一把
{
  const doc = legacy();
  const target = S.fromDoc('g1', doc).hands[3];
  const g = S.fromDoc('g1', apply(doc, S.dropHand(S.fromDoc('g1', doc).hands[0]), S.putHand(Object.assign({}, target, { tai: 9 }))));
  assert.deepEqual(g.hands.map((h) => h.tai), [1, 2, 9]);
}

// 3. 舊牌局不改寫也能讀，算出來跟原本一樣
{
  const doc = legacy();
  const g = S.fromDoc('g1', doc);
  const a = MJ.replay(doc);
  const b = MJ.replay(g);
  assert.deepEqual(b.rows.map((r) => r.delta), a.rows.map((r) => r.delta));
  assert.deepEqual(b.people, a.people);
  assert.deepEqual(g.lineups.map((l) => l.from), [0, 2]);

  const old = S.fromDoc('g2', { createdAt: T, settings, players: ['甲', '乙', '丙', '丁'], startDealer: 2, hands: [{ type: 'draw', tai: 0 }] });
  assert.equal(MJ.replay(old).state.dealer, 2);
  assert.deepEqual(MJ.sittingOf(old.lineups[0]), ['甲', '乙', '丙', '丁']);
}

// 4. 刪掉換手前或換手後的一把，換手都還在原本那兩把之間；復原後跟沒刪過一樣
{
  const doc = legacy();
  const hands = S.fromDoc('g1', doc).hands;
  assert.deepEqual(S.fromDoc('g1', apply(doc, S.dropHand(hands[1]))).lineups.map((l) => l.from), [0, 1]);
  const after = S.fromDoc('g1', apply(doc, S.dropHand(hands[2])));
  assert.deepEqual(after.lineups.map((l) => l.from), [0, 2]);
  assert.equal(MJ.replay(after).people['新'].hands, 1);
  assert.deepEqual(S.fromDoc('g1', apply(doc, S.dropHand(hands[1]), S.putHand(hands[1]))), S.fromDoc('g1', doc));
}

// 5. 新增的換手從下一把開始；手機時鐘比較慢也會排在最後面
{
  const doc = legacy();
  const g = S.fromDoc('g1', doc);
  const swap = S.putLineup({ id: 'n1', o: S.nextOrder(g, T - 99999), from: 99, restart: false, dealer: 0, seats: seats(['東', '新', '客', '北']) });
  const d2 = apply(doc, swap);
  const g2 = S.fromDoc('g1', apply(d2, record(d2, T - 99999, { type: 'draw', tai: 0 }, 'A')));
  assert.deepEqual(g2.lineups.map((l) => l.from), [0, 2, 4]);
  assert.deepEqual(MJ.replay(g2).rows[4].names, ['東', '新', '客', '北']);
}

// 6. 可能重複：不同手機、幾分鐘內、結果一樣才算
{
  const h = (by, t, tai, ok) => ({ type: 'ron', winner: 0, loser: 1, tai, t, by, ok });
  assert.equal(S.looksDuplicate(h('A', T, 2), h('B', T + 60000, 2)), true);
  assert.equal(S.looksDuplicate(h('A', T, 2), h('A', T + 60000, 2)), false);
  assert.equal(S.looksDuplicate(h('A', T, 2), h('B', T + 60000, 3)), false);
  assert.equal(S.looksDuplicate(h('A', T, 2), h('B', T + 600000, 2)), false);
  assert.equal(S.looksDuplicate(h('A', T, 2), h('B', T + 60000, 2, true)), false);
}

// 7. 備份讀回來要一模一樣；壞掉的檔案不能還原
{
  const g1 = apply(legacy(), record(legacy(), T + 9000, { type: 'triple', loser: 0, tais: [0, 1, 2, 3] }, 'A'));
  const docs = { g1, g2: newGame() };
  const text = JSON.stringify(S.makeBackup(docs, T));
  const same = S.readBackup(text, docs);
  assert.deepEqual([same.total, same.missing.length, same.differ.length], [2, 0, 0]);
  const diff = S.readBackup(text, { g1: legacy() });
  assert.deepEqual([diff.missing.map((x) => x.id), diff.differ.map((x) => x.id)], [['g2'], ['g1']]);
  assert.deepEqual(diff.differ[0].data, g1);
  assert.ok(S.readBackup('壞掉', {}).error);
  assert.ok(S.readBackup('{"games":[]}', {}).error);
  const bad = S.makeBackup({ g1: Object.assign(legacy(), { hands: [{ type: 'ron', winner: 0, loser: 7, tai: 1 }] }) }, T);
  assert.ok(S.readBackup(JSON.stringify(bad), {}).error);
}

// 8. 版號要改就一起改，不然手機會拿到新舊混在一起的程式
{
  const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const v = html.match(/APP_VERSION = '(\d+)'/)[1];
  const used = [...html.matchAll(/src="(\w+)\.js\?v=(\d+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(used, [['logic', v], ['store', v], ['share', v]]);
}

console.log('OK');
