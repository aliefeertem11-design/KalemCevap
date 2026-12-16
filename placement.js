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
  function numberedQuestions(pages){
    const out = [];
    pages.forEach((pg, p) => (pg.lines || []).forEach(l => {
      const m = String(l.text || "").match(/^\s*(?:soru\s*)?(\d{1,3})\s*[).:-]\s+\S/i);
      if (m) out.push({no: String(parseInt(m[1], 10)), page: p, top: l.yTop});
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
  return {rects, overlaps, ink, printedOverlap, fit, numberedQuestions, mergeRuled};
});
