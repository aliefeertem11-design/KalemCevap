const test=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs'), vm=require('node:vm');
const G=require('../graphs.js');
const html=fs.readFileSync(require.resolve('../index.html'),'utf8');
const src=html.slice(html.indexOf('function compileExpr('),html.indexOf('function drawGraph('));
const ctx={KCGraphs:G}; vm.createContext(ctx); vm.runInContext(src,ctx);
test('printed axes and grid spacing are located',()=>{
  const w=240,h=240,dark=new Uint8Array(w*h),lite=new Uint8Array(w*h);
  for(let y=20;y<=220;y++) for(let x=20;x<=220;x++){
    if(x===120 || y===120) dark[y*w+x]=lite[y*w+x]=1;
    else if((x-20)%20===0 && y%3===0 || (y-20)%20===0 && x%3===0) lite[y*w+x]=1;
  }
  const a=G.locate({w,h,pw:w,ph:h,dark,lite},{x:20,y:20,w:200,h:200});
  assert.ok(Math.abs(a.ox-120)<2 && Math.abs(a.oy-120)<2);
  assert.ok(Math.abs(a.sx-20)<2 && Math.abs(a.sy-20)<2);
});
test('piecewise graphs preserve open and closed endpoints without connecting branches',()=>{
  const spec=ctx.graphSpec({xmin:-5,xmax:5,ymin:-5,ymax:5,eksen:false,parcalar:[
    {f:'2',hasta:-2,dahilSon:true},{f:'-1',desde:-2,dahilBas:false}
  ]});
  const ops=ctx.graphOps({x:0,y:0,w:200,h:200,spec},()=>0.5);
  assert.ok(ops.some(o=>o.t==='d' && Math.abs(o.x-60)<0.01 && Math.abs(o.y-60)<0.01));
  assert.ok(ops.some(o=>o.t==='open' && Math.abs(o.x-60)<0.01 && Math.abs(o.y-120)<0.01));
  assert.ok(!ops.some(o=>o.t==='l' && Math.abs(o.y1-o.y2)>1));
});
test('points use calibrated origin and axis projections',()=>{
  const spec=ctx.graphSpec({xmin:-5,xmax:5,ymin:-5,ymax:5,eksen:false,noktalar:[[2,3]],izdusum:true,etiketler:[{x:2,y:3,metin:'A'}]});
  spec.plot={ox:90,oy:110,sx:10,sy:10};
  const ops=ctx.graphOps({x:0,y:0,w:200,h:200,spec},()=>0.5);
  assert.ok(ops.some(o=>o.t==='d' && o.x===110 && o.y===80));
  assert.ok(ops.some(o=>o.t==='s' && o.s==='A'));
});
