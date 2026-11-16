const {test}=require('node:test');
const assert=require('node:assert/strict');
const {arrange}=require('../src/core/artboards');
test('ocho mesas de 1200 mm caben en un solo lienzo sin superposición',()=>{
 const r=arrange(8,1200,1200);
 assert.equal(r.rects.length,8);
 for(let i=0;i<8;i++){
  const b=r.rects[i];assert.equal(b[2]-b[0],1200);assert.equal(b[1]-b[3],1200);
  for(let j=0;j<i;j++){const a=r.rects[j];assert.ok(b[2]+20<=a[0]||a[2]+20<=b[0]||b[3]>=a[1]+20||a[3]>=b[1]+20);}
 }
 const xs=r.rects.flatMap(b=>[b[0],b[2]]),ys=r.rects.flatMap(b=>[b[1],b[3]]);
 assert.ok(Math.max(...xs)-Math.min(...xs)<=5500);
 assert.ok(Math.max(...ys)-Math.min(...ys)<=5500);
});
test('el límite de lienzo se comprueba antes de generar y nunca se escala para caber',()=>{
 assert.throws(()=>arrange(8,1600,3000),/no caben/);
 assert.throws(()=>arrange(1,5600,1200),/no caben/);
 for(const n of [0,101,1.5,NaN])assert.throws(()=>arrange(n,1200,1200));
 assert.equal(arrange(1,1600,3000).rects[0][2]-arrange(1,1600,3000).rects[0][0],1600);
});
