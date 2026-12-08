const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
const L=require('../panel/license.js');
const LicenseUI=require('../panel/license-ui.js');
const workTabs=['models','template','preview','order'];
function panel(stateRef){
 const nodes=[],ids={},requests=[],windowEvents={};
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.disabled=false;this.value='';this.checked=false;this.events={};this.textContent='';this.hidden=false;nodes.push(this);}
  set id(v){this._id=v;ids[v]=this;}get id(){return this._id;}appendChild(n){this.children.push(n);}removeChild(n){this.children.splice(this.children.indexOf(n),1);}get firstChild(){return this.children[0]||null;}
  addEventListener(n,f){this.events[n]=f;}setAttribute(n,v){this[n]=v;}getElementsByTagName(t){return this.children.filter(n=>n.tagName===t);}select(){}}
 const html=fs.readFileSync('panel/index.html','utf8');for(const m of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g)){const n=new Element(m[1]);n.id=m[2];}
 ids.orderTable.appendChild(new Element('tbody'));ids.mode.value='material';ids.size.value='S,M,L';
 const document={getElementById:id=>ids[id],createElement:t=>new Element(t),querySelectorAll:s=>nodes.filter(n=>s.split(',').includes(n.tagName))};
 const bridge={getSystemPath:()=> 'file:///C:/extension',registerKeyEventsInterest(){},evalScript:(code,cb)=>{requests.push({code,cb});}};
 let blockedCount=0,renewCallback;
 const client={status:()=>stateRef,renewIfDue(){},renew(cb){renewCallback=cb;},activate(key,label,cb){renewCallback=cb;},deactivate(cb){renewCallback=cb;}};
 const context=vm.createContext({document,window:{__adobe_cep__:bridge,localStorage:null,SFOrderDraft:require('../panel/order-draft'),SFPreferences:require('../panel/preferences'),SFPaths:require('../panel/paths'),SFMeasurements:require('../panel/measurements'),SFLicense:L,SFLicenseConfig:{},addEventListener:(name,cb)=>{windowEvents[name]=cb;},SFLicenseUI:{create:opts=>{const ui=LicenseUI.create({...opts,client});const blocked=ui.blocked;ui.blocked=()=>{blockedCount++;return blocked();};return ui;}}},setTimeout:()=>1,clearTimeout(){}});
 vm.runInContext(fs.readFileSync('panel/app.js','utf8'),context);
 return {ids,requests,windowEvents,blocked:()=>blockedCount,finishLicense(result){renewCallback(result);},reply(d){requests.at(-1).cb(JSON.stringify(d));}};
}
test('first launch without a license opens Licencia and leaves every work tab visible but disabled',()=>{
 const p=panel({state:'not_activated'});p.reply({ok:true});
 assert.equal(p.ids['module-license'].hidden,false);
 assert.equal(p.ids['nav-license'].disabled,false);
 assert.equal(p.ids['nav-license']['aria-pressed'],'true');
 assert.equal(p.ids.licenseRequired.hidden,false);
 assert.equal(p.ids.licenseRequiredMessage.textContent,'Este equipo no está activado. Ingresa tu clave y pulsa Activar licencia.');
 assert.equal(p.ids.licActivateCard.hidden,false);
 assert.equal(p.ids.licActivate.disabled,true);
 const before=p.requests.length;
 for(const tab of workTabs){
  const nav=p.ids['nav-'+tab];
  assert.equal(nav.hidden,false,tab);assert.equal(nav.disabled,true,tab);
  assert.equal(nav['aria-pressed'],'false',tab);assert.equal(p.ids['module-'+tab].hidden,true,tab);
  nav.onclick();assert.equal(p.ids['module-'+tab].hidden,true,tab);
 }
 assert.equal(p.requests.length,before);assert.equal(p.ids['module-license'].hidden,false);
});
test('activation enables work tabs without leaving Licencia; confirmed deactivation locks them again',()=>{
 const s={state:'not_activated'};const p=panel(s);p.reply({ok:true});
 p.ids.licKey.value='SUBF-0000-0000-0000-1234';p.ids.licKey.oninput();p.ids.licActivate.onclick();
 Object.assign(s,{state:'valid',keyLast4:'1234'});p.finishLicense({ok:true});
 assert.equal(p.ids.licenseRequired.hidden,true);
 assert.equal(p.ids['module-license'].hidden,false);
 assert.equal(p.ids.licMessage.textContent,'Licencia activada en este equipo.');
 for(const tab of workTabs)assert.equal(p.ids['nav-'+tab].disabled,false,tab);
 p.ids['nav-template'].onclick();assert.equal(p.ids['module-template'].hidden,false);
 p.ids['nav-license'].onclick();p.ids.licDeactivate.onclick();p.ids.licConfirmYes.onclick();
 Object.assign(s,{state:'not_activated',keyLast4:''});p.finishLicense({ok:true});
 assert.equal(p.ids.licenseRequired.hidden,false);
 assert.equal(p.ids['module-license'].hidden,false);
 for(const tab of workTabs)assert.equal(p.ids['nav-'+tab].disabled,true,tab);
});
test('valid offline access remains open; expiration locks the active work view when focus returns',()=>{
 const s={state:'valid_offline',keyLast4:'1234',until:2000000000};const p=panel(s);p.reply({ok:true});
 assert.equal(p.ids['module-template'].hidden,false);
 assert.equal(p.ids.licenseRequired.hidden,true);
 for(const tab of workTabs)assert.equal(p.ids['nav-'+tab].disabled,false,tab);
 Object.assign(s,{state:'expired',reason:'license_expired'});p.windowEvents.focus();
 assert.equal(p.ids['module-license'].hidden,false);
 assert.equal(p.ids['module-template'].hidden,true);
 assert.equal(p.ids.licenseRequired.hidden,false);
 assert.equal(p.ids.licBadgeText.textContent,'Vencida');
 assert.match(p.ids.licExplain.textContent,/Renueva tu suscripción/);
 assert.equal(p.ids.licCheck.hidden,false);
 for(const tab of workTabs)assert.equal(p.ids['nav-'+tab].disabled,true,tab);
});
test('Actualizar reflects offline lease expiry without losing the host response',()=>{
 const s={state:'valid_offline',keyLast4:'1234',until:2000000000};const p=panel(s);p.reply({ok:true});
 Object.assign(s,{state:'expired',reason:'license_expired'});
 const before=p.requests.length;
 p.ids.refresh.onclick();assert.equal(p.requests.length,before+1);
 p.reply({ok:true,state:{document:'Prueba.ai'}});
 assert.equal(p.ids.document.textContent,'Prueba.ai');
 assert.equal(p.ids['module-license'].hidden,false);assert.equal(p.ids.licBadgeText.textContent,'Vencida');
 for(const tab of workTabs){assert.equal(p.ids['nav-'+tab].disabled,true,tab);assert.equal(p.ids['module-'+tab].hidden,true,tab);}
});
test('without a license, gated actions never reach Illustrator, show the message and open the license view',()=>{
 const s={state:'not_activated'};const p=panel(s);p.reply({ok:true});
 const before=p.requests.length;p.ids.reviewOrder.onclick();
 assert.equal(p.requests.length,before);assert.equal(p.blocked(),1);assert.equal(p.ids['module-license'].hidden,false);assert.equal(p.ids['module-template'].hidden,true);
 assert.match(p.ids.feedback.textContent,/licencia activa/);
});
test('free actions (status, validate, save, open) still run without a license',()=>{
 const s={state:'expired'};const p=panel(s);p.reply({ok:true});
 for(const id of ['validate','save','open']){const n=p.requests.length;p.ids[id].onclick();assert.equal(p.requests.length,n+1,id);p.reply({ok:true});}
 const n=p.requests.length;p.ids.refresh.onclick();assert.equal(p.requests.length,n+1);
});
test('with a valid license gated actions run; an in-flight call is never interrupted by a state change',()=>{
 const s={state:'valid'};const p=panel(s);p.reply({ok:true});
 p.ids.reviewOrder.onclick();assert.match(p.requests.at(-1).code,/reviewOrder/);
 s.state='expired';p.windowEvents.focus();
 assert.equal(p.ids['module-license'].hidden,false);
 const n=p.requests.length;p.reply({ok:true,settings:{widthMm:1200,heightMm:900,marginMm:10,gapMm:5,mode:'material',labelFontPt:10},reviewed:true,summary:{uniforms:1,pieces:1,pages:1}});
 assert.equal(p.requests.length,n);assert.equal(p.ids['module-order'].hidden,true);assert.equal(p.ids['module-license'].hidden,false);
});
test('license nav button shows the license module',()=>{
 const p=panel({state:'valid'});p.reply({ok:true});p.ids['nav-license'].onclick();assert.equal(p.ids['module-license'].hidden,false);assert.equal(p.ids['module-template'].hidden,true);
});
