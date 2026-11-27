const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {plan}=require('../src/core/order'),registry=require('../src/data/moldes-hombre.json'),csv=fs.readFileSync('jugadores.csv','utf8');
const config={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,allowRotation:false,maxPages:20,labelsEnabled:true,labelFontPt:12};
test('reposición conserva identidad y medidas y distribuye solo las piezas elegidas',()=>{
 const full=plan(csv,registry,config),target=full.order.rows.at(-1);
 for(const mode of ['fast','material','player','section'])for(const [role,count]of [['all',5],['front',1],['back',1],['sleeves',2],['sleeveLeft',1],['sleeveRight',1],['strip',1]]){
  const p=plan(csv,registry,{...config,mode,replacement:{row:target.row,unit:2,role}});assert.equal(p.uniforms,1);assert.equal(p.order.uniforms,4);assert.equal(p.pieces.length,count);assert.equal(p.layout.placements.length,count);
  for(const piece of p.pieces){assert.equal(piece.row,target.row);assert.equal(piece.unit,2);const original=full.pieces.find(x=>x.id===piece.id);assert.equal(piece.widthMm,original.widthMm);assert.equal(piece.heightMm,original.heightMm);}
 }
});
test('reposición rechaza uniformes inexistentes y piezas no disponibles',()=>{
 for(const replacement of [{row:999,unit:1,role:'back'},{row:2,unit:99,role:'back'},{row:2,unit:0,role:'back'},{row:2,unit:1,role:'otro'}])assert.throws(()=>plan(csv,registry,{...config,replacement}));
 const noStrip=structuredClone(registry);for(const s of noStrip.sizes)s.pieces=s.pieces.filter(p=>p.key!=='TIRA');assert.throws(()=>plan(csv,noStrip,{...config,replacement:{row:2,unit:1,role:'strip'}}));
});
