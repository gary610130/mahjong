// 戰績圖：把一場的結果畫成一張可以傳到群組的圖
// 固定用淺色，不跟著手機的深色模式變；圖上不放房間連結
(function (root) {
  const C = {
    bg: '#ebe6dc', card: '#fbf9f4', felt: '#164a37', feltInk: '#f7f4eb', ink: '#141c18', muted: '#4d5b54',
    line: '#cfc8ba', gain: '#0f693d', loss: '#b82921',
    series: ['#1b5eb8', '#c4450c', '#0b7558', '#8f5800', '#a82366', '#43730d', '#5b3cc4', '#0c6e87'],
  };
  const BODY = '"Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  const NUM = '"Plus Jakarta Sans", ' + BODY;
  const TITLE = '"Noto Serif TC", "Songti TC", "PMingLiU", serif';
  const W = 1080;
  const PAD = 56;

  // d：{ title, sub, teams:[{name, net, color, values}], people:[{name, win, tsumo, deal}], pot, money }
  async function draw(d) {
    const texts = [d.title, d.sub, '麻將帳本胡自摸放槍東錢次', ...d.teams.map((t) => t.name), ...d.people.map((p) => p.name)].join('');
    // 字型沒載到就用系統字，不擋住產圖
    await Promise.race([
      Promise.all([`900 56px ${TITLE}`, `700 40px ${BODY}`, `500 30px ${BODY}`, `800 56px ${NUM}`].map((f) => document.fonts.load(f, texts))).catch(() => {}),
      new Promise((r) => setTimeout(r, 2500)),
    ]);
    const rowH = 104;
    const head = 220;
    const teamsH = d.teams.length * rowH + 24;
    const chartH = d.teams[0] && d.teams[0].values.length > 2 ? 320 : 0;
    const peopleH = 76 + d.people.length * 58 + 20;
    const H = head + 32 + teamsH + (chartH ? 28 + chartH : 0) + 28 + peopleH + (d.pot ? 76 : 0) + 48;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const x = canvas.getContext('2d');
    x.textBaseline = 'middle';
    const text = (s, px, py, font, color, align, max) => {
      x.font = font; x.fillStyle = color; x.textAlign = align || 'left';
      let t = s;
      if (max) while (t.length > 1 && x.measureText(t).width > max) t = t.slice(0, -2) + '…';
      x.fillText(t, px, py);
    };
    const card = (py, h) => { x.fillStyle = C.card; x.beginPath(); x.roundRect(PAD, py, W - PAD * 2, h, 28); x.fill(); };
    const tone = (n) => (n > 0 ? C.gain : n < 0 ? C.loss : C.muted);

    x.fillStyle = C.bg; x.fillRect(0, 0, W, H);
    x.fillStyle = C.felt; x.fillRect(0, 0, W, head);
    text(d.title, PAD, 88, `900 60px ${TITLE}`, C.feltInk, 'left', W - PAD * 2);
    text(d.sub, PAD, 160, `500 32px ${BODY}`, C.feltInk, 'left', W - PAD * 2);

    let y = head + 32;
    card(y, teamsH);
    d.teams.forEach((t, i) => {
      const cy = y + 12 + rowH * i + rowH / 2;
      if (i) { x.fillStyle = C.line; x.fillRect(PAD + 32, cy - rowH / 2, W - PAD * 2 - 64, 2); }
      x.fillStyle = t.color; x.beginPath(); x.arc(PAD + 48, cy, 13, 0, Math.PI * 2); x.fill();
      text(t.name, PAD + 84, cy, `700 42px ${BODY}`, C.ink, 'left', 500);
      text(d.money(t.net), W - PAD - 36, cy, `800 56px ${NUM}`, tone(t.net), 'right');
    });
    y += teamsH;

    if (chartH) {
      y += 28;
      card(y, chartH);
      const all = d.teams.flatMap((t) => t.values);
      const lo = Math.min(0, ...all);
      const hi = Math.max(0, ...all);
      const n = d.teams[0].values.length;
      const px = (i) => PAD + 40 + (i * (W - PAD * 2 - 80)) / (n - 1);
      const py = (v) => y + 36 + ((hi - v) * (chartH - 72)) / (hi - lo || 1);
      x.strokeStyle = C.line; x.lineWidth = 2;
      x.beginPath(); x.moveTo(px(0), py(0)); x.lineTo(px(n - 1), py(0)); x.stroke();
      x.lineWidth = 6; x.lineJoin = 'round'; x.lineCap = 'round';
      d.teams.forEach((t) => {
        x.strokeStyle = t.color; x.beginPath();
        t.values.forEach((v, i) => (i ? x.lineTo(px(i), py(v)) : x.moveTo(px(i), py(v))));
        x.stroke();
      });
      y += chartH;
    }

    y += 28;
    card(y, peopleH);
    const cols = [620, 790, W - PAD - 36];
    ['胡', '自摸', '放槍'].forEach((s, i) => text(s, cols[i], y + 44, `500 30px ${BODY}`, C.muted, 'right'));
    d.people.forEach((p, i) => {
      const cy = y + 76 + 58 * i + 29;
      text(p.name, PAD + 36, cy, `700 34px ${BODY}`, C.ink, 'left', 400);
      [p.win, p.tsumo, p.deal].forEach((v, k) => text(String(v), cols[k], cy, `800 36px ${NUM}`, v ? C.ink : C.muted, 'right'));
    });
    y += peopleH;
    if (d.pot) text(`東錢共 ${d.pot.toLocaleString('en-US')} 元`, W / 2, y + 48, `700 34px ${BODY}`, C.muted, 'center');

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('toBlob');
    return blob;
  }

  root.MJShare = { draw, colors: C.series };
})(this);
