const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const L=require('../panel/license.js');
const U=require('../panel/license-ui.js');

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
    probeConnection(cb){c.calls.push(['probeConnection']);c.probePending=cb;},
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


const NOW=1790000000;
const day=86400;
function mk2(client,cfg,extra){
  const d=fakeDom();let shown=0;
  const ctx=vm.createContext({});vm.runInContext(fs.readFileSync('panel/license-ui.js','utf8'),ctx);
  const ui=ctx.SFLicenseUI.create(Object.assign({document:d.document,license:L,client,config:cfg||{apiBase:'https://x.example',appVersion:'0.9.1'},now:()=>NOW,showModule(){shown++;}},extra||{}));
  return {d,ui,client,shown:()=>shown};
}
const VALID={state:'valid',message:'Licencia activa.',plan:'individual',planName:'Individual',until:NOW+3*day,licenseExpiresAt:NOW+20*day,keyLast4:'PQRS',maxDevices:1,lastCheckAt:NOW-300,label:'PC'};

/* ---- pure helpers ---- */
test('formatKey uppercases, strips spaces/dashes and groups as SUBF-XXXX-XXXX-XXXX-XXXX',()=>{
  assert.equal(U.formatKey(''),'');
  assert.equal(U.formatKey('subf'),'SUBF');
  assert.equal(U.formatKey('subfabcd'),'SUBF-ABCD');
  assert.equal(U.formatKey(' subf - abcd efgh-ijkl mnop '),'SUBF-ABCD-EFGH-IJKL-MNOP');
  assert.equal(U.formatKey('SUBFABCDEFGHIJKLMNOPEXTRA'),'SUBF-ABCD-EFGH-IJKL-MNOP');
});
test('validateKey reports missing characters, wrong prefix and validity',()=>{
  assert.deepEqual([U.validateKey('').valid,U.validateKey('').message],[false,'']);
  assert.match(U.validateKey('abcd').message,/empezar por SUBF/);
  assert.match(U.validateKey('x').message,/empezar por SUBF/);
  assert.equal(U.validateKey('su').message,'Faltan 18 caracteres.');
  assert.equal(U.validateKey('SUBF-ABCD-EFGH-IJKL-MNO').message,'Falta 1 carácter.');
  const ok=U.validateKey('subf abcd efgh ijkl mnop');
  assert.equal(ok.valid,true);assert.equal(ok.formatted,'SUBF-ABCD-EFGH-IJKL-MNOP');
});
test('date helpers: long Spanish date, days left, relative time, masked key',()=>{
  assert.equal(U.formatLongDate(new Date(2026,11,15,12).getTime()/1000),'15 de diciembre de 2026');
  assert.equal(U.daysLeft(NOW+3*day-10,NOW),3);assert.equal(U.daysLeft(NOW-5,NOW),0);
  assert.equal(U.relativeTime(NOW-10,NOW),'hace un momento');assert.equal(U.relativeTime(NOW-300,NOW),'hace 5 min');
  assert.equal(U.relativeTime(NOW-2*3600,NOW),'hace 2 h');assert.equal(U.relativeTime(NOW-day,NOW),'hace 1 día');assert.equal(U.relativeTime(NOW-3*day,NOW),'hace 3 días');
  assert.equal(U.relativeTime(0,NOW),'');
  assert.equal(U.maskKey('PQRS'),'SUBF-****-****-****-PQRS');assert.equal(U.maskKey(''),'');
});
test('describe maps every license state to tone, badge, explanation and visible blocks',()=>{
  let v=U.describe(VALID,NOW);
  assert.equal(v.tone,'ok');assert.equal(v.badge,'Activa');assert.equal(v.showStatus,true);assert.equal(v.showActivate,false);assert.equal(v.checkPrimary,false);
  assert.equal(v.remaining,'Quedan 20 días');assert.match(v.expiry,/^Vence el \d+ de \w+ de \d{4}$/);assert.equal(v.devices,'Equipos permitidos: 1');assert.equal(v.checked,'Comprobada hace 5 min');
  v=U.describe(Object.assign({},VALID,{state:'valid_offline'}),NOW);
  assert.equal(v.tone,'warn');assert.match(v.badge,/^Sin conexión/);assert.match(v.explain,/Puedes seguir trabajando hasta .*Conéctate a internet para renovar/);assert.equal(v.checkPrimary,true);
  v=U.describe(Object.assign({},VALID,{state:'service_unavailable'}),NOW);assert.equal(v.tone,'warn');assert.equal(v.badge,'Requiere conexión');
  v=U.describe(Object.assign({},VALID,{state:'clock_rollback'}),NOW);assert.equal(v.tone,'warn');assert.match(v.explain,/fecha y hora de Windows/);
  v=U.describe(Object.assign({},VALID,{state:'expired',reason:'license_expired'}),NOW);assert.equal(v.tone,'bad');assert.equal(v.badge,'Vencida');assert.match(v.explain,/Renueva tu suscripción y pulsa Comprobar ahora/);assert.equal(v.remaining,'');
  v=U.describe(Object.assign({},VALID,{state:'expired',reason:'lease_expired'}),NOW);assert.equal(v.tone,'warn');assert.equal(v.badge,'Requiere conexión');
  v=U.describe({state:'expired',reason:'license_expired',keyLast4:''},NOW);assert.equal(v.badge,'Vencida');assert.equal(v.showActivate,true);assert.equal(v.showCheck,false);assert.equal(v.showDeactivate,false);
  v=U.describe({state:'invalid',reason:'license_suspended',keyLast4:''},NOW);assert.equal(v.badge,'Suspendida');assert.equal(v.tone,'bad');assert.match(v.explain,/soporte/);
  v=U.describe({state:'invalid',reason:'license_revoked',keyLast4:''},NOW);assert.equal(v.badge,'Revocada');
  v=U.describe({state:'invalid',reason:'activation_not_found',keyLast4:''},NOW);assert.equal(v.tone,'bad');assert.equal(v.showActivate,true);
  v=U.describe({state:'not_activated',keyLast4:''},NOW);assert.equal(v.showActivate,true);assert.equal(v.showStatus,false);
});
test('friendlyError gives plain Spanish with one next step',()=>{
  const dl=U.friendlyError({code:'device_limit_reached',maxDevices:1,devices:[{label:'PC taller',device_id:'abc'}],message:'x'});
  assert.match(dl,/límite de equipos/);assert.match(dl,/Desactivar este equipo/);assert.match(dl,/soporte/);assert.match(dl,/PC taller/);
  assert.match(U.friendlyError({code:'invalid_license',message:'x'}),/correo de compra/);
  assert.match(U.friendlyError({code:'stale_timestamp',message:'x'}),/fecha y hora de Windows/);
  assert.match(U.friendlyError({code:'service_unavailable',message:'x'}),/internet/);
  assert.equal(U.friendlyError({code:'zzz',message:'Hola'}),'Hola');
});

