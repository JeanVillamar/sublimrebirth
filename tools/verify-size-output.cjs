const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const root=path.join(__dirname,'..');
const {plan}=require('../src/core/order');
const registry=require('../src/data/moldes-hombre.json');
const report=JSON.parse(fs.readFileSync(path.join(root,'docs/validacion/pedido-tallas.json'),'utf8'));
const p=plan(fs.readFileSync(path.join(root,'jugadores.csv'),'utf8'),registry,report.config);
const pt=72/25.4,eps=0.04,margin=report.config.marginMm*pt,gap=report.config.gapMm*pt;
assert.equal(report.pieces.length,p.pieces.length);
assert.equal(report.uniforms,p.order.uniforms);
assert.equal(report.pages,p.layout.pageCount);
assert.equal(report.documentCount,1);
assert.equal(report.artboardsPt.length,p.layout.pageCount);
assert.equal(report.reopenedFileVerified,true);
for(let i=0;i<p.pieces.length;i++){
 const actual=report.pieces[i],expected=p.pieces[i],b=actual.boundsPt;
 assert.equal(actual.id,expected.id);
 assert.equal(actual.talla,expected.talla);
 const swap=Math.abs(expected.template.rotation)%180===90;
 const source=expected.template.boundsPt,w=source[2]-source[0],h=source[1]-source[3];
 assert.ok(Math.abs(actual.contourWidthPt-(swap?h:w))<eps);
 assert.ok(Math.abs(actual.contourHeightPt-(swap?w:h))<eps);
 if(expected.key==='ESPALDA'){assert.equal(actual.nameText,expected.nombre);assert.equal(actual.numberText,expected.numero);}
 const ab=report.artboardsPt[actual.page];
 const x=b[0]-ab[0],y=ab[1]-b[1];
 assert.ok(x>=margin-eps&&y>=margin-eps);
 assert.ok(b[2]<=ab[2]-margin+eps&&b[3]>=ab[3]+margin-eps);
 for(let j=0;j<i;j++){
  const other=report.pieces[j];if(other.page!==actual.page)continue;
  const a=other.boundsPt;
  assert.ok(b[2]+gap<=a[0]+eps||a[2]+gap<=b[0]+eps||b[3]>=a[1]+gap-eps||a[3]>=b[1]+gap-eps,actual.id+' demasiado cerca de '+other.id);
 }
}
const result={schemaVersion:1,verified:true,uniforms:report.uniforms,pieces:report.pieces.length,pages:report.pages,checks:['cantidad','correspondencia de tallas','dimensiones originales','textos y ceros iniciales en espaldas','márgenes reales','separación entre bounds reales'],scope:'DOM de Illustrator y contornos sin arte; no certifica confección ni impresión'};
fs.writeFileSync(path.join(root,'docs/validacion/comprobacion-pedido-tallas.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
