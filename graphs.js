// Basılı koordinat düzlemini bulur ve parçalı fonksiyon aralıklarını doğrular.
(function(root, factory){
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.KCGraphs = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function(){
  function locate(pg, rect){
    if (!pg.dark || !pg.pw || !pg.ph) return null;
    const k = pg.pw/pg.w, pw = pg.pw, ph = pg.ph;
    const x0 = Math.max(0, Math.floor(rect.x*k)), x1 = Math.min(pw-1, Math.ceil((rect.x+rect.w)*k));
    const y0 = Math.max(0, Math.floor(rect.y*k)), y1 = Math.min(ph-1, Math.ceil((rect.y+rect.h)*k));
    const w = x1-x0+1, h = y1-y0+1;
    if (w < 30 || h < 30 || w*h > 4000000) return null;
    const val = (x,y) => pg.dark[y*pw+x] ? 1 : pg.lite && pg.lite[y*pw+x] ? 0.2 : 0;
    function peaks(horizontal){
      const n = horizontal ? h : w, len = horizontal ? w : h;
      const scores = [];
      for (let a=0; a<n; a++){
        let sum=0, run=0, best=0, gap=0, start=0, end=0, runStart=0;
        for (let b=0; b<len; b++){
          const v = horizontal ? val(x0+b,y0+a) : val(x0+a,y0+b);
          sum += v;
          if (v >= 0.8){ if (!run) runStart=b; run += gap+1; gap=0;
            if (run > best){ best=run; start=runStart; end=b; } }
          else if (++gap > 2){ run=0; gap=0; }
        }
        scores.push({a, score:sum/len, best:best/len, start, end});
      }
      const sorted = scores.filter(v => v.best >= 0.38).sort((a,b) => b.score-a.score || b.best-a.best);
      const out=[];
      for (const v of sorted) if (!out.some(q => Math.abs(q.a-v.a) <= 3)) out.push(v);
      return out.slice(0, 40);
    }
    const hs=peaks(true), vs=peaks(false);
    let winner=null;
    for (const a of hs) for (const b of vs){
      if (b.a < a.start-5 || b.a > a.end+5 || a.a < b.start-5 || a.a > b.end+5) continue;
      const cross = (dx,dy) => {
        const xx=x0+b.a+dx, yy=y0+a.a+dy;
        return xx>=0 && xx<pw && yy>=0 && yy<ph && val(xx,yy)>=0.8;
      };
      let arms=0;
      for (const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]){
        let hits=0; for (let d=4; d<=12; d++) if (cross(dx*d,dy*d)) hits++;
        if (hits>=5) arms++;
      }
      if (arms<2) continue;
      const central = 1 - Math.min(1, Math.abs(b.a/w-0.5)+Math.abs(a.a/h-0.5));
      const score = a.score+b.score + arms*0.035 + central*0.025;
      if (!winner || score>winner.score) winner={a,b,score};
    }
    if (!winner || winner.a.best < 0.48 || winner.b.best < 0.48) return null;
    const {a,b}=winner;
    // Noktalı kareli zeminlerde de sütun ve satır yoğunluğundan aralık bul.
    function spacing(horizontal, axis){
      const n=horizontal ? h : w, len=horizontal ? w : h, vals=[];
      for (let i=0;i<n;i++){
        let sum=0;
        for (let j=0;j<len;j++) sum += horizontal ? val(x0+j,y0+i) : val(x0+i,y0+j);
        vals.push(sum);
      }
      const max=Math.max(...vals.filter((_,i)=>Math.abs(i-axis)>5));
      if (!Number.isFinite(max) || max < len*0.025) return null;
      const peaks=[];
      for (let i=1;i<n-1;i++){
        if (Math.abs(i-axis)<=5 || vals[i]<max*0.48) continue;
        if (vals.slice(Math.max(0,i-3),Math.min(n,i+4)).some(v=>v>vals[i])) continue;
        if (!peaks.length || i-peaks[peaks.length-1]>3) peaks.push(i);
      }
      const ds=peaks.map(i=>Math.abs(i-axis)).filter(d=>d>=5).sort((a,b)=>a-b);
      let best=null;
      for (const v of ds) for (let n=1;n<=10;n++){
        const d=v/n;
        if (d<5) continue;
        const errors=ds.map(q => Math.round(q/d)>=1 ? Math.abs(q-Math.round(q/d)*d) : Infinity);
        const hits=errors.filter(e => e<=2.5).length;
        const error=errors.reduce((a,e)=>a+Math.min(e,2.5),0);
        if (!best || hits>best.hits || (hits===best.hits && (error<best.error-0.2 || (Math.abs(error-best.error)<=0.2 && d>best.d)))) best={d,hits,error};
      }
      if (best && best.hits>=3 && best.hits>=ds.length*0.65) return best.d/k;
      return null;
    }
    return {ox:(x0+b.a)/k, oy:(y0+a.a)/k, sx:spacing(false,b.a), sy:spacing(true,a.a)};
  }
  function pieces(raw, compile, xmin, xmax){
    return (Array.isArray(raw) ? raw : []).slice(0, 12).map(p => {
      if (!p || typeof p !== "object") return null;
      const fn=compile(p.f), lo=p.desde == null ? xmin : Number(p.desde), hi=p.hasta == null ? xmax : Number(p.hasta);
      if (!fn || !Number.isFinite(lo) || !Number.isFinite(hi) || lo>hi) return null;
      return {fn, lo, hi, openLo:p.dahilBas !== true, openHi:p.dahilSon !== true};
    }).filter(Boolean);
  }
  return {locate, pieces};
});
