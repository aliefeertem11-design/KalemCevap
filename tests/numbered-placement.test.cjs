const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const P = require('../placement.js');

test('numbered answers use their own lines even when AI supplies wrong K labels', () => {
  const html = fs.readFileSync(require.resolve('../index.html'), 'utf8');
  const source = html.slice(html.indexOf('function makeItem'), html.indexOf('function planChecks'));
  const wrap = (f, text, size, width) => {
    const lines = []; let line = '';
    for (const word of text.split(' ')){
      const next = line ? line+' '+word : word;
      if (line && f.widthOfTextAtSize(next,size)>width){ lines.push(line); line=word; }
      else line=next;
    }
    if (line) lines.push(line);
    return lines;
  };
  const ctx = {KCPlacement:P, uid:()=>Math.random(), safeText:(_,s)=>s, wrap, isPersonal:()=>false};
  vm.createContext(ctx);
  vm.runInContext('let MAX_SIZE=16, MIN_SIZE=10.5;\n'+source, ctx);
  const lines = [20,90,160].map((y,i) => ({
    id:i+1, text:(i+1)+'. Soru', x0:20, x1:100, yTop:y, yBase:y+10, h:10, parts:[]
  }));
  const pg = {w:200,h:250,pw:400,ph:500,dark:new Uint8Array(200000),lines,
    boxes:[{id:'K1',x0:25,x1:180,top:35,bottom:70,ruled:true,baselines:[50,70]},
           {id:'K2',x0:25,x1:180,top:105,bottom:140,ruled:true,baselines:[120,140]},
           {id:'K3',x0:25,x1:180,top:175,bottom:210,ruled:true,baselines:[190,210]}]};
  const font = {widthOfTextAtSize:(s,z)=>s.length*z*0.5};
  const answers = [1,2,3].map(no=>({no:String(no),s:1,kutu:'K1',answer:'Kısa cevap.'}));
  const result = ctx.planAnswers({pages:[pg]}, answers, 'text', font, 1);
  assert.equal(result.length,3);
  for (const item of result){
    const n=Number(item.no);
    assert.equal(item.page,0);
    assert(item.y > lines[n-1].yBase && item.y < lines[n-1].yBase+50);
  }
});