/* ---- view behaviour ---- */
test('allow() uses the client state and the pure gate; blocked() shows the license view with a friendly message pointing to Licencia',()=>{
  const c=fakeClient();const t=mk2(c);
  assert.equal(t.ui.allow('status'),true);assert.equal(t.ui.allow('generateOrder'),false);
  const labelActions=['labelDesignStatus','applyLabelDesign'];
  for(const action of labelActions)assert.equal(t.ui.allow(action),false);
  const msg=t.ui.blocked();assert.match(msg,/licencia activa/);assert.match(msg,/pestaña Licencia/);assert.equal(t.shown(),1);
  c.st={state:'valid',message:'ok',until:1};assert.equal(t.ui.allow('generateOrder'),true);
  c.st={state:'valid_offline',message:'ok',until:1};assert.equal(t.ui.allow('generateOrder'),true);
  for(const action of labelActions)assert.equal(t.ui.allow(action),true);
});
test('not activated: shows the welcome card, hides status, Activar disabled until the key is valid',()=>{
  const t=mk2(fakeClient());const i=t.d.ids;
  assert.equal(i.licActivateCard.hidden,false);assert.equal(i.licStatusCard.hidden,true);assert.equal(i.licActivate.disabled,true);
  i.licKey.value='subf abcd';i.licKey.oninput();
  assert.equal(i.licKey.value,'SUBF-ABCD');assert.match(i.licKeyHint.textContent,/Faltan 12 caracteres/);assert.equal(i.licActivate.disabled,true);
  i.licKey.value='abcd';i.licKey.oninput();assert.match(i.licKeyHint.textContent,/empezar por SUBF/);
  i.licKey.value='subf-abcd-efgh-ijkl-mnop';i.licKey.oninput();
  assert.equal(i.licActivate.disabled,false);assert.match(i.licKeyHint.textContent,/lista/i);
});
test('boot renews asynchronously when activated and renders the status card',()=>{
  const c=fakeClient(VALID);const t=mk2(c);const i=t.d.ids;
  assert.deepEqual(c.calls[0],['renewIfDue',true]);
  assert.equal(i.licStatusCard.hidden,false);assert.equal(i.licActivateCard.hidden,true);
  assert.equal(i.licBadgeText.textContent,'Activa');assert.match(i.licBadge.className,/lic-ok/);
  assert.equal(i.licPlan.textContent,'Individual');assert.match(i.licExpiry.textContent,/^Vence el/);assert.equal(i.licRemaining.textContent,'Quedan 20 días');
  assert.match(i.licSupportText.textContent,/SUBF-\*\*\*\*-\*\*\*\*-\*\*\*\*-PQRS/);assert.doesNotMatch(i.licSupportText.textContent,/SUBF-[A-Z0-9]{4}-/);
  c.st=Object.assign({},VALID,{state:'valid_offline'});c.pending({ok:false,code:'service_unavailable'});
  assert.match(i.licBadge.className,/lic-warn/);assert.match(i.licExplain.textContent,/Puedes seguir trabajando/);
});
test('boot does not call the network when not activated',()=>{const c=fakeClient();mk2(c);assert.deepEqual(c.calls,[]);});
test('Activar sends the normalized key and label, shows busy text, clears the key on success, blocks double clicks',()=>{
  const c=fakeClient();const t=mk2(c);const i=t.d.ids;
  i.licKey.value=' subf-aaaa-bbbb-cccc-dddd ';i.licKey.oninput();i.licLabel.value='Taller';
  i.licActivate.onclick();i.licActivate.onclick();
  assert.equal(c.calls.filter(x=>x[0]==='activate').length,1);assert.deepEqual(c.calls[0],['activate','SUBF-AAAA-BBBB-CCCC-DDDD','Taller']);
  assert.equal(i.licActivate.disabled,true);assert.equal(i.licActivate.textContent,'Activando…');
  c.st=VALID;c.pending({ok:true,status:c.st});
  assert.equal(i.licKey.value,'');assert.equal(i.licActivate.textContent,'Activar licencia');assert.match(i.licMessage.textContent,/activada/i);assert.equal(i.licStatusCard.hidden,false);
});
test('Activar with an incomplete key does nothing; Enter in the key field activates only when valid',()=>{
  const c=fakeClient();const t=mk2(c);const i=t.d.ids;
  i.licKey.value='SUBF-X';i.licKey.oninput();i.licActivate.onclick();assert.deepEqual(c.calls,[]);
  let prevented=0;i.licKey.onkeydown({keyCode:13,preventDefault(){prevented++;}});assert.deepEqual(c.calls,[]);
  i.licKey.value='subf-aaaa-bbbb-cccc-dddd';i.licKey.oninput();i.licKey.onkeydown({keyCode:13,preventDefault(){prevented++;}});
  assert.equal(c.calls.length,1);assert.equal(c.calls[0][0],'activate');
});
test('Activar failure shows a friendly error with the next step and keeps the typed key',()=>{
  const c=fakeClient();const t=mk2(c);const i=t.d.ids;i.licKey.value='subf-aaaa-bbbb-cccc-dddd';i.licKey.oninput();i.licActivate.onclick();
  c.pending({ok:false,code:'device_limit_reached',maxDevices:1,devices:[{label:'PC taller',device_id:'a'}],message:'x'});
  assert.match(i.licMessage.textContent,/límite de equipos/);assert.equal(i.licKey.value,'SUBF-AAAA-BBBB-CCCC-DDDD');assert.match(i.licMessage.className,/error/);
  assert.equal(i.licActivate.disabled,false);assert.match(i.licSupportText.textContent,/device_limit_reached/);
});
test('Probar conexión is manual, sends no field values and shows a safe GET-only result',()=>{
  const c=fakeClient();const t=mk2(c);const i=t.d.ids;
  assert.deepEqual(c.calls,[]);
  assert.equal(i.licConnectionResult.textContent,'');
  i.licKey.value='SUBF-AAAA-BBBB-CCCC-DDDD';i.licKey.oninput();i.licLabel.value='Taller';
  for(const [out,text] of [
    [{status:200},'Conexión: HTTP 200 (solo GET; no comprueba la activación).'],
    [{status:403},'Conexión: HTTP 403.'],
    [{status:502},'Conexión: HTTP 502.'],
    [{reason:'network'},'Conexión: sin respuesta legible.'],
    [{reason:'timeout'},'Conexión: tiempo de espera agotado.']
  ]){
    const before=c.calls.length;
    i.licProbe.onclick();i.licProbe.onclick();
    assert.deepEqual(c.calls.slice(before),[['probeConnection']]);
    assert.equal(i.licProbe.disabled,true);
    assert.equal(i.licConnectionResult.textContent,'Probando conexión…');
    c.probePending({...out,body:'private response',message:'raw error text'});
    assert.equal(i.licProbe.disabled,false);
    assert.equal(i.licConnectionResult.textContent,text);
    assert.equal(i.licMessage.textContent,'');
    assert.equal(i.licKey.value,'SUBF-AAAA-BBBB-CCCC-DDDD');
    assert.equal(i.licLabel.value,'Taller');
  }
});

