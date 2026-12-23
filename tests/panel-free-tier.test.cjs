const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
const nacl=require('../panel/vendor/nacl-fast.min.js');
const L=require('../panel/license.js');
const LicenseUI=require('../panel/license-ui.js');

const T0=1800000000,KEY='SUBF-ABCD-EFGH-JKMN-PQRS';
const signer=nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(7));
const pinned={ktest:L.b64uEncode(signer.publicKey)};
const FREE={panel:true,daily_generations:2,material_saving:false,custom_models:false};
const PAID={panel:true,daily_generations:null,material_saving:true,custom_models:true};
const utf8=s=>new Uint8Array(Buffer.from(s,'utf8'));
function mkLease(over){
 const p=Object.assign({v:1,kid:'ktest',license_id:'lic_1',plan:'individual',features:PAID,device_id:'',activation_id:'act_1',issued_at:T0,not_before:T0,lease_expires_at:T0+7*86400,license_expires_at:T0+90*86400,grace:'none',status:'active',server_time:T0},over);
 const raw=utf8(JSON.stringify(p));return L.b64uEncode(raw)+'.'+L.b64uEncode(nacl.sign.detached(raw,signer.secretKey));
}
function memStorage(){const m={};return {getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>{m[k]=String(v);},removeItem:k=>{delete m[k];}};}
const json=(status,obj)=>({status,body:JSON.stringify(obj)});
/* Builds the panel on top of a REAL license client with a scripted transport; `plan` is the lease the server hands out. */
function panel(plan,statusUsage){
 const env={reqs:[],queue:[]};
 env.client=L.createClient({storage:memStorage(),pinnedKeys:pinned,clock:()=>T0,appVersion:'t',
  transport:{send(req,cb){env.reqs.push(req);const r=env.queue.shift();if(!r)return cb({kind:'network'});if(r.err)return cb(r.err);cb(null,r);}}});
 const lease=()=>mkLease(Object.assign({device_id:env.client.getDevice().deviceId},plan==='free'?{plan:'free',features:FREE}:plan==='old'?{features:[]}:{}));
 const leaseBody=()=>({activation_id:'act_1',lease:lease(),license:{plan:plan==='free'?'free':'individual',plan_name:plan==='free'?'Free':'Individual',max_devices:1,expires_at:T0+90*86400,status:'active'},server_time:T0});
 env.queue.push(json(200,leaseBody()));env.client.activate(KEY,'PC',()=>{});
 env.queue.push(json(200,leaseBody()));/* renewIfDue on load */
 if(plan==='free')env.queue.push(json(200,{usage:statusUsage||{limit:2,remaining:2,resets_at_ts:T0+3600},server_time:T0}));/* usage refresh on load */
 const nodes=[],ids={},hostRequests=[],opened=[];
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.disabled=false;this.value='';this.checked=false;this.events={};this.textContent='';this.hidden=false;this.style={};nodes.push(this);}
  set id(v){this._id=v;ids[v]=this;}get id(){return this._id;}appendChild(n){n.parentElement=this;this.children.push(n);}removeChild(n){this.children.splice(this.children.indexOf(n),1);}get firstChild(){return this.children[0]||null;}
  addEventListener(n,f){this.events[n]=f;}setAttribute(n,v){this[n]=v;}getElementsByTagName(t){return this.children.filter(n=>n.tagName===t);}select(){}}
 const html=fs.readFileSync('panel/index.html','utf8'),stack=[];
 for(const [,closing,tag,attrs,content] of html.matchAll(/<(\/?)(\w+)([^>]*)>|([^<]+)/g)){
  if(!tag){if(stack.length)stack.at(-1).textContent+=content;continue;}
  if(closing){assert.equal(stack.pop().tagName,tag);continue;}
  const n=new Element(tag),id=attrs.match(/\sid="([^"]+)"/);if(id)n.id=id[1];
  n.hidden=/\shidden(?:\s|$)/.test(attrs);n.open=/\sopen(?:\s|$)/.test(attrs);
  if(stack.length)stack.at(-1).appendChild(n);
  if(!['meta','link','img','input'].includes(tag))stack.push(n);
 }
 ids.mode.value='material';ids.size.value='S,M,L';
 const document={getElementById:id=>ids[id],createElement:t=>new Element(t),querySelectorAll:s=>nodes.filter(n=>s.split(',').includes(n.tagName))};
 const logs=[],windowEvents={};
 const bridge={getSystemPath:()=> 'file:///C:/extension',registerKeyEventsInterest(){},openURLInDefaultBrowser:u=>opened.push(u),evalScript:(code,cb)=>{hostRequests.push({code,cb});}};
 const context=vm.createContext({document,console:{log:m=>logs.push(String(m)),error(){},warn(){}},window:{__adobe_cep__:bridge,localStorage:null,SFOrderDraft:require('../panel/order-draft'),SFPreferences:require('../panel/preferences'),SFPaths:require('../panel/paths'),SFMeasurements:require('../panel/measurements'),SFLicense:L,SFLicenseConfig:{},addEventListener(name,fn){windowEvents[name]=fn;},
  SFLicenseUI:{create:opts=>LicenseUI.create({...opts,client:env.client,now:()=>T0,log:m=>logs.push(String(m))})}},setTimeout:()=>1,clearTimeout(){}});
 vm.runInContext(fs.readFileSync('panel/app.js','utf8'),context);
 const usageReqs=()=>env.reqs.filter(r=>/usage\/(consume|refund)/.test(r.path));
 return {env,ids,hostRequests,opened,logs,usageReqs,windowEvents,reply(d){hostRequests.at(-1).cb(JSON.stringify(d));},
  /* drive the order flow up to a confirmed, reviewed order so generateOrder is reachable */
  readyToGenerate(){
   ids.mode.value=plan==='free'?'fast':'material';
   ids.reviewOrder.onclick();hostRequests.at(-1).cb(JSON.stringify({ok:true,reviewed:true,summary:{uniforms:1,pieces:1,pages:1}}));
   ids.confirmOrder.checked=true;
  }};
}
const actionOf=r=>/SFPanel\.dispatch\(("[^"]*")/.exec(r.code)[1].replace(/"/g,'');
const hostActions=p=>p.hostRequests.map(actionOf);

