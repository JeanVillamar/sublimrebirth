const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
const L=require('../panel/license.js');
function panel(stateRef){
 const nodes=[],ids={},requests=[];
 class Element{constructor(tag){this.tagName=tag;this.children=[];this.disabled=false;this.value='';this.checked=false;this.events={};this.textContent='';this.hidden=false;nodes.push(this);}
  set id(v){this._id=v;ids[v]=this;}get id(){return this._id;}appendChild(n){this.children.push(n);}removeChild(n){this.children.splice(this.children.indexOf(n),1);}get firstChild(){return this.children[0]||null;}
  addEventListener(n,f){this.events[n]=f;}setAttribute(n,v){this[n]=v;}getElementsByTagName(t){return this.children.filter(n=>n.tagName===t);}select(){}}
 const html=fs.readFileSync('panel/index.html','utf8');for(const m of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g)){const n=new Element(m[1]);n.id=m[2];}
 ids.orderTable.appendChild(new Element('tbody'));ids.mode.value='material';ids.size.value='S,M,L';
 const document={getElementById:id=>ids[id],createElement:t=>new Element(t),querySelectorAll:s=>nodes.filter(n=>s.split(',').includes(n.tagName))};
 const bridge={getSystemPath:()=> 'file:///C:/extension',registerKeyEventsInterest(){},evalScript:(code,cb)=>{requests.push({code,cb});}};
 let blockedCount=0;
 const ui={refresh(){},allow:a=>L.isActionAllowed(a,stateRef.state),blocked:()=>{blockedCount++;ui.showModule();return 'Esta función requiere una licencia activa.';}};
 const context=vm.createContext({document,window:{__adobe_cep__:bridge,localStorage:null,SFOrderDraft:require('../panel/order-draft'),SFPreferences:require('../panel/preferences'),SFPaths:require('../panel/paths'),SFMeasurements:require('../panel/measurements'),SFLicense:L,SFLicenseConfig:{},SFLicenseUI:{create:opts=>{ui.showModule=opts.showModule;return ui;}}},setTimeout:()=>1,clearTimeout(){}});
 vm.runInContext(fs.readFileSync('panel/app.js','utf8'),context);
 return {ids,requests,blocked:()=>blockedCount,reply(d){requests.at(-1).cb(JSON.stringify(d));}};
}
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
 s.state='expired';const n=p.requests.length;p.reply({ok:true,reviewed:true,summary:{uniforms:1,pieces:1,pages:1}});assert.equal(p.requests.length,n);
});
test('license nav button shows the license module',()=>{
 const p=panel({state:'valid'});p.reply({ok:true});p.ids['nav-license'].onclick();assert.equal(p.ids['module-license'].hidden,false);assert.equal(p.ids['module-template'].hidden,true);
});
