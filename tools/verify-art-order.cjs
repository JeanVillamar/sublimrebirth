const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {plan,labelText}=require('../src/core/order');
let registry=require('../src/data/moldes-hombre.json');
const report=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
if(report.includeStrip===false)registry={...registry,sizes:registry.sizes.map(s=>({...s,pieces:s.pieces.filter(p=>p.key!=='TIRA')}))};
const expected=plan(fs.readFileSync(path.join(__dirname,'../jugadores.csv'),'utf8'),registry,{...report.config,mode:report.method});
assert.equal(report.documentCount,1);assert.equal(report.pieces.length,expected.pieces.length);assert.equal(report.uniforms,expected.uniforms);
const pt=72/25.4,eps=0.12,seen=new Set;
for(const actual of report.pieces){
 const piece=expected.pieces.find(p=>p.id===actual.id);assert.ok(piece);assert.ok(!seen.has(actual.id));seen.add(actual.id);
 const b=actual.boundsPt,ab=report.artboardsPt[actual.page];assert.equal(actual.talla,piece.talla);assert.equal(actual.key,piece.key);
 if(report.method==='section'){const label=actual.key==='FRENTE'?'FRENTES':actual.key==='ESPALDA'?'ESPALDAS':'MANGAS Y TIRAS';assert.equal(report.pageGroups[actual.page].label,label);}
 assert.ok(Math.abs(b[2]-b[0]-(piece.widthMm*pt-4))<eps,actual.id+' ancho');assert.ok(Math.abs(b[1]-b[3]-((piece.heightMm-piece.labelHeightMm)*pt-4))<eps,actual.id+' alto');
 const margin=report.config.marginMm*pt,gap=report.config.gapMm*pt;
 assert.ok(b[0]>=ab[0]+margin-eps&&b[2]<=ab[2]-margin+eps&&b[1]<=ab[1]-margin+eps&&b[3]>=ab[3]+margin-eps,actual.id+' bordes');
 if(actual.key==='ESPALDA'){assert.equal(actual.nameText,piece.nombre);assert.equal(actual.numberText,piece.numero);}
 for(const other of report.pieces){if(other.id===actual.id||other.page!==actual.page)continue;const a=other.boundsPt;assert.ok(b[2]+gap<=a[0]+eps||a[2]+gap<=b[0]+eps||b[3]>=a[1]+gap-eps||a[3]>=b[1]+gap-eps,actual.id+' separación respecto a '+other.id);}
}
const labels=report.labels||[];
assert.equal(labels.length,report.config.labelsEnabled?expected.pieces.length:0);
const labelIds=new Set;
for(const label of labels){
 assert.ok(!labelIds.has(label.id));labelIds.add(label.id);
 const piece=expected.pieces.find(p=>p.id===label.id),shape=report.pieces.find(p=>p.id===label.id),pos=expected.layout.placements.find(p=>p.id===label.id);
 assert.equal(label.text,labelText(piece));assert.equal(label.fontPt,report.config.labelFontPt);assert.equal(label.page,shape.page);
 const b=label.boundsPt,ab=report.artboardsPt[label.page];
 assert.ok(b[0]>=shape.boundsPt[0]-eps&&b[2]<=shape.boundsPt[2]+eps&&b[1]<shape.boundsPt[3]&&b[3]>=ab[1]-(pos.yMm+piece.heightMm)*pt-eps,label.id+' reserva de etiqueta');
 for(const box of [...report.pieces,...labels]){if(box.id===label.id||box.page!==label.page)continue;const a=box.boundsPt,gap=report.config.gapMm*pt;assert.ok(b[2]+gap<=a[0]+eps||a[2]+gap<=b[0]+eps||b[3]>=a[1]+gap-eps||a[3]>=b[1]+gap-eps,label.id+' etiqueta solapada');}
}
console.log('APROBADO: identidad, cantidades, dimensiones, textos, márgenes y separación del pedido con arte.');