test('free plan: material-saving option and custom-model buttons are disabled; mode falls back to a free mode',()=>{
 const p=panel('free');p.reply({ok:true});
 assert.equal(p.ids.modeMaterial.disabled,true);assert.notEqual(p.ids.mode.value,'material');
 for(const id of ['newModel','importModel','editModel','captureModel'])assert.equal(p.ids[id].disabled,true,id);
 assert.equal(p.ids.useModel.disabled,false);assert.equal(p.ids.exportModel.disabled,false);assert.equal(p.ids.defaultModel.disabled,false);
});
test('paid and old leases keep every control enabled and the material mode',()=>{
 for(const plan of ['paid','old']){
  const p=panel(plan);p.reply({ok:true});
  assert.equal(p.ids.modeMaterial.disabled,false);assert.equal(p.ids.mode.value,'material');
  for(const id of ['newModel','importModel','editModel','captureModel'])assert.equal(p.ids[id].disabled,false,plan+id);
 }
});
test('dispatcher blocks material mode for free plans with a friendly message and never reaches the host',()=>{
 const p=panel('free');p.reply({ok:true});const before=p.hostRequests.length;
 p.ids.mode.value='material';p.ids.reviewOrder.onclick();
 assert.equal(p.hostRequests.length,before);
 assert.match(p.ids.feedback.textContent,/El modo ahorro de material está disponible en los planes Individual y Taller\./);
 assert.equal(p.ids.feedbackPlans.hidden,false);
 p.ids.feedbackPlans.onclick();assert.deepEqual(p.opened,['https://sublimrebirth.com/#precios']);
 p.ids.mode.value='fast';p.ids.reviewOrder.onclick();assert.equal(p.hostRequests.length,before+1);
});
test('dispatcher blocks creating, editing and importing models for free plans but allows saved ones',()=>{
 const p=panel('free');p.reply({ok:true});const before=p.hostRequests.length;
 for(const id of ['newModel','importModel','captureModel','saveModel','editModel'])p.ids[id].onclick();
 assert.equal(p.hostRequests.length,before);
 assert.match(p.ids.feedback.textContent,/propios modelos está disponible en los planes Individual y Taller/);
 p.ids.useModel.onclick();p.reply({ok:true});p.ids.exportModel.onclick();p.reply({ok:true});p.ids.defaultModel.onclick();
 assert.deepEqual(hostActions(p).slice(before),['useModel','exportModel','defaultModel']);
});
test('free generation: consume first, then apply; remaining is shown; success does not refund',()=>{
 const p=panel('free');p.reply({ok:true});p.readyToGenerate();
 p.env.queue.push(json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at_ts:T0+3600,server_time:T0}));
 const n=p.hostRequests.length;p.ids.generateOrder.onclick();
 assert.equal(p.usageReqs().length,1);assert.equal(p.usageReqs()[0].path,'/v1/usage/consume');
 assert.equal(actionOf(p.hostRequests.at(-1)),'generateOrder');assert.equal(p.hostRequests.length,n+1);
 p.reply({ok:true,generated:true,message:'Pedido generado'});
 assert.equal(p.usageReqs().length,1);
 assert.equal(p.ids.licUsage.textContent,'Te queda 1 generación gratis hoy.');
});
test('free generation: a host failure refunds with the same request_id',()=>{
 const p=panel('free');p.reply({ok:true});p.readyToGenerate();
 p.env.queue.push(json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at_ts:T0+3600,server_time:T0}));
 p.ids.generateOrder.onclick();
 const id=JSON.parse(p.usageReqs()[0].body).request_id;
 p.env.queue.push(json(200,{refunded:true,unlimited:false,limit:2,remaining:2,resets_at_ts:T0+3600,server_time:T0}));
 p.reply({ok:false,message:'Illustrator falló'});
 assert.equal(p.usageReqs().length,2);assert.equal(p.usageReqs()[1].path,'/v1/usage/refund');
 assert.equal(JSON.parse(p.usageReqs()[1].body).request_id,id);
 assert.equal(p.ids.licUsage.textContent,'Te quedan 2 generaciones gratis hoy.');
});
test('free generation: a failed refund is ignored and logged without sensitive data',()=>{
 const p=panel('free');p.reply({ok:true});p.readyToGenerate();
 p.env.queue.push(json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at_ts:T0+3600,server_time:T0}));
 p.ids.generateOrder.onclick();
 p.env.queue.push(json(409,{error:{code:'refund_window_expired',message:'x'}}));
 p.reply({ok:false});
 assert.equal(p.logs.length,1);assert.match(p.logs[0],/refund_window_expired/);assert.ok(!p.logs[0].includes(KEY));
});
test('free generation: daily limit stops before applying, shows the message and keeps the license valid',()=>{
 const p=panel('free');p.reply({ok:true});p.readyToGenerate();const n=p.hostRequests.length;
 p.env.queue.push(json(429,{error:{code:'daily_limit_reached',message:'x',limit:2,remaining:0,resets_at_ts:T0+3600}}));
 p.ids.generateOrder.onclick();
 assert.equal(p.hostRequests.length,n);
 assert.match(p.ids.feedback.textContent,/Usaste tus 2 generaciones gratis de hoy\. Se renuevan a las 00:00 \(hora de Ecuador\)\./);
 assert.equal(p.ids.feedbackPlans.hidden,false);
 assert.equal(p.env.client.status().state,'valid');assert.equal(p.ids.licenseRequired.hidden,true);
 assert.equal(p.ids.licUsage.textContent,'Ya usaste tus generaciones gratis de hoy.');
 assert.equal(p.ids.generateOrder.disabled,false);
});
test('free generation: network or server failure stops before applying with an internet message',()=>{
 const p=panel('free');p.reply({ok:true});p.readyToGenerate();const n=p.hostRequests.length;
 p.env.queue.push({status:503,body:'down'});
 p.ids.generateOrder.onclick();
 assert.equal(p.hostRequests.length,n);
 assert.match(p.ids.feedback.textContent,/plan gratis necesita internet para generar/);
 assert.equal(p.env.client.status().state,'valid');
});
test('paid and old leases never call consume and generate with no extra request',()=>{
 for(const plan of ['paid','old']){
  const p=panel(plan);p.reply({ok:true});p.readyToGenerate();const n=p.hostRequests.length;
  p.ids.generateOrder.onclick();
  assert.equal(p.usageReqs().length,0,plan);assert.equal(p.hostRequests.length,n+1);assert.equal(actionOf(p.hostRequests.at(-1)),'generateOrder');
  p.reply({ok:true,generated:true});assert.equal(p.usageReqs().length,0,plan);
 }
});
test('previews and calculations do not count as generations on free plans',()=>{
 const p=panel('free');p.reply({ok:true});
 p.ids.preview.onclick();p.reply({ok:true});p.ids.reviewOrder.onclick();
 assert.equal(p.usageReqs().length,0);
});
test('free plan shows its name and remaining generations in the license area on load',()=>{
 const p=panel('free');p.reply({ok:true});
 assert.equal(p.ids.licPlan.textContent,'Gratis');
 assert.equal(p.ids.licUsage.textContent,'Te quedan 2 generaciones gratis hoy.');
 assert.equal(p.ids.licPlans.hidden,false);
 p.ids.licPlans.onclick();assert.deepEqual(p.opened,['https://sublimrebirth.com/#precios']);
 const q=panel('paid');q.reply({ok:true});assert.equal(q.ids.licUsage.hidden,true);assert.equal(q.ids.licPlans.hidden,true);
});


