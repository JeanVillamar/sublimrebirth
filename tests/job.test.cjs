const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');const J=require('../src/core/job'),P=require('../panel/preferences');
const job=()=>({format:'SUBLIFLOW_JOB',schemaVersion:1,registry:'hombre-cuello-redondo-v1',registryFingerprint:'1234abcd',csvText:'nombre,numero,talla,cantidad\nPÉREZ,07,M,1',csvName:'jugadores.csv',settings:{...P.defaults(),replacement:{row:2,unit:1,role:'back'}}});
test('pedido conserva CSV, ceros, acentos y configuración sin rutas externas',()=>{
 const data=job();assert.deepEqual(J.decode(JSON.stringify(data)),data);assert.equal(J.decode(JSON.stringify(data)).csvText.includes('07'),true);
 assert.match(J.fingerprint('molde-v1'),/^[0-9a-f]{8}$/);assert.notEqual(J.fingerprint('molde-v1'),J.fingerprint('molde-v2'));
});
test('lector JSON soporta escapes y rechaza código, datos truncados y claves peligrosas',()=>{
 for(const value of [null,true,false,-1.25,1e6,['á','\n','"','\\','🙂'],{x:'a\tb',nested:{a:1}}])assert.deepEqual(J.parse(JSON.stringify(value)),value);
 for(const bad of ['{"a":1};throw 1','{"a":1,}','[1,]','{"a":1,"a":2}','{"__proto__":{}}','{"constructor":1}','{"hasOwnProperty":1}','01','1e999','"\n"','{"x":'])assert.throws(()=>J.parse(bad));
});
test('pedido rechaza esquemas, tamaños y selección incompatibles',()=>{
 for(const patch of [{schemaVersion:2},{registry:'otro'},{csvText:''},{csvText:'x'.repeat(50001)},{settings:{...P.defaults(),mode:['material']}},{settings:{...P.defaults(),replacement:false}},{settings:{...P.defaults(),replacement:{row:2,unit:31,role:'back'}}}])assert.throws(()=>J.validate({...job(),...patch}));
});
test('lector de pedidos funciona sin JSON ni métodos modernos en ES3',()=>{
 const c=vm.createContext({text:JSON.stringify(job())});vm.runInContext('JSON=undefined;Array.prototype.indexOf=undefined;Array.prototype.map=undefined;',c);vm.runInContext(fs.readFileSync('src/core/job.js','utf8'),c);assert.equal(vm.runInContext('SFJob.decode(text).settings.replacement.role',c),'back');
});

test('el esquema 2 conserva el lote del archivo y rechaza índices inválidos',()=>{
 const data={...job(),schemaVersion:2,batch:{index:1,count:3}};
 assert.deepEqual(J.decode(JSON.stringify(data)),data);
 for(const batch of [null,{index:3,count:3},{index:0,count:31},{index:0.5,count:3}])assert.throws(()=>J.validate({...data,batch}));
});
