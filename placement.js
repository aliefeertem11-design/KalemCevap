// PDF üzerindeki yazı sınırlarını basılı içerik ve diğer cevaplarla karşılaştırır.
(function(root, factory){
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KCPlacement = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(){
  function rects(item, width){
    return (item.lines || []).map((line, i) => ({
      x0: item.x, x1: item.x + Math.max(1, width(line, item.size)),
      y0: item.y + i*item.lineH - item.size*0.88,
      y1: item.y + i*item.lineH + item.size*0.12
    })).filter((_, i) => String(item.lines[i]).trim());
  }
  function overlaps(a, b, gap = 2){
    return a.x0 < b.x1 + gap && a.x1 > b.x0 - gap &&
      a.y0 < b.y1 + gap && a.y1 > b.y0 - gap;
  }
  function ink(pg, r){
    if (!pg.dark || !pg.pw || !pg.ph) return false;
    const sx = pg.pw / pg.w, sy = pg.ph / pg.h;
    const x0 = Math.max(0, Math.floor(r.x0*sx)), x1 = Math.min(pg.pw-1, Math.ceil(r.x1*sx));
    const y0 = Math.max(0, Math.floor(r.y0*sy)), y1 = Math.min(pg.ph-1, Math.ceil(r.y1*sy));
    // İnce alt çizgileri soru metniyle karıştırmamak için yalnızca metin gövdesi taranır.
    for (let y = y0; y <= y1; y++){
      for (let x = x0; x <= x1; x++){
        if (!pg.dark[y*pg.pw+x]) continue;
        let run = 1;
        for (let yy = y+1; yy <= Math.min(y+2, y1); yy++) if (pg.dark[yy*pg.pw+x]) run++;
        if (run >= 2) return true;
      }
    }
    return false;
  }
  function printedOverlap(pg, r){
    for (const line of pg.lines || []){
      for (const part of line.parts || []){
        const text = String(part.s || "");
        if (!text.trim() || !part.w || !part.h) continue;
        // Alt çizgi ve noktalı boşlukları basılı sözcüklerden ayır.
        const blanks = /_{3,}|\.{4,}|…{2,}/g;
        let start = 0, match;
        const hit = end => {
          if (!text.slice(start, end).trim()) return false;
          const box = {x0:part.x + part.w*start/text.length, x1:part.x + part.w*end/text.length,
            y0:part.yTop, y1:part.yBase};
          return overlaps(r, box, 0.5);
        };
        while ((match = blanks.exec(text))){
          if (hit(match.index)) return true;
          start = match.index + match[0].length;
        }
        if (hit(text.length)) return true;
      }
    }
    return false;
  }
  function fit(item, pg, occupied, width, bounds){
    if (!pg || !item.lines?.length) return null;
    const original = item.y;
    const b = bounds || {x0: 12, x1: pg.w-12, top: 12, bottom: pg.h-12};
    // Aynı soru alanında kal. Önce önerilen konumu, ardından yakın boşlukları dene.
    const offsets = [0];
    for (let dy = 3; dy <= 48; dy += 3) offsets.push(dy);
    for (const dy of offsets){
      const candidate = {...item, y: original + dy};
      const rs = rects(candidate, width);
      if (!rs.length) continue;
      if (rs.some(r => r.x0 < b.x0 || r.x1 > b.x1 || r.y0 < b.top || r.y1 > b.bottom)) continue;
      if (rs.some(r => occupied.some(o => overlaps(r, o)) || printedOverlap(pg, r) || ink(pg, r))) continue;
      return {y: candidate.y, rects: rs};
    }
    return null;
  }
  function questionNumber(text){
    const m = String(text || "").match(/^\s*(?:soru\s*)?(\d{1,3})\s*[).:-]\s+\S/i);
    if (!m || /^\s*\d{1,3}\s*[.):-]\s+(?:sınıf|sinif|sayfa|grade|page|class)\b/i.test(text)) return null;
    return String(parseInt(m[1],10));
  }
  function numberedQuestions(pages){
    const out = [];
    pages.forEach((pg, p) => (pg.lines || []).forEach(l => {
      const no = questionNumber(l.text);
      if (no !== null) out.push({no, page: p, top: l.yTop});
    }));
    return out;
  }
  // Birden fazla yatay cevap çizgisi aynı soruya ait tek bir yazı alanıdır.
  function mergeRuled(zones, lines = []){
    const out = [];
    for (const z of zones.slice().sort((a,b) => a.top-b.top || a.x0-b.x0)){
      if (!z.ruled){ out.push({...z}); continue; }
      const prev = out.findLast(o => o.ruled &&
        Math.abs(o.x0-z.x0) <= 4 && Math.abs(o.x1-z.x1) <= 4 &&
        z.top >= o.bottom-3 && z.top-o.bottom <= 10 &&
        !lines.some(l => l.yTop < z.top && l.yBase > o.bottom &&
          /[\p{L}\p{N}]/u.test(l.text || "")));
      if (prev){ prev.bottom = Math.max(prev.bottom,z.bottom); prev.onLine = z.onLine; prev.baselines.push(z.bottom); }
      else out.push({...z, baselines:[z.bottom]});
    }
    return out.sort((a,b) => a.top-b.top || a.x0-b.x0);
  }
  function questionArea(pages, no, preferredPage){
    const key = String(no ?? "").trim().replace(/[.)]$/, "");
    if (!/^\d{1,3}$/.test(key)) return null;
    const matches = [];
    pages.forEach((pg, page) => (pg.lines || []).forEach(line => {
      if (questionNumber(line.text) === String(parseInt(key,10))) matches.push({page,line});
    }));
    const hit = matches.find(m => m.page === preferredPage) || (matches.length === 1 ? matches[0] : null);
    if (!hit) return null;
    const pg = pages[hit.page], first = hit.line;
    const next = (pg.lines || []).filter(l => l.yTop > first.yBase + 1 &&
      questionNumber(l.text) !== null &&
      l.x0 >= first.x0-40 && l.x0 <= first.x0+80).sort((a,b) => a.yTop-b.yTop)[0];
    const bottom = next ? next.yTop-3 : pg.h-20;
    let last = first;
    for (const l of (pg.lines || []).slice().sort((a,b) => a.yBase-b.yBase)){
      if (l.yBase <= last.yBase+1 || l.yTop >= bottom) continue;
      if (/_{3,}|\.{4,}|…{2,}/.test(last.text || "")) break;
      if (l.yTop-last.yBase > Math.max(last.h,l.h)*0.9 ||
          l.x0 < first.x0-40 || l.x0 > first.x0+200) break;
      last = l;
    }
    const zone = (pg.boxes || []).filter(z => z.ruled &&
      z.top >= last.yBase-2 && z.bottom <= bottom &&
      z.x1-z.x0 > 100 && z.x0 >= first.x0-40 && z.x0 <= first.x0+100)
      .sort((a,b) => a.top-b.top)[0] || null;
    return {page:hit.page, first, last, bottom, zone};
  }
  return {rects, overlaps, ink, printedOverlap, fit, numberedQuestions, mergeRuled, questionArea};
});
