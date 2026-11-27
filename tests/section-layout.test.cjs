const {test}=require('node:test');const assert=require('node:assert/strict');
const {pack}=require('../src/core/layout');const {plan}=require('../src/core/order');const registry=require('../src/data/moldes-hombre.json');const fs=require('node:fs');
const config={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,allowRotation:false,mode:'section',maxPages:20};
test('pedido real: cada mesa contiene una sola categoría y no pierde piezas',()=>{
 const p=plan(fs.readFileSync('jugadores.csv','utf8'),registry,config),byId=new Map(p.pieces.map(x=>[x.id,x]));
 assert.equal(p.layout.pieceCount,20);assert.equal(new Set(p.layout.placements.map(x=>x.id)).size,20);
 const category=k=>k==='FRENTE'?'FRENTES':k==='ESPALDA'?'ESPALDAS':'MANGAS Y TIRAS';
 for(const place of p.layout.placements){const piece=byId.get(place.id);assert.equal(category(piece.key),p.layout.pageGroups[place.page].label);assert.equal(place.widthMm,piece.widthMm);assert.equal(place.heightMm,piece.heightMm);}
 assert.deepEqual([...new Set(p.layout.pageGroups.map(p=>p.label))],['FRENTES','ESPALDAS','MANGAS Y TIRAS']);
});
test('tres mesas cuando caben; desbordamiento, tipos inválidos e IDs repetidos controlados',()=>{
 const pieces=['FRENTE','ESPALDA','MANGA','TIRA'].map((key,i)=>({id:String(i),key,widthMm:100,heightMm:100}));
 assert.equal(pack(pieces,config).pageCount,3);
 assert.throws(()=>pack(pieces,{...config,maxPages:2}),/límite/);
 assert.throws(()=>pack([...pieces,{...pieces[0]}],config),/repetido/);
 assert.throws(()=>pack([{id:'x',key:'DESCONOCIDO',widthMm:100,heightMm:100}],config),/no reconocido/);
 assert.equal(pack(pieces.filter(p=>p.key==='MANGA'),config).pageCount,1);
});
