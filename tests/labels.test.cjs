const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs');const {plan,labelText}=require('../src/core/order');
const registry=require('../src/data/moldes-hombre.json'),csv=fs.readFileSync('jugadores.csv','utf8');
const config={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,allowRotation:false,maxPages:20};
test('etiquetas reservan espacio en los cuatro métodos sin cambiar moldes ni cantidades',()=>{
 const original=JSON.stringify(registry);
 for(const mode of ['fast','material','player','section']){
  const off=plan(csv,registry,{...config,mode}),on=plan(csv,registry,{...config,mode,labelsEnabled:true,labelFontPt:10});
  assert.equal(on.pieces.length,20);assert.equal(on.layout.config.labelsEnabled,true);assert.equal(on.layout.config.labelFontPt,10);
  for(const p of on.pieces){const prior=off.pieces.find(n=>n.id===p.id);assert.equal(p.widthMm,prior.widthMm);assert.ok(Math.abs(p.heightMm-p.labelHeightMm-prior.heightMm)<1e-7);assert.ok(p.labelHeightMm>10);}
  for(const p of on.layout.placements)for(const q of on.layout.placements){if(p.id>=q.id||p.page!==q.page)continue;assert.ok(p.xMm+p.widthMm+config.gapMm<=q.xMm+1e-6||q.xMm+q.widthMm+config.gapMm<=p.xMm+1e-6||p.yMm+p.heightMm+config.gapMm<=q.yMm+1e-6||q.yMm+q.heightMm+config.gapMm<=p.yMm+1e-6);}
 }
 assert.equal(JSON.stringify(registry),original);
});
test('identificación conserva acentos, ceros y distingue manga, fila y unidad',()=>{
 const p=plan(csv,registry,config).pieces;
 const back=p.find(p=>p.numero==='07'&&p.key==='ESPALDA');assert.match(labelText(back),/PÉREZ \| #07 \| Talla M/);assert.ok(labelText(back).endsWith('Espalda | '+back.id));
 assert.match(labelText({...back,key:new String('FRENTE')}),/\nFrente \|/);
 for(const copy of [1,2]){const sleeve=p.find(p=>p.key==='MANGA'&&p.copy===copy);assert.match(labelText(sleeve),copy===1?/Manga izquierda/:/Manga derecha/);}
 assert.equal(new Set(p.map(labelText)).size,20);
});
test('área que admite el molde puede rechazarlo con etiqueta; opciones inválidas bloquean',()=>{
 const mini={schemaVersion:1,sizes:[{size:'S',pieces:[{key:'FRENTE',boundsPt:[0,100,100,0],rotation:0,copies:1}]}]};
 const exact={...config,widthMm:100,heightMm:100*25.4/72+4*25.4/72+20};
 assert.equal(plan('nombre,numero,talla,cantidad\nAna,07,S,1',mini,exact).pieces.length,1);
 assert.throws(()=>plan('nombre,numero,talla,cantidad\nAna,07,S,1',mini,{...exact,labelsEnabled:true}));
 for(const bad of [{labelsEnabled:'true'},{labelsEnabled:true,labelFontPt:0},{labelsEnabled:true,labelFontPt:9}])assert.throws(()=>plan(csv,registry,{...config,...bad}));
});