test('DTF cobra una generación al distribuir, reembolsa los fallos y no vuelve a cobrar al exportar',()=>{
 const p=panel('free');
 p.reply({ok:true});
 Object.assign(p.ids.dtfWidth,{value:'100'});
 Object.assign(p.ids.dtfHeight,{value:'80'});
 Object.assign(p.ids.dtfMargin,{value:'5'});
 Object.assign(p.ids.dtfGap,{value:'4'});
 p.ids.dtfCapture.onclick();
 p.reply({ok:true,dtfDesigns:[{id:'D1',label:'Logo',widthMm:20,heightMm:10}]});

 const allowed=remaining=>json(200,{allowed:true,unlimited:false,limit:2,remaining,resets_at_ts:T0+3600,server_time:T0,permit:"signed-dtf-permit"});
 p.env.queue.push(allowed(1));
 p.ids.dtfArrange.onclick();
 assert.equal(actionOf(p.hostRequests.at(-1)),'dtfPrepare');
 p.reply({ok:true,challenge:'dtf_host_sheet_01'});
 assert.equal(actionOf(p.hostRequests.at(-1)),'dtfArrange');
 assert.match(p.hostRequests.at(-1).code,/signed-dtf-permit/);
 const request=JSON.parse(p.usageReqs()[0].body);
 assert.equal(request.action,'generate_dtf');
 assert.equal(request.request_id,'dtf_host_sheet_01');
 const requestId=request.request_id;
 p.env.queue.push({err:{kind:'network'}});
 p.reply(process.env.SF_DTF_ILLUSTRATOR_FAILURE?JSON.parse(process.env.SF_DTF_ILLUSTRATOR_FAILURE):{ok:false,message:'Las copias no caben.'});
 p.env.queue.push(json(200,{refunded:true,unlimited:false,limit:2,remaining:2,resets_at_ts:T0+3600,server_time:T0}));
 p.windowEvents.online();
 p.windowEvents.online();
 assert.equal(p.usageReqs()[1].path,'/v1/usage/refund');
 assert.equal(JSON.parse(p.usageReqs()[1].body).request_id,requestId);
 assert.equal(JSON.parse(p.usageReqs()[2].body).request_id,requestId);

 p.env.queue.push(allowed(1));
 p.ids.dtfArrange.onclick();
 p.reply({ok:true,challenge:'dtf_host_sheet_02'});
 p.reply({ok:true,dtfArranged:true});
 p.ids.dtfExport.onclick();
 assert.equal(actionOf(p.hostRequests.at(-1)),'dtfExport');
 p.reply({ok:true,message:'PNG guardado.'});
 assert.deepEqual(p.usageReqs().map(req=>req.path),['/v1/usage/consume','/v1/usage/refund','/v1/usage/refund','/v1/usage/consume']);
});
