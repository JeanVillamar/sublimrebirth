const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pack}=require('../src/core/layout');
test('el método por jugador no rellena una fila de otro jugador con piezas de un pedido posterior',()=>{
 const pieces=[{id:'a',row:1,unit:1,widthMm:300,heightMm:300},{id:'b',row:1,unit:1,widthMm:300,heightMm:100},{id:'c',row:2,unit:1,widthMm:100,heightMm:100}];
 const p=pack(pieces,{widthMm:1000,heightMm:1000,marginMm:10,gapMm:8,allowRotation:false,mode:'player'});
 const a=p.placements.find(p=>p.id==='a'),c=p.placements.find(p=>p.id==='c');assert.ok(c.yMm>=a.yMm+a.heightMm+8);
 assert.equal(pack(pieces,{widthMm:1000,heightMm:1000,marginMm:10,gapMm:8,allowRotation:false,mode:'fast'}).placements.find(p=>p.id==='c').yMm,10);
});
test('un jugador no regresa a mesas anteriores para colocar sus piezas pequeñas',()=>{
 const pieces=[{id:'a',row:1,unit:1,widthMm:900,heightMm:600},{id:'b',row:2,unit:1,widthMm:900,heightMm:600},{id:'c',row:2,unit:1,widthMm:100,heightMm:50}];
 const p=pack(pieces,{widthMm:1000,heightMm:1000,marginMm:10,gapMm:8,allowRotation:false,mode:'player'});
 assert.equal(p.placements.find(p=>p.id==='b').page,1);assert.equal(p.placements.find(p=>p.id==='c').page,1);
});