test('Activar keeps its message and shows only safe POST transport data alongside a successful GET',()=>{
  const c=fakeClient();const t=mk2(c);const i=t.d.ids;
  i.licKey.value='SUBF-AAAA-BBBB-CCCC-DDDD';i.licKey.oninput();
  for(const [transport,text] of [
    [{status:502},'Activación (POST): HTTP 502.'],
    [{reason:'network'},'Activación (POST): sin respuesta legible.'],
    [{reason:'timeout'},'Activación (POST): tiempo de espera agotado.'],
    [{status:'403 con datos',reason:'raw error text'},'']
  ]){
    i.licActivate.onclick();
    assert.equal(i.licActivationTransport.textContent,'');
    c.pending({ok:false,code:'service_unavailable',transport:{...transport,body:'private response'}});
    assert.equal(i.licMessage.textContent,'No hay conexión con el servicio de licencias. Revisa tu conexión a internet e inténtalo de nuevo.');
    assert.equal(i.licActivationTransport.textContent,text);
    assert.equal(i.licKey.value,'SUBF-AAAA-BBBB-CCCC-DDDD');
    i.licProbe.onclick();c.probePending({status:200});
    assert.equal(i.licConnectionResult.textContent,'Conexión: HTTP 200 (solo GET; no comprueba la activación).');
    assert.equal(i.licActivationTransport.textContent,text);
  }
  i.licActivate.onclick();c.pending({ok:false,code:'service_unavailable',transport:{status:403}});
  i.licActivate.onclick();assert.equal(i.licActivationTransport.textContent,'');
  c.st=VALID;c.pending({ok:true,status:c.st});
  assert.equal(i.licActivationTransport.textContent,'');
  assert.equal(i.licKey.value,'');
});

