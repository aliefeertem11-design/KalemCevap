const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');

test('partial profiles use recorded letters and identify missing characters', async () => {
  const context = {
    window: {addEventListener() {}},
    fetch: async () => ({ok:true,json:async()=>({data:{v:1,g:{a:[[[400,400,500,700]]]}}})})
  };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../hand.js'),'utf8'),context);
  const hand = context.window.KCHand;
  await hand.load();
  assert.equal(hand.ready(),true);
  assert.equal(hand.canSelect(),true);
  assert.deepEqual(Array.from(hand.missing('Ağa 2 + 2 = 4')),['ğ','2','4']);
  assert.equal(hand.supported('ğ'),true);
  assert.equal(hand.supported('🙂'),false);
  assert.ok(hand.personalWidth('a',12)>0);
});

test('reset clears only after the server accepts the empty profile', async () => {
  let accept = false, sent;
  const context = {
    window: {addEventListener() {}},
    fetch: async (_, options) => {
      if (options?.method === 'PUT') { sent = JSON.parse(options.body); return {ok:accept}; }
      return {ok:true,json:async()=>({data:{v:1,g:{a:[[[400,400,500,700]]]}}})};
    }
  };
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname,'../hand.js'),'utf8'),context);
  const hand = context.window.KCHand;
  await hand.load();
  assert.equal(await hand.resetProfile(),false);
  assert.equal(hand.ready(),true);
  accept = true;
  assert.equal(await hand.resetProfile(),true);
  assert.deepEqual(sent,{data:{v:1,g:{}}});
  assert.equal(hand.ready(),false);
  assert.deepEqual(Array.from(hand.missing('a')),['a']);
});
