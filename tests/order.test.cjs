const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const registry=require('../src/data/moldes-hombre.json');
const {plan}=require('../src/core/order');
const csv=fs.readFileSync('jugadores.csv','utf8');
const config={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,allowRotation:false,maxPages:20};
test('registro: seis tallas, cuatro contornos distintos por talla y geometría Bézier completa',()=>{
 assert.deepEqual(registry.sizes.map(s=>s.size),['XS','S','M','L','XL','XXL']);
 for(const s of registry.sizes){assert.equal(s.pieces.length,4);assert.equal(s.pieces.reduce((n,p)=>n+p.copies,0),5);for(const p of s.pieces){assert.ok(p.nodes.length>=4);for(const n of p.nodes)for(const a of [n.anchor,n.left,n.right])assert.ok(a.every(Number.isFinite));}}
});
test('CSV real: cuatro uniformes, veinte piezas, sin perder nombres ni 07 y sin modificar registro',()=>{
 const before=JSON.stringify(registry),p=plan(csv,registry,config);
 assert.equal(p.order.uniforms,4);assert.equal(p.pieces.length,20);
 assert.equal(p.pieces.filter(p=>p.key==='ESPALDA'&&p.numero==='07').length,1);
 assert.equal(p.pieces.filter(p=>p.key==='MANGA'&&p.talla==='S').length,4);
 assert.equal(p.pieces.filter(p=>p.key==='ESPALDA'&&p.nombre==='ANA MARÍA').length,2);
 assert.equal(JSON.stringify(registry),before);
});
test('tallas sin molde, exceso de lote, área pequeña y nombres multilínea bloquean antes del host',()=>{
 for(const text of ['Ana,7,XXXL,1','Ana,7,M,11','"Ana\nMaría",7,M,1'])assert.throws(()=>plan('nombre,numero,talla,cantidad\n'+text,registry,config));
 assert.throws(()=>plan(csv,registry,{...config,widthMm:100}));
});
test('núcleos ejecutan sin métodos ES5 ni JSON en un contexto equivalente a ExtendScript ES3',()=>{
 const c=vm.createContext({});
 vm.runInContext('Array.prototype.forEach=undefined;Array.prototype.map=undefined;Array.prototype.some=undefined;Array.prototype.reduce=undefined;Array.prototype.indexOf=undefined;String.prototype.trim=undefined;Array.isArray=undefined;Object.create=undefined;JSON=undefined;',c);
 for(const f of ['compat','csv','layout','artboards','order'])vm.runInContext(fs.readFileSync('src/core/'+f+'.js','utf8'),c);
 c.csv=csv;c.registry=registry;c.config=config;
 assert.equal(vm.runInContext('SFOrder.plan(csv,registry,config).pieces.length',c),20);
 vm.runInContext('config.labelsEnabled=true;config.labelFontPt=12;',c);
 assert.equal(vm.runInContext('SFOrder.plan(csv,registry,config).layout.config.labelsEnabled',c),true);
});
