const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../placement.js');
const page = () => ({w:200,h:200,pw:400,ph:400,dark:new Uint8Array(160000),lines:[]});
const item = () => ({x:20,y:40,size:10,lineH:12,lines:['abc']});
const width = t => t.length*5;
const bounds = {x0:10,x1:180,top:15,bottom:100};
test('accepts clear space', () => assert.equal(P.fit(item(),page(),[],width,bounds).y,40));
test('avoids another answer', () => {
  const fit=P.fit(item(),page(),[{x0:20,x1:35,y0:31,y1:42}],width,bounds);
  assert(fit && fit.y>40);
});
test('keeps answer inside the question area', () => {
  assert.equal(P.fit(item(),page(),[{x0:10,x1:180,y0:20,y1:100}],width,bounds),null);
});
test('avoids printed text even when raster is empty', () => {
  const pg=page(); pg.lines=[{parts:[{s:'Soru',x:20,w:30,h:10,yTop:30,yBase:40}]}];
  assert(P.fit(item(),pg,[],width,bounds).y>40);
});
test('recognizes printed blank within a text part', () => {
  const pg=page(); pg.lines=[{parts:[{s:'A ____ B',x:10,w:80,h:10,yTop:30,yBase:40}]}];
  assert.equal(P.printedOverlap(pg,{x0:42,x1:54,y0:31,y1:39}),false);
  assert.equal(P.printedOverlap(pg,{x0:11,x1:18,y0:31,y1:39}),true);
});
test('detects numbered questions', () => {
  const pg=page(); pg.lines=[{text:'1. Soru metni',yTop:10},{text:'Soru 2) Açıkla',yTop:50},{text:'Başlık'}];
  assert.deepEqual(P.numberedQuestions([pg]).map(q=>q.no),['1','2']);
});
test('avoids raster ink', () => {
  const pg=page();
  for(let y=62;y<84;y++)for(let x=40;x<70;x++)pg.dark[y*400+x]=1;
  const fit=P.fit(item(),pg,[],width,bounds);
  assert(fit && fit.y>40);
});
test('groups consecutive writing lines into one answer area', () => {
  const zones = [20, 40, 60].map(y => ({x0:20,x1:180,top:y,bottom:y+15,ruled:true}));
  const result = P.mergeRuled(zones);
  assert.equal(result.length, 1);
  assert.deepEqual(result[0].baselines, [35,55,75]);
});
test('keeps writing areas separated by a printed question', () => {
  const zones = [20, 40].map(y => ({x0:20,x1:180,top:y,bottom:y+15,ruled:true}));
  const result = P.mergeRuled(zones, [{text:'2. Soru',yTop:36,yBase:39}]);
  assert.equal(result.length, 2);
});
test('preserves table cells and separate columns', () => {
  const zones = [
    {x0:20,x1:80,top:20,bottom:35,ruled:true},
    {x0:100,x1:180,top:40,bottom:55,ruled:true},
    {x0:20,x1:80,top:40,bottom:55,ruled:false}
  ];
  assert.equal(P.mergeRuled(zones).length, 3);
});
test('ignores page and grade headings', () => {
  const pg = page(); pg.lines = [{text:'9. sınıf • Çok dersli test',yTop:10},
    {text:'3. Sözcükleri yazınız.',yTop:50}];
  assert.deepEqual(P.numberedQuestions([pg]).map(q => q.no), ['3']);
});
test('resolves the numbered question instead of an unrelated box', () => {
  const pg = page();
  pg.lines = [10,70,130].map((y,i) => ({
    text:(i+1)+'. Soru metni',x0:20,x1:150,yTop:y,yBase:y+10,h:10,id:i+1
  }));
  pg.boxes = [25,85,145].map((y,i) => ({
    id:'K'+(i+1),x0:20,x1:180,top:y,bottom:y+25,ruled:true
  }));
  const area = P.questionArea([pg], '2', 0);
  assert.equal(area.last.id, 2);
  assert.equal(area.zone.id, 'K2');
  assert.equal(area.bottom, 127);
});
test('keeps continuation lines and inline blanks with their question', () => {
  const pg = page();
  pg.lines = [
    {text:'1. Sessiz / ______',x0:20,x1:150,yTop:10,yBase:20,h:10,id:1},
    {text:'2. Uzun soru',x0:20,x1:150,yTop:70,yBase:80,h:10,id:2},
    {text:'devamı',x0:35,x1:120,yTop:82,yBase:92,h:10,id:3}
  ];
  assert.equal(P.questionArea([pg], '1', 0).last.id, 1);
  assert.equal(P.questionArea([pg], '2', 0).last.id, 3);
});
