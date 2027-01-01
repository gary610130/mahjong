// 戰績圖：全幅深墨綠運動戰報（1080px 寬 PNG，不放房間連結與房間碼）
(function (root) {
  const C = {
    bgTop: '#103428',
    bgMid: '#143D2F',
    bgBot: '#0D2920',
    ink: '#FAF7F0',
    muted: '#9FBBAE',
    track: 'rgba(250, 247, 240, 0.08)',
    rule: 'rgba(174, 199, 188, 0.22)',
    grid: 'rgba(174, 199, 188, 0.16)',
    zero: 'rgba(250, 247, 240, 0.58)',
    headRule: 'rgba(250, 247, 240, 0.45)',
    gain: '#FCA5A5', // 跟 App 一樣，贏紅輸綠
    loss: '#6EE7B7',
    // 對外維持與 App 淺色折線圖相同的 8 色槽位；深綠底上對應到同色相高對比亮色
    series: ['#1A5FB4', '#C64616', '#0E7A56', '#9A6008', '#A42862', '#4A7812', '#5D3FC0', '#0E6E84'],
    darkSeries: ['#60A5FA', '#FB923C', '#34D399', '#FBBF24', '#F472B6', '#A3E635', '#A78BFA', '#22D3EE'],
    darkOther: '#94A3B8',
  };

  const BODY = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  const NUM = '"Plus Jakarta Sans", ' + BODY;
  const SERIF = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
  const W = 1080;
  const PAD = 64;
  const RIGHT = W - PAD;

  function toDarkColor(col) {
    const i = C.series.indexOf(col);
    if (i >= 0) return C.darkSeries[i];
    if (col === '#5C6862' || col === '#525e58') return C.darkOther;
    return col || C.darkOther;
  }

  function niceStep(span) {
    const raw = (span || 100) / 4.5;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    return [1, 2, 5, 10].map((m) => m * mag).find((s) => s >= raw) || raw;
  }

  // 線尾名字防重疊：群組質心推開，保證相鄰間距 >= gap 且落在 [top, bottom] 內
  function spread(items, gap, top, bottom) {
    if (!items.length) return [];
    const sorted = items.slice().sort((a, b) => a.at - b.at);
    const maxSpan = Math.max(0, bottom - top);
    const gStep = sorted.length > 1 ? Math.min(gap, maxSpan / (sorted.length - 1)) : gap;
    const groups = [];
    const place = (g) => {
      const half = ((g.list.length - 1) * gStep) / 2;
      const mid = g.list.reduce((a, it) => a + it.at, 0) / g.list.length;
      g.first = Math.max(top, Math.min(bottom - half * 2, mid - half));
    };
    sorted.forEach((it) => {
      groups.push({ list: [it] });
      place(groups[groups.length - 1]);
      while (groups.length > 1) {
        const [a, b] = groups.slice(-2);
        if (b.first - (a.first + (a.list.length - 1) * gStep) >= gStep - 0.01) break;
        groups.pop();
        a.list = a.list.concat(b.list);
        place(a);
      }
    });
    return groups.flatMap((g) => g.list.map((it, i) => ({ ...it, y: g.first + i * gStep })));
  }

  function assignRanks(teams) {
    const out = [];
    teams.forEach((t, i) => {
      const rank = i > 0 && t.net === teams[i - 1].net ? out[i - 1].rank : i + 1;
      out.push({ ...t, rank });
    });
    return out;
  }

  // d：{ title, sub, pot, teams:[{name, net, color, values}],
  //      notes:[{label, value, who, sub, tone}],
  //      people:[{name, win, tsumo, deal, taiSum, maxWin, maxStreak}], money }
  async function draw(d) {
    const money = d.money || ((n) => (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n).toLocaleString('en-US'));
    const teams = assignRanks((d.teams || []).slice().sort((a, b) => b.net - a.net));
    const people = (d.people || []).slice();
    const notes = (d.notes || []).filter((n) => n && n.label && n.value);

    const allText = [
      d.title || '', d.sub || '',
      '麻將帳本本場第一名並列平手四家皆為元東錢共累計輸贏走勢開始把胡自摸放槍平均台單把最高連莊',
      ...teams.map((t) => t.name),
      ...people.map((p) => p.name),
      ...notes.flatMap((n) => [n.label, n.value, n.who || '', n.sub || '']),
    ].join('');

    await Promise.race([
      Promise.all([
        `900 82px ${BODY}`, `700 28px ${BODY}`, `500 22px ${BODY}`,
        `800 144px ${NUM}`, `800 50px ${NUM}`, `600 24px ${NUM}`,
        `700 22px ${SERIF}`,
      ].map((f) => document.fonts.load(f, allText))).catch(() => {}),
      new Promise((r) => setTimeout(r, 2500)),
    ]);

    let x = document.createElement('canvas').getContext('2d');
    const width = (s, font) => { x.font = font; return x.measureText(String(s)).width; };
    const fit = (s, weight, size, min, family, max) => {
      let sz = size;
      let font = `${weight} ${sz}px ${family}`;
      while (sz > min && width(s, font) > max) { sz -= 2; font = `${weight} ${sz}px ${family}`; }
      let out = String(s);
      while (out.length > 1 && width(out, font) > max) out = out.slice(0, out.endsWith('…') ? -2 : -1) + '…';
      return { s: out, font, sz };
    };
    const drawText = (s, px, py, font, color, align) => {
      x.font = font;
      x.fillStyle = color;
      x.textAlign = align || 'left';
      x.fillText(String(s), px, py);
    };

    const topNet = teams.length && teams[0].net > 0 ? teams[0].net : null;
    const winners = topNet !== null ? teams.filter((t) => t.net === topNet) : [];
    const hasChart = teams.length > 0 && teams[0].values && teams[0].values.length >= 2;

    const headH = 128;
    const heroH = 260;
    const barRowH = 74;
    const barsH = teams.length * barRowH + 26;
    const hlH = notes.length ? 222 : 0;
    const chartH = hasChart ? 426 : 0;
    const statsH = people.length ? 54 + people.length * 56 : 0;
    const footerH = 84;
    const H = headH + heroH + barsH + hlH + (chartH ? chartH + 22 : 0) + (statsH ? statsH + 16 : 0) + footerH;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    x = canvas.getContext('2d');
    x.textBaseline = 'middle';
    x.lineJoin = 'round';
    x.lineCap = 'round';

    // 全幅深墨綠海報背景
    const bg = x.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, C.bgTop);
    bg.addColorStop(0.55, C.bgMid);
    bg.addColorStop(1, C.bgBot);
    x.fillStyle = bg;
    x.fillRect(0, 0, W, H);

    // ===== 1. 頂部資訊列 =====
    let potW = 0;
    if (d.pot > 0) {
      const potStr = `東錢共 ${d.pot.toLocaleString('en-US')}`;
      const pf = fit(potStr, 700, 23, 18, BODY, 260);
      potW = width(pf.s, pf.font) + 24;
      drawText(pf.s, RIGHT, 54, pf.font, C.muted, 'right');
    }
    const titleF = fit(d.title || '麻將戰績', 900, 30, 22, BODY, RIGHT - PAD - potW);
    drawText(titleF.s, PAD, 54, titleF.font, C.ink, 'left');
    if (d.sub) {
      const subF = fit(d.sub, 500, 21, 16, BODY, RIGHT - PAD);
      drawText(subF.s, PAD, 90, subF.font, C.muted, 'left');
    }
    x.fillStyle = C.rule;
    x.fillRect(PAD, headH - 6, RIGHT - PAD, 1);

    // ===== 2. 冠軍巨字頭條（含並列第一、全員平手處理）=====
    let y = headH;
    if (winners.length >= 1) {
      const amtStr = money(topNet);
      const amtF = fit(amtStr, 800, winners.length > 1 ? 132 : 144, 72, NUM, 468);
      const amtW = width(amtF.s, amtF.font);
      drawText(amtF.s, RIGHT, y + 136, amtF.font, C.gain, 'right');

      const nameMaxW = Math.max(280, RIGHT - PAD - amtW - 36);
      drawText(winners.length > 1 ? '並列第 1 名' : '本場第一名', PAD, y + 52, `600 22px ${BODY}`, C.gain, 'left');

      if (winners.length === 1) {
        const wName = winners[0].name;
        const single = fit(wName, 900, 80, 44, BODY, nameMaxW);
        if (width(wName, `900 44px ${BODY}`) <= nameMaxW || !wName.includes('／')) {
          drawText(single.s, PAD, y + 144, single.font, C.ink, 'left');
        } else {
          const parts = wName.split('／');
          const l1 = fit(parts[0] + '／', 900, 44, 28, BODY, nameMaxW);
          const l2 = fit(parts.slice(1).join('／'), 900, 44, 28, BODY, nameMaxW);
          drawText(l1.s, PAD, y + 118, l1.font, C.ink, 'left');
          drawText(l2.s, PAD, y + 174, l2.font, C.ink, 'left');
        }
      } else if (winners.length === 2) {
        const joined = `${winners[0].name}、${winners[1].name}`;
        if (width(joined, `900 40px ${BODY}`) <= nameMaxW) {
          const jf = fit(joined, 900, 62, 40, BODY, nameMaxW);
          drawText(jf.s, PAD, y + 144, jf.font, C.ink, 'left');
        } else {
          const l1 = fit(winners[0].name, 900, 42, 26, BODY, nameMaxW);
          const l2 = fit(winners[1].name, 900, 42, 26, BODY, nameMaxW);
          drawText(l1.s, PAD, y + 118, l1.font, C.ink, 'left');
          drawText(l2.s, PAD, y + 172, l2.font, C.ink, 'left');
        }
      } else {
        const label = `${winners[0].name}等 ${winners.length} 隊`;
        const lf = fit(label, 900, 56, 32, BODY, nameMaxW);
        drawText(lf.s, PAD, y + 144, lf.font, C.ink, 'left');
      }
    } else {
      const allZero = teams.every((t) => t.net === 0);
      drawText(allZero ? '本場平手' : '本場結算', PAD, y + 54, `600 22px ${BODY}`, C.muted, 'left');
      drawText(allZero ? '四家平手' : '無人淨贏', PAD, y + 142, `900 62px ${BODY}`, C.ink, 'left');
      const zeroStr = teams.length ? money(teams[0].net) : '0';
      const zf = fit(zeroStr, 800, 120, 72, NUM, 420);
      drawText(zf.s, RIGHT, y + 138, zf.font, C.muted, 'right');
    }
    y += heroH;

    // ===== 3. 四家水平比例條 =====
    const maxAbs = Math.max(100, ...teams.map((t) => Math.abs(t.net)));
    const amtFontBar = `800 32px ${NUM}`;
    const maxAmtBarW = teams.length ? Math.max(...teams.map((t) => width(money(t.net), amtFontBar))) : 100;
    const amtColW = Math.min(220, Math.max(140, maxAmtBarW + 22));
    const nameColW = 296;
    const barTrackL = PAD + 34 + nameColW + 20;
    const barTrackR = RIGHT - amtColW - 14;
    const barTrackW = Math.max(160, barTrackR - barTrackL);

    teams.forEach((t, i) => {
      const ry = y + i * barRowH;
      const cy = ry + barRowH / 2;
      drawText(String(t.rank), PAD, cy, `700 20px ${NUM}`, C.muted, 'left');

      // 姓名：一般單行，超長兩人隊名自動於「／」折兩行不截斷
      const nameX = PAD + 34;
      const weight = t.rank === 1 && topNet !== null ? 900 : 600;
      if (width(t.name, `${weight} 23px ${BODY}`) <= nameColW || !t.name.includes('／')) {
        const nf = fit(t.name, weight, 27, 19, BODY, nameColW);
        drawText(nf.s, nameX, cy, nf.font, C.ink, 'left');
      } else {
        const parts = t.name.split('／');
        const l1 = fit(parts[0] + '／', weight, 21, 16, BODY, nameColW);
        const l2 = fit(parts.slice(1).join('／'), weight, 21, 16, BODY, nameColW);
        drawText(l1.s, nameX, cy - 13, l1.font, C.ink, 'left');
        drawText(l2.s, nameX, cy + 14, l2.font, C.ink, 'left');
      }

      // 比例條
      x.fillStyle = C.track;
      x.fillRect(barTrackL, cy - 8, barTrackW, 16);
      if (t.net !== 0) {
        const bw = Math.max(10, (Math.abs(t.net) / maxAbs) * barTrackW);
        x.fillStyle = t.net > 0 ? C.gain : C.loss;
        x.fillRect(barTrackL, cy - 8, bw, 16);
      }

      // 金額
      const af = fit(money(t.net), 800, 32, 22, NUM, amtColW);
      drawText(af.s, RIGHT, cy + 1, af.font, t.net > 0 ? C.gain : t.net < 0 ? C.loss : C.muted, 'right');
    });
    y += barsH;

    // ===== 4. 亮點純字體大數字列（無資料則整段略過）=====
    if (notes.length) {
      x.fillStyle = C.rule;
      x.fillRect(PAD, y, RIGHT - PAD, 1);
      const cellW = (RIGHT - PAD) / notes.length;
      const toneMap = { gain: C.gain, loss: C.loss, neutral: C.ink };
      notes.forEach((n, idx) => {
        const cx = PAD + idx * cellW;
        const maxW = cellW - 22;
        const lf = fit(n.label, 500, 20, 16, BODY, maxW);
        drawText(lf.s, cx, y + 40, lf.font, C.muted, 'left');

        const bf = fit(n.value, 800, 48, 26, NUM, maxW);
        drawText(bf.s, cx, y + 98, bf.font, toneMap[n.tone] || C.ink, 'left');

        if (n.who) {
          const wf = fit(n.who, 700, 22, 16, BODY, maxW);
          drawText(wf.s, cx, y + 148, wf.font, C.ink, 'left');
        }
        if (n.sub) {
          const sf = fit(n.sub, 500, 18, 15, BODY, maxW);
          drawText(sf.s, cx, y + 178, sf.font, C.muted, 'left');
        }
      });
      y += hlH;
    }

    // ===== 5. 深底累計輸贏走勢圖（無外框切線，重疊線段微幅分軌讓兩端都認得出誰是誰）=====
    if (hasChart) {
      x.fillStyle = C.rule;
      x.fillRect(PAD, y, RIGHT - PAD, 1);
      y += 22;
      drawText('累計輸贏走勢', PAD, y + 26, `700 24px ${BODY}`, C.muted, 'left');

      const last = teams[0].values.length - 1;
      const allVals = teams.flatMap((t) => t.values);
      let lo = Math.min(0, ...allVals);
      let hi = Math.max(0, ...allVals);
      if (hi - lo < 100) { hi += 50; lo -= 50; }
      const step = niceStep(hi - lo);
      lo = Math.floor(lo / step) * step;
      hi = Math.ceil(hi / step) * step;
      const ticks = [];
      for (let v = lo; v <= hi + 1e-9; v += step) ticks.push(Math.round(v));

      const axisFont = `600 21px ${NUM}`;
      const labelFont = `700 22px ${BODY}`;
      const maxAxisW = Math.max(...ticks.map((v) => width(v === 0 ? '0' : money(v), axisFont)));
      const maxNameW = Math.min(238, Math.max(80, ...teams.map((t) => width(t.name, labelFont))));

      const left = PAD + maxAxisW + 18;
      const right = RIGHT - maxNameW - 32;
      const t0 = y + 72;
      const b0 = y + chartH - 54;
      const px = (i) => left + (i * (right - left)) / (last || 1);
      const py = (v) => t0 + ((hi - v) * (b0 - t0)) / (hi - lo || 1);

      // 水平實線格與加粗 0 基準線
      ticks.forEach((v) => {
        const isZero = v === 0;
        x.strokeStyle = isZero ? C.zero : C.grid;
        x.lineWidth = isZero ? 2.2 : 1;
        x.beginPath();
        x.moveTo(left, py(v));
        x.lineTo(right, py(v));
        x.stroke();
        drawText(isZero ? '0' : money(v), left - 14, py(v), isZero ? `800 21px ${NUM}` : axisFont, isZero ? C.ink : C.muted, 'right');
      });

      // X 軸把數刻度（防碰撞）
      const every = [1, 2, 5, 10, 20, 25, 50, 100].find((s) => last / s <= 5) || last;
      const marks = [0];
      for (let i = every; i < last; i += every) {
        if (px(i) - px(0) >= 82 && px(last) - px(i) >= 92) marks.push(i);
      }
      if (last > 0) marks.push(last);
      marks.forEach((i) => {
        const align = i === 0 ? 'left' : i === last ? 'right' : 'center';
        drawText(i === 0 ? '開始' : `${i} 把`, px(i), b0 + 30, axisFont, C.muted, align);
      });

      // 計算每個節點若有兩條以上線段完全重合，給予極小垂直分軌（±2.8px），確保無白邊且兩端都看得見每條線
      const drawOrder = teams.slice().reverse();
      const segOffset = (teamIdx, handIdx) => {
        const cur = drawOrder[teamIdx].values[handIdx];
        const prev = handIdx > 0 ? drawOrder[teamIdx].values[handIdx - 1] : cur;
        const next = handIdx < last ? drawOrder[teamIdx].values[handIdx + 1] : cur;
        const peers = [];
        drawOrder.forEach((ot, oi) => {
          const op = handIdx > 0 ? ot.values[handIdx - 1] : ot.values[handIdx];
          const on = handIdx < last ? ot.values[handIdx + 1] : ot.values[handIdx];
          const samePrev = handIdx > 0 && ot.values[handIdx] === cur && op === prev;
          const sameNext = handIdx < last && ot.values[handIdx] === cur && on === next;
          if (samePrev || sameNext) peers.push(oi);
        });
        if (peers.length <= 1) return 0;
        const pos = peers.indexOf(teamIdx);
        return (pos - (peers.length - 1) / 2) * 3.4;
      };

      const endPointY = new Map();
      drawOrder.forEach((t, ti) => {
        const col = toDarkColor(t.color);
        const isTop = topNet !== null && t.net === topNet;
        x.strokeStyle = col;
        x.lineWidth = isTop ? 5.5 : 3.6;
        x.beginPath();
        t.values.forEach((v, i) => {
          const yy = py(v) + segOffset(ti, i);
          if (i === 0) x.moveTo(px(i), yy); else x.lineTo(px(i), yy);
        });
        x.stroke();

        // 起點重疊或單把場次補小圓點，左端同樣認得出每條線
        const startOff = segOffset(ti, 0);
        if (last === 1 || Math.abs(startOff) > 0.1) {
          x.beginPath();
          x.arc(px(0), py(t.values[0]) + startOff, 3.6, 0, Math.PI * 2);
          x.fillStyle = col;
          x.fill();
        }
        // 線尾圓點
        const ey = py(t.net) + segOffset(ti, last);
        endPointY.set(t, ey);
        x.beginPath();
        x.arc(px(last), ey, isTop ? 5.5 : 4.2, 0, Math.PI * 2);
        x.fillStyle = col;
        x.fill();
      });

      // 線尾防重疊名字＋導引細線
      const labelX = right + 26;
      const availW = RIGHT - labelX;
      spread(teams.map((t) => ({ t, at: endPointY.get(t) ?? py(t.net) })), 34, t0, b0).forEach((it) => {
        const col = toDarkColor(it.t.color);
        if (Math.abs(it.y - it.at) > 3) {
          x.strokeStyle = col;
          x.globalAlpha = 0.6;
          x.lineWidth = 1.6;
          x.beginPath();
          x.moveTo(right + 7, it.at);
          x.lineTo(labelX - 5, it.y);
          x.stroke();
          x.globalAlpha = 1;
        }
        const nf = fit(it.t.name, 700, 22, 17, BODY, availW);
        drawText(nf.s, labelX, it.y, nf.font, col, 'left');
      });

      y += chartH;
    }

    // ===== 6. 個人數據表（無灰底、無斑馬紋，容納 8 人換手與六位數金額）=====
    if (statsH) {
      y += 16;
      const cols = [
        { head: '胡', key: 'win', at: 440, maxW: 66 },
        { head: '自摸', key: 'tsumo', at: 526, maxW: 72 },
        { head: '放槍', key: 'deal', at: 612, maxW: 72, bad: true },
        { head: '平均台', at: 720, maxW: 86 },
        { head: '單把最高', key: 'maxWin', at: 918, maxW: 176 },
        { head: '連莊', key: 'maxStreak', at: RIGHT, maxW: 80 },
      ];
      cols.forEach((c) => {
        drawText(c.head, c.at, y + 18, `500 22px ${BODY}`, C.muted, 'right');
        c.most = c.key ? Math.max(0, ...people.map((p) => p[c.key] || 0)) : 0;
      });
      x.fillStyle = C.headRule;
      x.fillRect(PAD, y + 42, RIGHT - PAD, 1.5);

      let sy = y + 50;
      const nameMaxW = 300;
      people.forEach((p, idx) => {
        const cy = sy + 28;
        if (idx > 0) {
          x.fillStyle = C.rule;
          x.fillRect(PAD, sy, RIGHT - PAD, 1);
        }
        const nf = fit(p.name, 700, 27, 18, BODY, nameMaxW);
        drawText(nf.s, PAD, cy, nf.font, C.ink, 'left');

        cols.forEach((c) => {
          const v = c.key ? (p[c.key] || 0) : (p.win ? (p.taiSum / p.win).toFixed(1) : 0);
          const isMost = Boolean(c.key && v && v === c.most);
          const str = !v ? '–' : c.key === 'maxWin' ? money(v) : String(v);
          const vf = fit(str, isMost ? 800 : 600, 26, 18, NUM, c.maxW);
          const col = !v ? C.muted : isMost ? (c.bad ? C.loss : C.gain) : C.ink;
          drawText(vf.s, c.at, cy, vf.font, col, 'right');
        });
        sy += 56;
      });
      y = sy;
    }

    // 靜默頁尾（絕不放房間連結或房間碼）
    drawText('麻將帳本', W / 2, H - footerH / 2 + 4, `700 20px ${SERIF}`, C.muted, 'center');

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('toBlob');
    return blob;
  }

  root.MJShare = { draw, colors: C.series };
})(this);
