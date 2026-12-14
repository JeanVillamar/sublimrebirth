const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
const L=require('../panel/license.js');
const LicenseUI=require('../panel/license-ui.js');
const workTabs=['models','template','label','preview','order'];
function panel(stateRef){
 const nodes=[],ids={},requests=[],windowEvents={};
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.disabled=false;this.value='';this.checked=false;this.events={};this.textContent='';this.style={};this.hidden=false;nodes.push(this);}
  set id(v){this._id=v;ids[v]=this;}get id(){return this._id;}appendChild(n){n.parentElement=this;this.children.push(n);}removeChild(n){this.children.splice(this.children.indexOf(n),1);}get firstChild(){return this.children[0]||null;}
  addEventListener(n,f){this.events[n]=f;}setAttribute(n,v){this[n]=v;}getElementsByTagName(t){return this.children.filter(n=>n.tagName===t);}select(){}}
 const html=fs.readFileSync('panel/index.html','utf8'),stack=[];
 for(const [,closing,tag,attrs,content] of html.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)){
  if(!tag){if(stack.length)stack.at(-1).textContent+=content;continue;}
  if(closing){assert.equal(stack.pop().tagName,tag);continue;}
  const n=new Element(tag),id=attrs.match(/\sid="([^"]+)"/);
  if(id)n.id=id[1];
  n.hidden=/\shidden(?:\s|$)/.test(attrs);n.open=/\sopen(?:\s|$)/.test(attrs);
  if(stack.length)stack.at(-1).appendChild(n);
  if(!['meta','link','img','input'].includes(tag))stack.push(n);
 }
 ids.mode.value='material';ids.size.value='S,M,L';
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
function visible(node){
 for(let child=node;child;child=child.parentElement){
  if(child.hidden)return false;
  const parent=child.parentElement;
  if(parent?.tagName==='details'&&!parent.open&&child.tagName!=='summary')return false;
 }
 return true;
}
test('Licencia ofrece abrir, guardar y revisar sin desbloquear Plantilla',()=>{
 const s={state:'expired'};const p=panel(s);p.reply({ok:true});
 const group=p.ids.freeTemplateActions;
 assert.equal(group?.tagName,'details');assert.equal(group.open,false);
 const summary=group.firstChild;
 assert.equal(summary.tagName,'summary');assert.equal(summary.textContent,'Acciones de plantilla sin licencia');
 assert.equal(summary.parentElement.parentElement.parentElement,p.ids['module-license']);assert.ok(visible(summary));
 const actions=[['open','Abrir una plantilla…'],['save','Guardar copia de plantilla…'],['validate','Revisar plantilla']];
 const buttons=actions.map(([action,label])=>{
  const button=p.ids['free-'+action];assert.equal(button.textContent,label);
  assert.equal(button.parentElement.parentElement,group);assert.equal(visible(button),false);
  return button;
 });
 group.open=true;
 actions.forEach(([action],i)=>{
  const button=buttons[i],n=p.requests.length;
  assert.ok(visible(button));assert.equal(button.disabled,false);assert.equal(visible(p.ids[action]),false);
  button.onclick();assert.equal(p.requests.length,n+1);assert.ok(p.requests.at(-1).code.startsWith(`SFPanel.dispatch("${action}",`));
  assert.ok(buttons.every(b=>b.disabled));p.reply({ok:true});assert.ok(buttons.every(b=>!b.disabled));
 });
 const n=p.requests.length;assert.ok(visible(p.ids.refresh));p.ids.refresh.onclick();
 assert.equal(p.requests.length,n+1);assert.match(p.requests.at(-1).code,/^SFPanel\.dispatch\("status",/);p.reply({ok:true});
 for(const state of ['valid','valid_offline']){
  s.state=state;p.windowEvents.focus();assert.ok(visible(p.ids['module-license']));
  assert.equal(visible(summary),false);assert.ok(buttons.every(b=>!visible(b)));
 }
});
for(const [transition,tab] of [['switch','preview'],['expire','license']])test(`binding completion stays visible after ${transition} during the request`,()=>{
 const s={state:'valid_offline'},p=panel(s);p.reply({ok:true});
 const assign=p.ids.fields.children[0].children[0].children[1];
 assert.ok(visible(assign));assert.equal(assign.disabled,false);assign.onclick();
 assert.match(p.requests.at(-1).code,/^SFPanel\.dispatch\("assign","name",/);
 const n=p.requests.length;
 if(transition==='switch')p.ids['nav-preview'].onclick();else{s.state='expired';p.windowEvents.focus();}
 assert.ok(visible(p.ids['module-'+tab]));assert.equal(visible(assign),false);assert.equal(p.requests.length,n);
 p.reply({ok:true,message:'Selección asignada'});
 assert.equal(p.requests.length,n);assert.equal(assign.disabled,false);
 assert.equal(p.ids['message-name'].textContent,'Correcto\nVinculado correctamente.');
 assert.equal(visible(p.ids['message-name']),false);
 assert.equal(p.ids.feedback.textContent,'Correcto\nSelección asignada');assert.ok(visible(p.ids.feedback));
});
test('with a valid license gated actions run; an in-flight call is never interrupted by a state change',()=>{
 const s={state:'valid'};const p=panel(s);p.reply({ok:true});
 p.ids.reviewOrder.onclick();assert.match(p.requests.at(-1).code,/reviewOrder/);
 s.state='expired';p.windowEvents.focus();
 assert.equal(p.ids['module-license'].hidden,false);
 const n=p.requests.length;p.reply({ok:true,settings:{widthMm:1200,heightMm:900,marginMm:10,gapMm:5,mode:'material',labelFontPt:10},reviewed:true,summary:{uniforms:1,pieces:1,pages:1}});
 assert.equal(p.requests.length,n);assert.equal(p.ids['module-order'].hidden,true);assert.equal(p.ids['module-license'].hidden,false);
});
test('tener un destino cargado no permite aplicar cuando vence la licencia',()=>{
 const s={state:'valid_offline'},p=panel(s),ids=p.ids;p.reply({ok:true});
 ids['nav-label'].onclick();assert.match(p.requests.at(-1).code,/^SFPanel\.dispatch\("labelDesignStatus",/);
 p.reply({ok:true,labelDesignEditable:true,labelDesignTarget:'current-editor',labelDesign:{layout:'size',font:'Arial-BoldMT'},labelFonts:[{name:'Arial-BoldMT',family:'Arial',style:'Bold'}]});
 assert.equal(ids.applyLabelDesign.disabled,false);
 s.state='expired';p.windowEvents.focus();
 const n=p.requests.length;ids.applyLabelDesign.onclick();ids['nav-label'].onclick();
 assert.equal(p.requests.length,n);assert.equal(p.blocked(),1);
 assert.equal(ids['module-license'].hidden,false);assert.equal(ids['module-label'].hidden,true);
 assert.match(ids.feedback.textContent,/licencia activa/);
});
for(const transition of ['switch','expire'])test('la respuesta de vincular el logo sigue visible después de '+transition,()=>{
 const s={state:'valid_offline'},p=panel(s);p.reply({ok:true});
 p.ids['nav-label'].onclick();p.reply({ok:true,labelDesignEditable:true,labelFonts:[]});
 const assign=p.ids.garmentLabel.children[0].children[0].children[1];
 assert.ok(visible(assign));assign.onclick();
 assert.match(p.requests.at(-1).code,/dispatch\("assign","garmentLogo"/);
 if(transition==='switch')p.ids['nav-template'].onclick();else{s.state='expired';p.windowEvents.focus();}
 const n=p.requests.length;p.reply({ok:true,message:'Logo asignado'});
 assert.equal(p.requests.length,n);
 assert.equal(p.ids['message-garmentLogo'].textContent,'Correcto\nVinculado correctamente.');
 assert.equal(visible(p.ids['message-garmentLogo']),false);
 assert.equal(p.ids.feedback.textContent,'Correcto\nLogo asignado');assert.ok(visible(p.ids.feedback));
});
test('license nav button shows the license module',()=>{
 const p=panel({state:'valid'});p.reply({ok:true});p.ids['nav-license'].onclick();assert.equal(p.ids['module-license'].hidden,false);assert.equal(p.ids['module-template'].hidden,true);
});
