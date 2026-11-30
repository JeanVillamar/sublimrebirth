const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const L=require('../panel/license.js');

function fakeDom(){
  const ids={};
  const html=fs.readFileSync('panel/index.html','utf8');
  for(const m of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g))ids[m[2]]={tagName:m[1],value:'',textContent:'',className:'',disabled:false,hidden:false};
  return {ids,document:{getElementById:id=>ids[id]}};
}
function fakeClient(init){
  const c={st:init||{state:'not_activated',message:'Este equipo no está activado.'},calls:[],due:false,
    status(){return c.st;},shouldRenew(){return c.due;},
    activate(k,l,cb){c.calls.push(['activate',k,l]);c.pending=cb;},
    renew(cb){c.calls.push(['renew']);c.pending=cb;},
    renewIfDue(f,cb){c.calls.push(['renewIfDue',f]);c.pending=cb;},
    deactivate(cb){c.calls.push(['deactivate']);c.pending=cb;}};
  return c;
}
function mk(client,cfg){
  const d=fakeDom();let shown=0;
  const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('panel/license-ui.js','utf8'),ctx);
  const ui=ctx.SFLicenseUI.create({document:d.document,license:L,client,config:cfg||{apiBase:'https://x.example'},showModule(){shown++;}});
  return {d,ui,client,shown:()=>shown};
}

test('allow() uses the client state and the pure gate; blocked() shows the license view with a Spanish message',()=>{
  const c=fakeClient();const t=mk(c);
  assert.equal(t.ui.allow('status'),true);assert.equal(t.ui.allow('generateOrder'),false);
  const msg=t.ui.blocked();assert.match(msg,/licencia/i);assert.equal(t.shown(),1);
  c.st={state:'valid',message:'ok',until:1};assert.equal(t.ui.allow('generateOrder'),true);
  c.st={state:'valid_offline',message:'ok',until:1};assert.equal(t.ui.allow('generateOrder'),true);
});

test('boot renews asynchronously when activated and renders the result',()=>{
  const c=fakeClient({state:'valid',message:'Licencia activa.',plan:'individual',planName:'Individual',until:1800000000,licenseExpiresAt:1800000000,keyLast4:'PQRS'});
  const t=mk(c);
  assert.deepEqual(c.calls[0],['renewIfDue',true]);
  assert.match(t.d.ids.licStatus.textContent,/Licencia activa/);assert.match(t.d.ids.licStatus.className,/success/);
  assert.match(t.d.ids.licDetail.textContent,/Individual/);assert.match(t.d.ids.licDetail.textContent,/PQRS/);
  c.st={state:'valid_offline',message:'Sin conexión: puedes seguir trabajando hasta X.',until:1800000000,keyLast4:'PQRS'};c.pending({ok:false,code:'service_unavailable'});
  assert.match(t.d.ids.licStatus.className,/warning/);assert.match(t.d.ids.licStatus.textContent,/puedes seguir trabajando/);
});

test('boot does not call the network when not activated',()=>{
  const c=fakeClient();mk(c);assert.deepEqual(c.calls,[]);
});

test('Activar passes key and label, clears the key field on success, blocks double clicks',()=>{
  const c=fakeClient();const t=mk(c);
  t.d.ids.licKey.value=' SUBF-AAAA-BBBB-CCCC-DDDD ';t.d.ids.licLabel.value='Taller';
  t.d.ids.licActivate.onclick();t.d.ids.licActivate.onclick();
  assert.equal(c.calls.filter(x=>x[0]==='activate').length,1);assert.deepEqual(c.calls[0],['activate',' SUBF-AAAA-BBBB-CCCC-DDDD ','Taller']);
  assert.equal(t.d.ids.licActivate.disabled,true);
  c.st={state:'valid',message:'Licencia activa.',until:1};c.pending({ok:true,status:c.st});
  assert.equal(t.d.ids.licKey.value,'');assert.equal(t.d.ids.licActivate.disabled,false);assert.match(t.d.ids.licMessage.textContent,/activada/i);
});

test('Activar failure shows the Spanish error and keeps the typed key',()=>{
  const c=fakeClient();const t=mk(c);t.d.ids.licKey.value='SUBF-X';t.d.ids.licActivate.onclick();
  c.pending({ok:false,code:'device_limit_reached',message:'Se alcanzó el límite de equipos de esta licencia (1).'});
  assert.match(t.d.ids.licMessage.textContent,/límite de equipos/);assert.equal(t.d.ids.licKey.value,'SUBF-X');assert.match(t.d.ids.licMessage.className,/error/);
});

test('Comprobar ahora forces a renew; Desactivar calls deactivate',()=>{
  const c=fakeClient({state:'valid',message:'ok',until:1});const t=mk(c);c.pending({ok:true});
  t.d.ids.licCheck.onclick();assert.deepEqual(c.calls.at(-1),['renew']);c.pending({ok:true});
  t.d.ids.licDeactivate.onclick();assert.deepEqual(c.calls.at(-1),['deactivate']);
  c.st={state:'not_activated',message:'Este equipo no está activado.'};c.pending({ok:true});
  assert.match(t.d.ids.licMessage.textContent,/desactivado/i);
});

test('placeholder tailnet address is reported in the view',()=>{
  const c=fakeClient();const t=mk(c,{apiBase:'https://kuskatech-srv01.TAILNET.ts.net'});
  assert.match(t.d.ids.licConfig.textContent,/license-config\.js/);
  const t2=mk(fakeClient(),{apiBase:'https://real.example'});assert.equal(t2.d.ids.licConfig.textContent,'');
});

test('index.html loads vendor, config, license, ui before app.js and has the CSP connect-src',()=>{
  const html=fs.readFileSync('panel/index.html','utf8');
  const order=['vendor/nacl-fast.min.js','vendor/sha256.min.js','license-config.js','license.js','license-ui.js','app.js'].map(s=>html.indexOf('<script src="'+s+'"'));
  assert.ok(order.every(i=>i>0),String(order));assert.deepEqual([...order].sort((a,b)=>a-b),order);
  const base=/apiBase:\s*'([^']+)'/.exec(fs.readFileSync('panel/license-config.js','utf8'))[1];
  const csp=/connect-src ([^;"']+)/.exec(html);assert.ok(csp);assert.equal(csp[1],base);
  assert.match(html,/default-src 'self'; script-src 'self'/);
});
