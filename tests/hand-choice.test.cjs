const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const code = html.slice(html.indexOf('async function chooseAnswerHandwriting()'), html.indexOf('function answerEl(',html.indexOf('async function chooseAnswerHandwriting()')));

async function run(answers, missing, collected) {
  const fonts = [], requests = [];
  const hand = {
    canSelect:()=>true, missing:()=>missing, supported:()=>true, ready:()=>true,
    collectMissing:async chars=>{requests.push(chars); if (collected) missing.length=0; return collected;},
    personalImage:()=>({canvas:{}})
  };
  const context = {
    window:{KCHand:hand}, KCHand:hand, DOCS:[{items:[{on:true,kind:'answer',lines:['a'] }]}],
    setAnswerFont:f=>fonts.push(f), personalCharacters:()=> 'a', hasMath:()=>false,
    askHandwriting:async()=>answers.shift(), msg:()=>{}
  };
  vm.runInNewContext(code,context);
  await context.chooseAnswerHandwriting();
  return {fonts,requests};
}
test('declining uses the old font',async()=>assert.deepEqual((await run([false],[],false)).fonts,['caveat']));
test('missing letters are collected before final approval',async()=>{
  const r=await run([true,true],['a'],true);
  assert.deepEqual(r.fonts,['personal']); assert.equal(r.requests.length,1);
});
test('cancelling training or rejecting preview falls back',async()=>{
  assert.deepEqual((await run([true],['a'],false)).fonts,['personal','caveat']);
  assert.deepEqual((await run([true,false],[],true)).fonts,['personal','caveat']);
});
