const {test}=require('node:test');
const assert=require('node:assert/strict');
const {pack}=require('../src/core/layout');
const base={widthMm:1000,heightMm:1000,marginMm:10,gapMm:5,allowRotation:false,maxPages:20};
const pieces=[{id:'A',widthMm:300,heightMm:300,row:2,unit:1},{id:'B',widthMm:100,heightMm:100,row:1,unit:1},{id:'C',widthMm:200,heightMm:200,row:1,unit:1},{id:'D',widthMm:100,heightMm:100,row:1,unit:2}];
test('Rápido conserva el orden de entrada',()=>assert.deepEqual(pack(pieces,{...base,mode:'fast'}).placements.map(p=>p.id),['A','B','C','D']));
test('Ahorro de material coloca primero la pieza de mayor área',()=>assert.equal(pack(pieces,{...base,mode:'material'}).placements[0].id,'A'));
test('Ordenado por jugador agrupa filas y unidades',()=>assert.deepEqual(pack(pieces,{...base,mode:'player'}).placements.map(p=>p.id),['B','C','D','A']));
test('método inválido bloquea antes de distribuir',()=>assert.throws(()=>pack(pieces,{...base,mode:'otro'}),/inválido/));
