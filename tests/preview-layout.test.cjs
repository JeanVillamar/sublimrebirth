const {test}=require('node:test');
const assert=require('node:assert/strict');
const {plan}=require('../src/core/preview-layout');
const {arrange}=require('../src/core/artboards');
const registry=require('../src/data/moldes-hombre.json');
const complete=require('../panel/assets/models/ejemplo-camiseta-pantaloneta.json');
test('las seis tallas con pantaloneta encuentran otra distribución sin escalar',()=>{
 const measurements=complete.sizes.map(s=>s.pieces.map(p=>{
  const b=p.boundsPt,pt=25.4/72,w=(b[2]-b[0])*pt,h=(b[1]-b[3])*pt;
  return {role:p.key,widthMm:p.rotation%180===90?h:w,heightMm:p.rotation%180===90?w:h};
 }));
 assert.throws(()=>arrange(6,1900,Math.max(...measurements.map(p=>plan(p).heightMm))),/no caben/);
 const result=require('../src/core/preview-layout').arrange(measurements,{arrange});
 assert.equal(result.boards.rects.length,6);
 assert.equal(result.plans.length,6);
 result.plans.forEach((page,i)=>page.placements.forEach((p,j)=>{
  assert.equal(p.widthMm,measurements[i][j].widthMm);
  assert.equal(p.heightMm,measurements[i][j].heightMm);
 }));
});
function measurements(size){return ['FRENTE','ESPALDA','MANGA','MANGA','TIRA'].map((key,i)=>{const p=size.pieces.find(p=>p.key===key),b=p.boundsPt;let w=(b[2]-b[0])*25.4/72,h=(b[1]-b[3])*25.4/72;if(Math.abs(p.rotation)%180===90)[w,h]=[h,w];return {role:String(i),widthMm:w,heightMm:h};});}
test('las seis tallas caben sin escalar; XL y XXL amplían la altura de mesa',()=>{
 let largest=0;
 for(const size of registry.sizes){const input=measurements(size),before=JSON.stringify(input),result=plan(input);largest=Math.max(largest,result.heightMm);
  if(['XL','XXL'].includes(size.size))assert.ok(result.heightMm>1200);
  assert.equal(JSON.stringify(input),before);
  result.placements.forEach((p,i)=>{assert.equal(p.widthMm,input[i].widthMm);assert.equal(p.heightMm,input[i].heightMm);assert.ok(p.xMm>=30&&p.yMm>=90);assert.ok(p.xMm+p.widthMm<=1870+1e-6);assert.ok(p.yMm+p.heightMm<=result.heightMm-25+1e-6);
   for(let j=0;j<i;j++){const q=result.placements[j];assert.ok(p.xMm>=q.xMm+q.widthMm+25-1e-6||q.xMm>=p.xMm+p.widthMm+25-1e-6||p.yMm>=q.yMm+q.heightMm+25-1e-6||q.yMm>=p.yMm+p.heightMm+25-1e-6);}
  });
 }
 assert.equal(arrange(6,1900,largest).rects.length,6);
});
