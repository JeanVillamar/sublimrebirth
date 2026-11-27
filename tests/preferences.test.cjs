const {test}=require('node:test'),assert=require('node:assert/strict');const P=require('../panel/preferences');
function storage(){const data=new Map;return {getItem:k=>data.has(k)?data.get(k):null,setItem:(k,v)=>data.set(k,v)};}
test('preferencias recuperan solo opciones conocidas, no datos de jugadores ni aprobación',()=>{
 const s=storage();assert.equal(P.read(s).status,'new');const config={...P.defaults(),widthMm:1350.5,gapMm:0,labelsEnabled:true,labelFontPt:12,nombre:'PRIVADO',confirmed:true};assert.equal(P.write(s,config).ok,true);
 const result=P.read(s);assert.equal(result.status,'restored');assert.equal(result.config.widthMm,1350.5);assert.equal(result.config.gapMm,0);assert.equal(result.config.labelFontPt,12);assert.equal(result.config.nombre,undefined);assert.equal(result.config.confirmed,undefined);
});
test('preferencias corruptas o de otra versión usan valores iniciales sin bloquear',()=>{
 for(const value of ['{','null',JSON.stringify({schemaVersion:2,config:P.defaults()}),JSON.stringify({schemaVersion:1,config:{...P.defaults(),widthMm:-1}})])assert.deepEqual(P.read({getItem:()=>value}),{config:P.defaults(),status:'invalid'});
 const s=storage();P.write(s,P.defaults());for(const bad of [{widthMm:0},{heightMm:5001},{marginMm:600},{gapMm:NaN},{mode:'otro'},{labelsEnabled:'true'},{labelFontPt:9}])assert.equal(P.write(s,{...P.defaults(),...bad}).ok,false);assert.deepEqual(P.read(s).config,P.defaults());
});
test('almacenamiento bloqueado o lleno no propaga errores',()=>{
 const denied={getItem(){throw Error('denied');},setItem(){throw Error('quota');}};assert.equal(P.read(denied).status,'unavailable');assert.equal(P.write(denied,P.defaults()).reason,'unavailable');assert.equal(P.read(null).status,'unavailable');assert.equal(P.write(null,P.defaults()).ok,false);
});
