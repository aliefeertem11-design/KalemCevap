/* Kalem Cevap: kişisel el yazısı motoru.
   Kullanıcı her karakteri parmağıyla 5 kez yazar. Çizimler hesaba kaydedilir.
   Çalışma kartlarında cevaplar bu el yazısıyla, her seferinde farklı varyantla ve doğal dalgalanmayla çizilir. */
(() => {
  const CHARS = [..."abcçdefgğhıijklmnoöprsştuüvyz", ..."0123456789", ...".,?!:()-", ..."qwx+=/%"];
  const REPS = 5;
  // Kutu çizgileri (kutu yüksekliğine oranla): üst, orta (x-yüksekliği), taban, alt.
  const TOP = 0.2, MID = 0.44, BASE = 0.7, DESC = 0.9;
  const LATER_KEY = "kc-hand-later";

  let profile = null;          // {v:1, g:{ch:[strokes,...]}}  strokes: [[x,y,x,y,...], ...] 0..1000
  let loaded = false, saving = null, dirty = false, revision = 0;
  let guided = null, resetting = false;
  const $ = id => document.getElementById(id);

  /* ---------------- sunucu ---------------- */
  async function load() {
    try {
      const r = await fetch("/api/hand", { credentials: "same-origin" });
      if (r.ok) { const j = await r.json(); profile = j.data && j.data.g ? j.data : { v: 1, g: {} }; }
      else profile = { v: 1, g: {} };
    } catch { profile = profile || { v: 1, g: {} }; }
    loaded = true; revision++; bbCache.clear();
    return profile;
  }
  async function save() {
    if (resetting) return false;
    if (!dirty) return saving || true;
    dirty = false;
    const body = JSON.stringify({ data: profile });
    const previous = saving;
    saving = Promise.resolve(previous).then(() => fetch("/api/hand", { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body }))
      .then(r => { if (!r.ok) dirty = true; return r.ok; }).catch(() => { dirty = true; return false; });
    return saving;
  }
  async function resetProfile() {
    if (resetting || !loaded) return false;
    resetting = true;
    try {
      if (saving) await saving;
      const empty = {v:1, g:{}};
      const r = await fetch("/api/hand", {method:"PUT", credentials:"same-origin",
        headers:{"content-type":"application/json"}, body:JSON.stringify({data:empty})});
      if (!r.ok) return false;
      profile = empty; dirty = false; saving = null; revision++; bbCache.clear();
      return true;
    } catch { return false; }
    finally { resetting = false; }
  }
  const countDone = () => CHARS.reduce((n, c) => n + Math.min(REPS, (profile && profile.g[c] || []).length), 0);
  const total = () => CHARS.length * REPS;
  // A partial profile can be used. Check the characters actually needed by a document.
  const ready = () => !!profile && CHARS.some(c => (profile.g[c] || []).length > 0);
  const drawnSymbols = new Set(["+", "=", "−", "-", "×", "*", "÷", "/", ":", ".", ",", "(", ")", "!", "?", "%", "≤", "≥", "≠", "≈", "π", "√", "∞", "→", "∠", "'", "’", '"', ";", "[", "]"]);
  const missing = texts => [...new Set(Array.from(String(texts).normalize("NFC"))
    .filter(ch => !/\s/u.test(ch) && !glyphFor(ch) && !drawnSymbols.has(ch))
    .map(ch => CHARS.includes(ch) ? ch : ch.toLocaleLowerCase("tr")))];

  /* ---------------- çizim ---------------- */
  const bbCache = new Map();
  function bbox(strokes) {
    let x0 = 1e9, x1 = -1e9;
    for (const s of strokes) for (let i = 0; i < s.length; i += 2) { x0 = Math.min(x0, s[i]); x1 = Math.max(x1, s[i]); }
    if (x0 > x1) { x0 = 450; x1 = 550; }
    return { x0: x0 / 1000, x1: x1 / 1000 };
  }
  function glyphFor(ch) {
    const g = profile && profile.g;
    if (!g) return null;
    if (g[ch] && g[ch].length) return { list: g[ch], scale: 1 };
    const low = ch.toLocaleLowerCase("tr");
    if (low !== ch && g[low] && g[low].length) return { list: g[low], scale: 1.28 };
    return null;
  }
  // Simple pen strokes for punctuation and operators without a recorded sample.
  function symbol(ctx, ch, x, size) {
    const paths = {
      "+":[[.1,-.4,.7,-.4],[.4,-.7,.4,-.1]], "=":[[.1,-.52,.7,-.52],[.1,-.26,.7,-.26]],
      "-":[[.1,-.4,.7,-.4]], "−":[[.1,-.4,.7,-.4]],
      "×":[[.15,-.65,.65,-.15],[.65,-.65,.15,-.15]], "*":[[.15,-.65,.65,-.15],[.65,-.65,.15,-.15]],
      "/":[[.1,.08,.65,-.85]], "÷":[[.1,-.4,.7,-.4],[.39,-.72,.41,-.72],[.39,-.08,.41,-.08]],
      ".":[[.25,-.02,.27,-.02]], ",":[[.28,-.06,.16,.17]], ":":[[.25,-.52,.27,-.52],[.25,-.06,.27,-.06]],
      "(":[[.48,-.85,.25,-.6,.18,-.3,.27,.02,.45,.17]], ")":[[.18,-.85,.4,-.6,.47,-.3,.38,.02,.2,.17]],
      "!":[[.3,-.85,.27,-.23],[.27,-.03,.29,-.03]], "?":[[.12,-.68,.28,-.82,.52,-.77,.6,-.6,.52,-.45,.33,-.32,.32,-.22],[.31,-.03,.33,-.03]],
      "%":[[.1,.05,.65,-.85],[.15,-.65,.22,-.73,.3,-.65,.22,-.57,.15,-.65],[.48,-.12,.55,-.2,.63,-.12,.55,-.04,.48,-.12]],
      "≤":[[.65,-.72,.12,-.43,.65,-.18],[.12,.02,.65,.02]], "≥":[[.12,-.72,.65,-.43,.12,-.18],[.12,.02,.65,.02]],
      "≠":[[.1,-.52,.7,-.52],[.1,-.26,.7,-.26],[.52,-.8,.27,.05]],
      "≈":[[.1,-.52,.27,-.6,.5,-.45,.7,-.53],[.1,-.27,.27,-.35,.5,-.2,.7,-.28]],
      "π":[[.1,-.62,.7,-.65],[.28,-.62,.23,0],[.56,-.63,.53,0]],
      "√":[[.05,-.36,.2,-.4,.32,.05,.53,-.85,.78,-.85]],
      "∞":[[.08,-.4,.2,-.56,.38,-.4,.55,-.24,.7,-.4,.55,-.56,.38,-.4,.2,-.24,.08,-.4]],
      "→":[[.08,-.4,.7,-.4,.5,-.6],[.7,-.4,.5,-.2]], "∠":[[.65,-.75,.12,0,.7,0]],
      "'":[[.3,-.86,.22,-.65]], "’":[[.3,-.86,.22,-.65]], '"':[[.2,-.86,.15,-.65],[.45,-.86,.4,-.65]],
      ";":[[.25,-.52,.27,-.52],[.28,-.06,.16,.17]], "[":[[.45,-.85,.2,-.85,.2,.15,.45,.15]], "]":[[.2,-.85,.45,-.85,.45,.15,.2,.15]]
    };
    if (!paths[ch]) return false;
    ctx.save(); ctx.lineWidth = Math.max(0.8, size*.075); ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.beginPath();
    for (const p of paths[ch]) { ctx.moveTo(x+p[0]*size,p[1]*size); for(let i=2;i<p.length;i+=2) ctx.lineTo(x+p[i]*size,p[i+1]*size); }
    ctx.stroke(); ctx.restore(); return true;
  }
  function strokePath(ctx, s, ox, oy, k, rot, cx, cy) {
    const cos = Math.cos(rot), sin = Math.sin(rot);
    const pt = i => { const x = ox + s[i] / 1000 * k, y = oy + s[i + 1] / 1000 * k; const dx = x - cx, dy = y - cy; return [cx + dx * cos - dy * sin, cy + dx * sin + dy * cos]; };
    if (s.length < 4) { const [x, y] = pt(0); ctx.moveTo(x, y); ctx.lineTo(x + 0.01, y + 0.01); return; }
    let [px, py] = pt(0); ctx.moveTo(px, py);
    for (let i = 2; i < s.length - 2; i += 2) { const [x, y] = pt(i); const [nx, ny] = pt(i + 2); ctx.quadraticCurveTo(x, y, (x + nx) / 2, (y + ny) / 2); }
    const [lx, ly] = pt(s.length - 2); ctx.lineTo(lx, ly);
  }
  const rnd = (a, b) => a + Math.random() * (b - a);

  // Metni yerleştirir: her karakter için rastgele varyant ve doğal sapmalar seçer.
  function layout(text, size, maxW) {
    const k = size / (BASE - TOP);            // kutu biriminden piksele
    const words = String(text || "").replace(/\s+/g, " ").trim().split(" ");
    const lines = [[]]; let x = 0;
    const last = {};
    for (const w of words) {
      const ops = []; let wx = 0;
      for (const ch of w) {
        const gl = glyphFor(ch);
        if (!gl) { const adv = size * (/[\s'"`]/.test(ch) ? 0.3 : 0.6); ops.push({ ch, fallback: true, x: wx, adv, dy: 0 }); wx += adv; continue; }
        let vi = Math.floor(Math.random() * gl.list.length);
        if (gl.list.length > 1 && vi === last[ch]) vi = (vi + 1) % gl.list.length;
        last[ch] = vi;
        const strokes = gl.list[vi];
        let bb = bbCache.get(strokes); if (!bb) { bb = bbox(strokes); bbCache.set(strokes, bb); }
        const sc = gl.scale * rnd(0.94, 1.06);
        const width = (bb.x1 - bb.x0) * k * sc;
        const gap = size * (/[.,:!]/.test(ch) ? 0.06 : 0.1) * rnd(0.7, 1.3);
        ops.push({ ch, strokes, bb, sc, x: wx, rot: rnd(-0.05, 0.05), dy: rnd(-0.035, 0.035) * size });
        wx += width + gap;
      }
      const space = size * rnd(0.38, 0.6);
      if (maxW && x > 0 && x + wx > maxW) { lines.push([]); x = 0; }
      lines[lines.length - 1].push({ x, ops, w: wx });
      x += wx + space;
    }
    return { lines, k, size };
  }

  // Yerleşimi çizer. Satır taban çizgisi hafifçe dalgalanır ve eğilir.
  function draw(ctx, lay, x0, y0, opt = {}) {
    const { size, k } = lay;
    const lh = opt.lineHeight || size * 1.75;
    ctx.save();
    ctx.strokeStyle = opt.color || "#1b2a6b"; ctx.fillStyle = ctx.strokeStyle;
    ctx.lineCap = "round"; ctx.lineJoin = "round";
    lay.lines.forEach((line, li) => {
      const slope = rnd(-0.025, 0.025), phase = rnd(0, 6.28), amp = size * rnd(0.03, 0.08);
      let drift = 0;
      const lx = x0 + rnd(-0.08, 0.08) * size;
      const by = y0 + li * lh;
      for (const word of line) for (const op of word.ops) {
        const gx = lx + word.x + op.x;
        drift = Math.max(-size * 0.12, Math.min(size * 0.12, drift + rnd(-0.02, 0.02) * size));
        const baseY = by + slope * (gx - x0) + Math.sin(gx / (size * 3.2) + phase) * amp + drift;
        if (op.fallback) { ctx.font = `600 ${size * 1.3}px Caveat, cursive`; ctx.fillText(op.ch, gx, baseY + op.dy); continue; }
        const kk = k * op.sc;
        const ox = gx - op.bb.x0 * kk, oy = baseY + op.dy - BASE * kk;
        ctx.lineWidth = Math.max(1, size * rnd(0.07, 0.09));
        ctx.beginPath();
        const cx = gx + (op.bb.x1 - op.bb.x0) * kk / 2, cy = baseY - size / 2;
        for (const s of op.strokes) strokePath(ctx, s, ox, oy, kk, op.rot, cx, cy);
        ctx.stroke();
      }
    });
    ctx.restore();
    return lay.lines.length * lh;
  }

  // Bir metni verilen kutuya sığacak şekilde çizer (gerekirse küçültür).
  function paintBox(ctx, text, x, y, w, h, opt = {}) {
    let size = opt.size || 28, lay;
    for (let i = 0; i < 8; i++) {
      lay = layout(text, size, w);
      if (lay.lines.length * size * 1.75 <= h) break;
      size *= 0.88;
    }
    return draw(ctx, lay, x, y + size * 1.1, { ...opt, lineHeight: size * 1.75 });
  }

  // PDF düzenleyicisi için ölçüm ve çizim aynı karakter geometrisini kullanır.
  function personalLine(text, size, seed = 1, ctx = null) {
    let state = (seed >>> 0) || 1;
    const rand = () => { state ^= state << 13; state ^= state >>> 17; state ^= state << 5; return (state >>> 0) / 4294967296; };
    let x = 0;
    const k = size / (BASE - TOP);
    for (const ch of String(text)) {
      if (ch === " ") { x += size * 0.46; continue; }
      const gl = glyphFor(ch);
      if (!gl) {
        if (ctx && !symbol(ctx, ch, x, size)) { ctx.save(); ctx.font = size + "px sans-serif"; ctx.fillText(ch, x, 0); ctx.restore(); }
        x += size * 0.7;
        continue;
      }
      const strokes = gl.list[Math.floor(rand() * gl.list.length)];
      let bb = bbCache.get(strokes); if (!bb) { bb = bbox(strokes); bbCache.set(strokes, bb); }
      const kk = k * gl.scale;
      // Örnek değişse de satır ölçüsü sabit kalsın.
      const rawWidth = Math.max(size * 0.12, ...gl.list.map(sample => {
        let b = bbCache.get(sample); if (!b) { b = bbox(sample); bbCache.set(sample, b); }
        return (b.x1 - b.x0) * kk;
      }));
      const width = Math.min(size * 0.82, rawWidth);
      if (ctx) {
        ctx.save(); ctx.translate(x, -BASE * kk);
        const stretch = width / rawWidth;
        ctx.scale(stretch, 1); ctx.translate(-bb.x0 * kk, 0);
        ctx.lineWidth = Math.max(1, size * 0.075);
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        ctx.beginPath();
        for (const stroke of strokes) if (stroke.length >= 2) strokePath(ctx, stroke, 0, 0, kk, 0, 0, 0);
        ctx.stroke(); ctx.restore();
      }
      x += width + size * 0.07;
    }
    return x;
  }
  function personalImage(lines, size, lineHeight, color, seed = 1) {
    const pad = size * 0.3, baseline = size * 1.5;
    const width = Math.max(1, ...lines.map((line, i) => personalLine(line, size, seed + i))) + pad * 2;
    const height = baseline + Math.max(0, lines.length - 1) * lineHeight + size * 0.7;
    const canvas = document.createElement("canvas"), scale = Math.min(3, 8192 / Math.max(width, height));
    canvas.width = Math.ceil(width * scale); canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext("2d"); ctx.scale(scale, scale);
    ctx.strokeStyle = color; ctx.fillStyle = color;
    lines.forEach((line, i) => {
      ctx.save(); ctx.translate(pad, baseline + i * lineHeight);
      personalLine(line, size, seed + i, ctx); ctx.restore();
    });
    return {canvas, width, height, pad, baseline};
  }
  /* ---------------- çalışma kartı arka yüzü ---------------- */
  function paintCard(el, text) {
    if (!el) return;
    el.querySelector("canvas.kh")?.remove();
    if (!ready()) { el.classList.remove("hand-on"); return; }
    const W = Math.max(260, el.clientWidth || 520), H = Math.max(180, el.clientHeight || 220), dpr = Math.min(2, window.devicePixelRatio || 1);
    const cv = document.createElement("canvas"); cv.className = "kh"; cv.width = W * dpr; cv.height = H * dpr;
    cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%"; cv.setAttribute("aria-hidden", "true");
    const ctx = cv.getContext("2d"); ctx.scale(dpr, dpr);
    const size = Math.min(34, Math.max(20, W / 18));
    let lay = layout(text, size, W - 48), s = size;
    while (lay.lines.length * s * 1.75 > H - 30 && s > 12) { s *= 0.88; lay = layout(text, s, W - 48); }
    const blockH = lay.lines.length * s * 1.75;
    draw(ctx, lay, 24, (H - blockH) / 2 + s * 1.15, { color: "#1b2a6b", lineHeight: s * 1.75 });
    el.classList.add("hand-on"); el.append(cv);
  }

  /* ---------------- el yazımla kart PDF'i ---------------- */
  async function cardsPdf(cards) {
    const { PDFDocument } = window.PDFLib;
    const doc = await PDFDocument.create();
    const PW = 1240, PH = 1754, M = 60, cols = 2, rows = 4;
    const cw = (PW - M * 2 - 30) / cols, ch = (PH - M * 2 - 30 * (rows - 1)) / rows;
    for (let p = 0; p < cards.length; p += cols * rows) {
      const cv = document.createElement("canvas"); cv.width = PW; cv.height = PH;
      const ctx = cv.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, PW, PH);
      cards.slice(p, p + cols * rows).forEach((c, i) => {
        const x = M + (i % cols) * (cw + 30), y = M + Math.floor(i / cols) * (ch + 30);
        ctx.strokeStyle = "#c9d0d8"; ctx.lineWidth = 2; ctx.setLineDash([10, 8]); ctx.strokeRect(x, y, cw, ch); ctx.setLineDash([]);
        ctx.fillStyle = "#5f6b77"; ctx.font = "600 20px Rubik, sans-serif"; ctx.fillText(String(p + i + 1), x + 18, y + 34);
        ctx.fillStyle = "#141414"; ctx.font = "500 24px Rubik, sans-serif";
        const words = String(c.soru).split(" "); let line = "", ly = y + 70;
        for (const w of words) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > cw - 40 && line) { ctx.fillText(line, x + 20, ly); line = w; ly += 32; } else line = t; }
        ctx.fillText(line, x + 20, ly);
        ctx.strokeStyle = "#e1e6eb"; ctx.beginPath(); ctx.moveTo(x + 20, ly + 22); ctx.lineTo(x + cw - 20, ly + 22); ctx.stroke();
        paintBox(ctx, c.cevap, x + 22, ly + 36, cw - 44, y + ch - ly - 50, { size: 46, color: "#1b2a6b" });
      });
      const jpg = await new Promise(r => cv.toBlob(r, "image/jpeg", 0.9));
      const img = await doc.embedJpg(new Uint8Array(await jpg.arrayBuffer()));
      const page = doc.addPage([595.28, 841.89]); page.drawImage(img, { x: 0, y: 0, width: 595.28, height: 841.89 });
    }
    return await doc.save();
  }

  /* ---------------- yakalama ekranı ---------------- */
  let ui = null, cur = { ci: 0, rep: 0 }, strokes = [], drawing = null, redo = false;
  function nextMissing() {
    for (let i = 0; i < CHARS.length; i++) { const n = (profile.g[CHARS[i]] || []).length; if (n < REPS) return { ci: i, rep: n }; }
    return null;
  }
  function build() {
    const d = document.createElement("div"); d.className = "hw"; d.id = "hw"; d.hidden = true;
    d.setAttribute("role", "dialog"); d.setAttribute("aria-label", "El yazını öğret");
    d.innerHTML = `
      <div class="hw-in">
        <div class="hw-top"><div><b>El yazını öğret</b><span class="hw-sub" id="hwSub"></span></div><button class="x" id="hwClose" aria-label="Kapat">×</button></div>
        <div class="hw-intro" id="hwIntro">
          <div class="hw-demo" aria-hidden="true"><canvas id="hwDemo" width="560" height="120"></canvas></div>
          <h3>El yazını kaydet</h3>
          <p>Her harfi ve rakamı <b>5 kez</b> yazabilirsin. PDF hazırlarken eksik karakterler olursa sistem yalnızca onları ister ve hesabına kaydeder.</p>
          <p class="hw-small">Yaklaşık 10 dakika sürer. Yarıda bırakabilirsin, kaldığın yerden devam edersin.</p>
          <div class="hw-row"><button class="btn primary" id="hwStart">Başla</button><button class="btn" id="hwLater">Sonra</button></div>
        </div>
        <div class="hw-work" id="hwWork" hidden>
          <div class="hw-bar"><div id="hwFill"></div></div>
          <div class="hw-prompt"><span class="hw-ch" id="hwCh">a</span><span class="hw-rep" id="hwRep">1 / 5</span></div>
          <p class="hw-small" id="hwTip">Mavi çizgi taban çizgisi. Harfin gövdesi kesik çizgiye kadar çıksın.</p>
          <div class="hw-pad"><canvas id="hwPad"></canvas></div>
          <div class="hw-row">
            <button class="btn" id="hwUndo">Geri al</button><button class="btn" id="hwClear">Temizle</button>
            <button class="btn primary" id="hwNext">Kaydet ve devam</button>
          </div>
          <div class="hw-grid" id="hwGrid"></div>
        </div>
        <div class="hw-done" id="hwDone" hidden>
          <h3>El yazın hazır</h3>
          <div class="hw-demo"><canvas id="hwPreview" width="560" height="160"></canvas></div>
          <div class="hw-row"><button class="btn" id="hwAgain">Tekrar çiz</button><button class="btn primary" id="hwFinish">Tamam</button></div>
        </div>
        <div class="hw-row"><button type="button" class="btn" id="hwReset">Tüm yazıları sıfırla</button></div>
      </div>`;
    document.body.append(d);
    ui = d;
    $("hwClose").onclick = close; $("hwLater").onclick = () => { try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch {} close(); };
    $("hwStart").onclick = () => { redo = false; startWork(); };
    $("hwFinish").onclick = close;
    $("hwReset").onclick = async () => {
      if (!window.confirm("Hesabındaki tüm kayıtlı el yazıları silinecek. Bu işlem geri alınamaz. Devam edilsin mi?")) return;
      const btn = $("hwReset"); btn.disabled = true;
      const ok = await resetProfile(); btn.disabled = false;
      if (!ok) { window.alert("El yazıları sıfırlanamadı. Lütfen tekrar dene."); return; }
      if (guided) { const done = guided.resolve; guided = null; done(false); }
      strokes = []; drawing = null; redo = false;
      $("hwWork").hidden = true; $("hwDone").hidden = true; $("hwIntro").hidden = false;
      $("hwSub").textContent = ""; demoIntro(); updateBadge();
      document.dispatchEvent(new CustomEvent("kchand"));
      window.alert("Tüm el yazıları sıfırlandı.");
    };
    $("hwAgain").onclick = () => { redo = true; startWork({ ci: 0, rep: 0 }); };
    $("hwClear").onclick = () => { strokes = []; paintPad(); };
    $("hwUndo").onclick = () => { strokes.pop(); paintPad(); };
    $("hwNext").onclick = commit;
    document.addEventListener("keydown", e => { if (!ui.hidden && !$("hwWork").hidden && e.key === "Enter") { e.preventDefault(); commit(); } if (!ui.hidden && e.key === "Escape") close(); });
    const pad = $("hwPad");
    pad.addEventListener("pointerdown", e => { e.preventDefault(); pad.setPointerCapture(e.pointerId); drawing = [ ...toBox(e) ]; strokes.push(drawing); paintPad(); });
    pad.addEventListener("pointermove", e => { if (!drawing) return; const [x, y] = toBox(e); const n = drawing.length; if (Math.hypot(x - drawing[n - 2], y - drawing[n - 1]) > 6) { drawing.push(x, y); paintPad(); } });
    const up = () => { drawing = null; };
    pad.addEventListener("pointerup", up); pad.addEventListener("pointercancel", up);
    new ResizeObserver(() => { sizePad(); paintPad(); }).observe(pad.parentElement);
  }
  function toBox(e) { const r = $("hwPad").getBoundingClientRect(); return [Math.round((e.clientX - r.left) / r.width * 1000), Math.round((e.clientY - r.top) / r.height * 1000)]; }
  function sizePad() { const pad = $("hwPad"), w = pad.parentElement.clientWidth, dpr = Math.min(2, devicePixelRatio || 1); pad.style.height = w + "px"; pad.width = w * dpr; pad.height = w * dpr; }
  function paintPad() {
    const pad = $("hwPad"); if (!pad.width) return;
    const ctx = pad.getContext("2d"), W = pad.width, H = pad.height;
    ctx.clearRect(0, 0, W, H); ctx.fillStyle = "#fffdf8"; ctx.fillRect(0, 0, W, H);
    const line = (y, c, dash) => { ctx.strokeStyle = c; ctx.lineWidth = Math.max(1, W / 400); ctx.setLineDash(dash ? [W / 60, W / 60] : []); ctx.beginPath(); ctx.moveTo(0, y * H); ctx.lineTo(W, y * H); ctx.stroke(); };
    line(TOP, "#e3e7ee", true); line(MID, "#c9d3e3", true); line(BASE, "#5b8def", false); line(DESC, "#e3e7ee", true);
    ctx.setLineDash([]); ctx.strokeStyle = "#16213e"; ctx.lineWidth = W / 55; ctx.lineCap = "round"; ctx.lineJoin = "round";
    for (const s of strokes) { ctx.beginPath(); strokePath(ctx, s, 0, 0, W, 0, 0, 0); ctx.stroke(); }
  }
  function showStep() {
    const c = CHARS[cur.ci];
    $("hwCh").textContent = c; $("hwRep").textContent = (cur.rep + 1) + " / " + REPS;
    $("hwTip").textContent = /[gğjpyç]/.test(c) ? "Kuyruğu mavi çizginin altına insin." : /[bdfhklt]/.test(c) ? "Uzun harf: üstteki kesik çizgiye kadar çık." : /[0-9]/.test(c) ? "Rakamı üst kesik çizgiyle mavi çizgi arasına yaz." : /[.,:!?()\-+=\/%]/.test(c) ? "İşareti normalde nereye yazıyorsan oraya koy." : /[qwx]/.test(c) ? "Az kullanılan harf, ama yaz ki yazın hiç normal fonta dönmesin." : "Harfin gövdesi orta kesik çizgiye kadar çıksın.";
    const done = countDone();
    $("hwFill").style.width = (done / total() * 100) + "%";
    $("hwSub").textContent = done + " / " + total();
    $("hwGrid").innerHTML = "";
    CHARS.forEach((ch, i) => {
      const n = (profile.g[ch] || []).length, b = document.createElement("button");
      b.type = "button"; b.textContent = ch; b.className = "hwc" + (n >= REPS ? " ok" : n ? " part" : "") + (i === cur.ci ? " on" : "");
      b.setAttribute("aria-label", ch + " " + Math.min(n, REPS) + " / " + REPS);
      b.onclick = () => { cur = { ci: i, rep: Math.min(n, REPS - 1) }; strokes = []; paintPad(); showStep(); };
      $("hwGrid").append(b);
    });
  }
  async function commit() {
    if (guided?.busy || resetting) return;
    if (!strokes.length) { $("hwTip").textContent = "Önce kutuya yaz."; return; }
    const c = CHARS[cur.ci];
    const list = profile.g[c] = profile.g[c] || [];
    const clean = strokes.map(s => s.slice(0, 600));
    if (guided) {
      if (cur.rep < list.length) list[cur.rep] = clean; else list.push(clean);
      list.length = Math.min(list.length, REPS);
      dirty = true; revision++; bbCache.clear(); strokes = [];
      if (list.length >= REPS) {
        guided.busy = true;
        const ok = await save();
        if (!guided) return;
        guided.busy = false;
        if (!ok) { $("hwTip").textContent = "Kaydedilemedi. Tekrar kaydetmek için devam et."; cur.rep = REPS - 1; paintPad(); return; }
        guided.index++;
        if (guided.index >= guided.chars.length) { const done = guided.resolve; guided = null; close(); done(true); return; }
        const ci = CHARS.indexOf(guided.chars[guided.index]);
        cur = {ci, rep: (profile.g[CHARS[ci]] || []).length};
      } else cur.rep = list.length;
      paintPad(); showStep(); return;
    }
    if (cur.rep < list.length) list[cur.rep] = clean; else list.push(clean);
    list.length = Math.min(list.length, REPS);
    dirty = true; revision++; bbCache.clear(); strokes = [];
    const n = countDone();
    if (n % 10 === 0) save();
    if (redo) {
      if (cur.rep + 1 < REPS) cur = { ci: cur.ci, rep: cur.rep + 1 };
      else if (cur.ci + 1 < CHARS.length) cur = { ci: cur.ci + 1, rep: 0 };
      else { redo = false; await save(); return finish(); }
    } else {
      const nx = nextMissing();
      if (!nx) { await save(); return finish(); }
      if (cur.rep + 1 < REPS && (profile.g[c] || []).length < REPS) cur = { ci: cur.ci, rep: (profile.g[c] || []).length };
      else cur = nx;
    }
    paintPad(); showStep();
  }
  function demoPreview() {
    const cv = $("hwPreview"), ctx = cv.getContext("2d");
    ctx.fillStyle = "#fffdf8"; ctx.fillRect(0, 0, cv.width, cv.height);
    paintBox(ctx, "fotosentez bitkinin ışıkla besin üretmesidir. 3 + 4 = 7", 16, 8, cv.width - 32, cv.height - 16, { size: 30 });
  }
  function demoIntro() {
    const cv = $("hwDemo"), ctx = cv.getContext("2d");
    ctx.fillStyle = "#fffdf8"; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.strokeStyle = "#5b8def"; ctx.globalAlpha = .5; ctx.beginPath(); ctx.moveTo(20, 84); ctx.lineTo(540, 84); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = "#1b2a6b"; ctx.font = "44px Caveat, cursive";
    let x = 28; for (const ch of "senin yazın") { ctx.save(); ctx.translate(x, 80 + rnd(-3, 3)); ctx.rotate(rnd(-.06, .06)); ctx.fillText(ch, 0, 0); ctx.restore(); x += ctx.measureText(ch).width + rnd(0, 3); }
  }
  function finish() { $("hwWork").hidden = true; $("hwIntro").hidden = true; $("hwDone").hidden = false; demoPreview(); document.dispatchEvent(new CustomEvent("kchand")); }
  function startWork(at) {
    $("hwIntro").hidden = true; $("hwDone").hidden = true; $("hwWork").hidden = false;
    cur = at || nextMissing() || { ci: 0, rep: 0 }; strokes = [];
    requestAnimationFrame(() => { sizePad(); paintPad(); showStep(); });
  }
  async function open(mode) {
    if (!ui) build();
    if (!loaded) await load();
    ui.hidden = false; document.body.classList.add("hw-open");
    const n = countDone();
    if (mode === "work" || (n > 0 && n < total())) startWork();
    else if (n >= total()) { $("hwIntro").hidden = true; $("hwWork").hidden = true; $("hwDone").hidden = false; demoPreview(); $("hwSub").textContent = total() + " / " + total(); }
    else { $("hwWork").hidden = true; $("hwDone").hidden = true; $("hwIntro").hidden = false; $("hwSub").textContent = ""; demoIntro(); }
  }
  function close() {
    if (!ui || resetting) return;
    if (guided) { const done = guided.resolve; guided = null; done(false); }
    redo = false; save(); ui.hidden = true; document.body.classList.remove("hw-open"); updateBadge(); document.dispatchEvent(new CustomEvent("kchand"));
  }

  function updateBadge() {
    const b = $("handBtn"); if (!b || !profile) return;
    const n = countDone(), t = total();
    b.dataset.state = n >= t ? "ok" : n ? "part" : "none";
    b.title = n >= t ? "El yazın hazır" : n + " / " + t + " karakter";
  }

  // Eksik karakterler PDF hazırlanırken istenir.
  async function onLogin() {
    await load(); updateBadge();
  }
  window.addEventListener("beforeunload", () => { if (dirty) navigator.sendBeacon && navigator.sendBeacon("/api/hand", new Blob([JSON.stringify({ data: profile })], { type: "application/json" })); });

  function clear() { profile = null; dirty = false; loaded = false; revision++; bbCache.clear(); }
  async function collectMissing(chars) {
    const list = [...new Set(chars)].filter(ch => CHARS.includes(ch) && !(profile?.g[ch] || []).length);
    if (!list.length) return true;
    await open("work");
    return new Promise(resolve => {
      guided = {chars: list, index: 0, resolve};
      startWork({ci: CHARS.indexOf(list[0]), rep: 0});
    });
  }
  window.KCHand = { onLogin, open, ready, canSelect: () => loaded && !!profile, missing, collectMissing, resetProfile, supported: ch => CHARS.includes(ch), paintCard, cardsPdf, load, clear, revision: () => revision, _layout: layout, _draw: draw, personalWidth: personalLine, personalImage };
})();
