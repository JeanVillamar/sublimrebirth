const {test}=require('node:test');
const assert=require('node:assert/strict');
const {localPath}=require('../panel/paths');
test('rutas CEP: Windows con URI, espacios, Unicode y ruta local',()=>{
 assert.equal(localPath('file:///C:/Users/Jos%C3%A9/Adobe%20CEP/panel/'),'C:/Users/José/Adobe CEP/panel');
 assert.equal(localPath('C:\\Users\\Frank\\panel'),'C:/Users/Frank/panel');
 assert.equal(localPath('file://server/share/panel'),'//server/share/panel');
 assert.equal(localPath('file:///Users/Fran/panel'),'/Users/Fran/panel');
 for(const bad of ['',null,'panel/relativo'])assert.throws(()=>localPath(bad));
});
