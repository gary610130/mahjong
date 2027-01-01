// 戰績圖：上半是牌桌，四家各一張牌（牌面是他坐的風位）；下半是一整張紙，放走勢、亮點和數據
// 固定用淺色，不跟著手機的深色模式變；圖上不放房間連結
(function (root) {
  const C = {
    felt: '#143D2F', feltMuted: '#B7CFC4', feltLoss: '#F2A79B',
    tile: '#FAF7F0', tileBack: '#2B7A5B',
    paper: '#FAF7F0', ink: '#16231D', muted: '#586760', line: '#DDD4C3', zero: '#8A7F6D',
    gain: '#0F6B42', loss: '#B83227',
    series: ['#1A5FB4', '#C64616', '#0E7A56', '#9A6008', '#A42862', '#4A7812', '#5D3FC0', '#0E6E84'],
  };
  const BODY = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  const NUM = '"Plus Jakarta Sans", ' + BODY;
  const CARVED = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
  const W = 1080;
  const PAD = 64;
  const RIGHT = W - PAD;

  function niceStep(span) {
    const raw = span / 4;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw);
  }

  // 線尾的名字太近時推開：靠在一起的併成一組，整組以原本的平均位置為中心排開
  function spread(items, gap, top, bottom) {
    const groups = [];
    const place = (g) => {
      const half = ((g.list.length - 1) * gap) / 2;
      const mid = g.list.reduce((a, it) => a + it.at, 0) / g.list.length;
      g.first = Math.max(top, Math.min(bottom - half * 2, mid - half));
    };
    items.slice().sort((a, b) => a.at - b.at).forEach((it) => {
      groups.push({ list: [it] });
      place(groups[groups.length - 1]);
      while (groups.length > 1) {
        const [a, b] = groups.slice(-2);
        if (b.first - (a.first + (a.list.length - 1) * gap) >= gap - 0.01) break;
        groups.pop();
        a.list = a.list.concat(b.list);
        place(a);
      }
    });
    return groups.flatMap((g) => g.list.map((it, i) => Object.assign({}, it, { y: g.first + i * gap })));
  }

  // d：{ title, sub, teams:[{name, net, color, wind, values}], notes:[{label, items:[文字], value}],
  //      people:[{name, win, tsumo, deal, taiSum, maxWin, maxStreak}], money }
  async function draw(d) {
    const all = [d.title, d.sub, '東南西北每一把的累計輸贏開始胡自摸放槍平均台單把最多贏連莊', ...d.teams.map((t) => t.name),
      ...d.people.map((p) => p.name), ...d.notes.flatMap((n) => [n.label, n.value, ...n.items])].join('');
    // 字型沒載到就用系統字，不擋住產圖
    await Promise.race([
      Promise.all([`900 96px ${CARVED}`, `900 56px ${BODY}`, `700 32px ${BODY}`, `500 28px ${BODY}`, `800 96px ${NUM}`, `600 24px ${NUM}`]
        .map((f) => document.fonts.load(f, all))).catch(() => {}),
      new Promise((r) => setTimeout(r, 2500)),
    ]);

    let x = document.createElement('canvas').getContext('2d');
    const width = (s, font) => { x.font = font; return x.measureText(s).width; };
    const text = (s, px, py, font, color, align) => {
      x.font = font; x.fillStyle = color; x.textAlign = align || 'left';
      x.fillText(s, px, py);
    };
    // 先縮字，縮到底還放不下才截短
    const fit = (s, weight, size, min, family, max) => {
      let font = `${weight} ${size}px ${family}`;
      while (size > min && width(s, font) > max) { size -= 2; font = `${weight} ${size}px ${family}`; }
      let out = s;
      while (out.length > 1 && width(out, font) > max) out = out.slice(0, out.endsWith('…') ? -2 : -1) + '…';
      return { s: out, font };
    };

    // 只有真的贏錢的第一名才放大；並列就一起放大
    const teams = d.teams.slice().sort((a, b) => b.net - a.net);
    const top = teams[0].net > 0 ? teams[0].net : null;
    const rowH = (t) => (t.net === top ? 196 : 112);
    const feltH = 196 + teams.reduce((a, t) => a + rowH(t), 0) + 36;
    const chartH = 560;

    // 亮點：同一項有好幾個人時，照人名折行
    const noteFont = `700 32px ${BODY}`;
    const noteX = PAD + 196;
    const notes = d.notes.map((n) => {
      const max = RIGHT - width(n.value, `800 36px ${NUM}`) - 32 - noteX;
      const lines = [''];
      n.items.forEach((it, i) => {
        const piece = it + (i < n.items.length - 1 ? '、' : '');
        if (lines[lines.length - 1] && width(lines[lines.length - 1] + piece, noteFont) > max) lines.push('');
        lines[lines.length - 1] += piece;
      });
      return Object.assign({ lines: lines.map((l) => fit(l, 700, 32, 24, BODY, max)) }, n);
    });
    const notesH = notes.reduce((a, n) => a + 24 + n.lines.length * 42, 0) + (notes.length ? 44 : 0);
    const tableH = 60 + d.people.length * 62;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = feltH + chartH + notesH + tableH + 56;
    x = canvas.getContext('2d');
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.lineCap = 'round';
    x.fillStyle = C.paper; x.fillRect(0, 0, W, canvas.height);
    x.fillStyle = C.felt; x.fillRect(0, 0, W, feltH);

    // ---------- 牌桌 ----------
    const title = fit(d.title, 900, 56, 36, BODY, RIGHT - PAD);
    text(title.s, PAD, 84, title.font, C.tile);
    const sub = fit(d.sub, 500, 28, 22, BODY, RIGHT - PAD);
    text(sub.s, PAD, 142, sub.font, C.feltMuted);

    let y = 196;
    teams.forEach((t) => {
      const big = t.net === top;
      const h = rowH(t);
      const cy = y + h / 2;
      const th = big ? 152 : 84;
      const tw = Math.round(th * 0.75);
      const face = (dy, color) => { x.fillStyle = color; x.beginPath(); x.roundRect(PAD, cy - th / 2 + dy, tw, th, th * 0.1); x.fill(); };
      // 一張牌：象牙色的面，底下露出一點綠色的牌背
      face(big ? 9 : 5, C.tileBack);
      face(0, C.tile);
      text(t.wind, PAD + tw / 2, cy + th * 0.02, `900 ${Math.round(th * 0.58)}px ${CARVED}`, t.color, 'center');

      const amt = fit(d.money(t.net), 800, big ? 104 : 52, big ? 68 : 40, NUM, 470);
      text(amt.s, RIGHT, cy + 2, amt.font, t.net < 0 ? C.feltLoss : C.tile, 'right');
      const nameX = PAD + (big ? 146 : 92);
      const name = fit(t.name, big ? 900 : 700, big ? 60 : 38, big ? 34 : 26, BODY, RIGHT - width(amt.s, amt.font) - 28 - nameX);
      text(name.s, nameX, cy, name.font, C.tile);
      y += h;
    });

    // ---------- 走勢 ----------
    y = feltH;
    text('每一把的累計輸贏', PAD, y + 60, `700 32px ${BODY}`, C.ink);
    const last = teams[0].values.length - 1;
    const vals = teams.flatMap((t) => t.values);
    let lo = Math.min(0, ...vals);
    let hi = Math.max(0, ...vals);
    if (hi - lo < 100) { hi += 50; lo -= 50; }
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;
    const ticks = [];
    for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v));
    const axis = `600 24px ${NUM}`;
    const label = `700 28px ${BODY}`;
    const left = PAD + Math.max(...ticks.map((v) => width(d.money(v), axis))) + 18;
    const right = RIGHT - Math.min(270, Math.max(...teams.map((t) => width(t.name, label)))) - 32;
    const t0 = y + 118;
    const b0 = y + chartH - 88;
    const px = (i) => left + (i * (right - left)) / last;
    const py = (v) => t0 + ((hi - v) * (b0 - t0)) / (hi - lo);

    ticks.forEach((v) => {
      x.strokeStyle = v ? C.line : C.zero;
      x.lineWidth = v ? 1.5 : 3;
      x.beginPath(); x.moveTo(left, py(v)); x.lineTo(right, py(v)); x.stroke();
      text(d.money(v), left - 18, py(v), axis, v ? C.muted : C.ink, 'right');
    });
    const every = [1, 2, 5, 10, 20, 50, 100].find((s) => last / s <= 6) || last;
    const marks = [0];
    for (let i = every; i < last && px(last) - px(i) > 120; i += every) marks.push(i);
    marks.push(last);
    marks.forEach((i) => text(i ? `${i} 把` : '開始', px(i), b0 + 38, axis, C.muted, i === last ? 'right' : i ? 'center' : 'left'));

    // 從最後一名畫到第一名，第一名的線最粗、在最上面
    teams.slice().reverse().forEach((t) => {
      x.strokeStyle = t.color;
      x.lineWidth = t.net === top ? 8 : 4.5;
      x.beginPath();
      t.values.forEach((v, i) => (i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))));
      x.stroke();
    });
    spread(teams.map((t) => ({ t, at: py(t.net) })), 38, t0, b0).forEach((it) => {
      if (Math.abs(it.y - it.at) > 4) {
        x.strokeStyle = it.t.color; x.lineWidth = 2;
        x.beginPath(); x.moveTo(right + 7, it.at); x.lineTo(right + 25, it.y); x.stroke();
      }
      const name = fit(it.t.name, 700, 28, 22, BODY, RIGHT - right - 32);
      text(name.s, right + 32, it.y, name.font, it.t.color);
    });
    y += chartH;

    // ---------- 亮點 ----------
    notes.forEach((n) => {
      const cy = y + 33;
      text(n.label, PAD, cy, `500 28px ${BODY}`, C.muted);
      n.lines.forEach((l, i) => text(l.s, noteX, cy + i * 42, l.font, C.ink));
      text(n.value, RIGHT, cy, `800 36px ${NUM}`, C.ink, 'right');
      y += 24 + n.lines.length * 42;
    });
    if (notes.length) y += 44;

    // ---------- 每個人的數據，最多的那一格用顏色標出來 ----------
    const cols = [
      { head: '胡', key: 'win', at: 416 },
      { head: '自摸', key: 'tsumo', at: 516 },
      { head: '放槍', key: 'deal', at: 616, bad: true },
      { head: '平均台', at: 736 },
      { head: '單把最多贏', key: 'maxWin', at: 896 },
      { head: '連莊', key: 'maxStreak', at: RIGHT },
    ];
    cols.forEach((c) => {
      text(c.head, c.at, y + 26, `500 26px ${BODY}`, C.muted, 'right');
      c.most = c.key ? Math.max(0, ...d.people.map((p) => p[c.key])) : 0;
    });
    x.fillStyle = C.zero; x.fillRect(PAD, y + 54, RIGHT - PAD, 2);
    y += 60;
    d.people.forEach((p) => {
      const cy = y + 34;
      const name = fit(p.name, 700, 32, 22, BODY, 290);
      text(name.s, PAD, cy, name.font, C.ink);
      cols.forEach((c) => {
        const v = c.key ? p[c.key] : p.win ? (p.taiSum / p.win).toFixed(1) : 0;
        const isMost = c.key && v && v === c.most;
        text(!v ? '–' : c.key === 'maxWin' ? d.money(v) : String(v), c.at, cy, `${isMost ? 800 : 600} 30px ${NUM}`,
          !v ? C.muted : isMost ? (c.bad ? C.loss : C.gain) : C.ink, 'right');
      });
      y += 62;
    });

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('toBlob');
    return blob;
  }

  root.MJShare = { draw, colors: C.series };
})(this);