test('Comprobar ahora shows busy text and forces a renew',()=>{
  const c=fakeClient(VALID);const t=mk2(c);const i=t.d.ids;c.pending({ok:true});
  i.licCheck.onclick();assert.deepEqual(c.calls.at(-1),['renew']);assert.equal(i.licCheck.textContent,'Comprobando…');assert.equal(i.licCheck.disabled,true);
  c.pending({ok:true});assert.equal(i.licCheck.textContent,'Comprobar ahora');assert.match(i.licMessage.textContent,/comprobada/i);
});
test('Desactivar needs an inline confirmation; Cancelar aborts; Confirmar deactivates',()=>{
  const c=fakeClient(VALID);const t=mk2(c);const i=t.d.ids;c.pending({ok:true});
  assert.equal(i.licConfirm.hidden,true);
  i.licDeactivate.onclick();assert.equal(i.licConfirm.hidden,false);assert.match(fs.readFileSync('panel/index.html','utf8'),/id="licConfirmText">¿Desactivar este equipo\? Podrás activar la licencia en otro equipo\.</);
  assert.equal(c.calls.filter(x=>x[0]==='deactivate').length,0);
  i.licConfirmNo.onclick();assert.equal(i.licConfirm.hidden,true);assert.equal(c.calls.filter(x=>x[0]==='deactivate').length,0);
  i.licDeactivate.onclick();i.licConfirmYes.onclick();assert.deepEqual(c.calls.at(-1),['deactivate']);assert.equal(i.licConfirmYes.textContent,'Desactivando…');
  c.st={state:'not_activated',message:'Este equipo no está activado.'};c.pending({ok:true});
  assert.match(i.licMessage.textContent,/desactivado/i);assert.equal(i.licConfirm.hidden,true);assert.equal(i.licActivateCard.hidden,false);
});
test('Copiar detalles copies the support text through a hidden textarea and execCommand',()=>{
  const created=[];let cmd=null;
  const c=fakeClient(VALID);
  const t=mk2(c,null,{});
  const d=t.d.document;
  d.createElement=function(){const n={style:{},select(){},setAttribute(){},parentNode:{removeChild(){created.push('removed');}}};created.push(n);return n;};
  d.body={appendChild(){}};d.execCommand=function(x){cmd=x;return true;};
  t.d.ids.licCopy.onclick();
  assert.equal(cmd,'copy');assert.match(created[0].value,/Versión/);assert.match(t.d.ids.licCopied.textContent,/copiad/i);
});
test('support details: masked key, short device id, version and last error only',()=>{
  const c=fakeClient(VALID);c.getDevice=()=>({deviceId:'0123456789abcdef0123'});const t=mk2(c);
  const txt=t.d.ids.licSupportText.textContent;
  assert.match(txt,/01234567/);assert.doesNotMatch(txt,/0123456789/);assert.match(txt,/0\.9\.1/);assert.match(txt,/Último error: ninguno/);
});
test('placeholder tailnet address is reported in the view',()=>{
  const t=mk2(fakeClient(),{apiBase:'https://kuskatech-srv01.TAILNET.ts.net'});
  assert.match(t.d.ids.licConfig.textContent,/license-config\.js/);
  const t2=mk2(fakeClient(),{apiBase:'https://real.example'});assert.equal(t2.d.ids.licConfig.textContent,'');
});
test('Licencia markup: labelled inputs, live region, visible privacy and limits, contextual activation help, support block, no inline styles or jargon in the main UI',()=>{
  const html=fs.readFileSync('panel/index.html','utf8');
  const sec=html.slice(html.indexOf('id="module-license"'),html.indexOf('</main>'));
  assert.match(sec,/<label[^>]*for="licKey"/);assert.match(sec,/<label[^>]*for="licLabel"/);
  assert.match(sec,/id="licMessage"[^>]*aria-live="polite"/);
  assert.match(sec,/<button id="licProbe" type="button">Probar conexión<\/button>/);
  assert.match(sec,/id="licConnectionResult"[^>]*role="status"/);
  assert.match(sec,/<p class="lic-reassure">Tus archivos y diseños nunca se envían\. Sin licencia puedes abrir, guardar y exportar tu trabajo\.<\/p>/);
  assert.match(sec,/<div id="hint-license" class="help-copy" hidden>Copia tu clave del correo de compra, pégala en Clave de licencia y pulsa Activar licencia\./);
  assert.match(sec,/<div id="licenseRequired"[^>]*role="status"[^>]*><strong>Necesitas una licencia activa/);
  assert.match(sec,/<details id="freeTemplateActions"[^>]*>\s*<summary>Acciones de plantilla sin licencia<\/summary>/);
  assert.match(sec,/<details[^>]*id="licSupport"[^>]*>\s*<summary>Detalles para soporte<\/summary>/);
  assert.match(sec,/Opcional: nombre del equipo/);
  assert.doesNotMatch(sec,/\sstyle=/);
  const main=sec.replace(/<details[^>]*id="licSupport"[\s\S]*?<\/details>/,'');
  assert.doesNotMatch(main,/lease|token|\bkid\b|device_id/i);
  ['licActivate','licCheck','licDeactivate','licConfirmYes','licConfirmNo','licCopy'].forEach(id=>assert.match(sec,new RegExp('<button[^>]*id="'+id+'"[^>]*type="button"|<button[^>]*type="button"[^>]*id="'+id+'"')));
});
test('style.css has focus styles for the license controls and avoids CEP 7 unsupported features',()=>{
  const css=fs.readFileSync('panel/style.css','utf8');
  const lic=css.split('\n').filter(l=>/\.lic-|#lic/.test(l)).join('\n');
  assert.match(lic,/\.lic-key:focus/);assert.doesNotMatch(lic,/var\(--|display:\s*grid|:focus-visible|:is\(|:where\(|\bgap:/);
});

test('index.html loads vendor, config, license, ui before app.js and has the CSP connect-src',()=>{
  const html=fs.readFileSync('panel/index.html','utf8');
  const order=['vendor/nacl-fast.min.js','vendor/sha256.min.js','license-config.js','license.js','license-ui.js','app.js'].map(s=>html.indexOf('<script src="'+s+'"'));
  assert.ok(order.every(i=>i>0),String(order));assert.deepEqual([...order].sort((a,b)=>a-b),order);
  const base=/apiBase:\s*'([^']+)'/.exec(fs.readFileSync('panel/license-config.js','utf8'))[1];
  const csp=/connect-src ([^;"']+)/.exec(html);assert.ok(csp);assert.equal(csp[1],base);
  assert.match(html,/default-src 'self'; script-src 'self'/);
});
