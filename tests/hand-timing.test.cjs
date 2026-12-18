const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
test('answers request handwriting approval before opening the editor', () => {
  const start = html.indexOf('DOCS = newDocs; CUR = 0;');
  const end = html.indexOf('drawEditor();',start);
  assert.ok(start >= 0 && end > start);
  assert.match(html.slice(start,end),/RUNMODE === "ans"\) await ensureHandwritingApproval\(\)/);
});
test('unchanged answers reuse approval and edited answers ask again',async()=>{
  const start = html.indexOf('let handwritingApproval = null;');
  const end = html.indexOf('function answerEl(',start);
  let calls = 0;
  const ctx = {DOCS:[{name:'test',items:[{kind:'answer',id:'1',on:true,text:'a'}]}],
    chooseAnswerHandwriting:async()=>{calls++;}};
  vm.runInNewContext(html.slice(start,end),ctx);
  await ctx.ensureHandwritingApproval();
  await ctx.ensureHandwritingApproval();
  assert.equal(calls,1);
  ctx.DOCS[0].items[0].text='b';
  await ctx.ensureHandwritingApproval();
  assert.equal(calls,2);
});
