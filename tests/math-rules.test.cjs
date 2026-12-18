const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.resolve(__dirname,'../index.html'),'utf8');
const code = html.slice(html.indexOf('const LENGTHS ='),html.indexOf('function errText('));
function rules(length) {
  const ctx = {getVal:k=>k === 'len' ? length : 'B1', $:()=>({value:''})};
  vm.runInNewContext(code,ctx);
  return ctx.rules();
}
test('short math prioritizes necessary steps and preserves requested tables',()=>{
  const prompt = rules('kisa');
  assert.match(prompt,/gerekli en az işlem/);
  assert.match(prompt,/Soru tablo, grafik, gerekçe veya işlem basamakları istiyorsa/);
  assert.match(prompt,/kelime hedefini matematiğe uygulama/);
});
test('detailed math still requests reasoning',()=>assert.match(rules('detayli'),/gerekli adımları gerekçeleriyle/i));
