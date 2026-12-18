const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
let chromium;
try { chromium = require('playwright').chromium; } catch {}
const candidates = [process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  chromium?.executablePath()].filter(Boolean);
const executablePath = candidates.find(p => fs.existsSync(p));

test('missing characters are collected five times and saved before continuing', {
  skip: !process.env.RUN_BROWSER_TESTS || !chromium || !executablePath
}, async () => {
  const browser = await chromium.launch({executablePath, headless:true});
  try {
    const page = await browser.newPage({viewport:{width:1100,height:900}});
    await page.setContent('<button id="handBtn">El yazım</button>');
    await page.evaluate(() => {
      window.saved = [];
      window.fetch = async (_, options) => {
        if (options?.method === 'PUT') {
          saved.push(JSON.parse(options.body).data);
          return {ok:true};
        }
        return {ok:true,json:async()=>({data:{v:1,g:{}}})};
      };
    });
    await page.addScriptTag({path:path.resolve(__dirname,'../hand.js')});
    await page.evaluate(() => KCHand.load());
    assert.deepEqual(await page.evaluate(() => KCHand.missing('Ağ 2 + 2 = 4')), ['a','ğ','2','4']);
    await page.evaluate(() => { window.result = null; KCHand.collectMissing(['a','ğ']).then(v=>window.result=v); });
    for (let i=0;i<10;i++) {
      const pad = await page.locator('#hwPad').boundingBox();
      await page.mouse.move(pad.x+pad.width*.4,pad.y+pad.height*.45);
      await page.mouse.down();
      await page.mouse.move(pad.x+pad.width*.5,pad.y+pad.height*.7,{steps:5});
      await page.mouse.up();
      await page.locator('#hwNext').click();
    }
    await page.waitForFunction(() => window.result === true);
    const saved = await page.evaluate(() => window.saved.at(-1));
    assert.equal(saved.g.a.length,5);
    assert.equal(saved.g['ğ'].length,5);
    assert.deepEqual(await page.evaluate(() => KCHand.missing('Ağ')), []);
  } finally { await browser.close(); }
});
