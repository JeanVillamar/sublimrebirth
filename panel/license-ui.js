/* "Licencia" view controller and action gate (ES5, UMD). Holds no secrets: the license key is typed, sent once and cleared. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFLicenseUI=factory();
}(this,function(){
 function create(opts){
  var doc=opts.document,lic=opts.license,cfg=opts.config,pending=false,client=opts.client;
  function el(id){return doc.getElementById(id);}
  if(!client){
   var win=opts.window;
   client=lic.createClient({storage:lic.createLocalStorage(win),transport:lic.createXhrTransport(cfg.apiBase,cfg.requestTimeoutMs),
    clock:function(){return new Date().getTime()/1000;},pinnedKeys:cfg.pinnedKeys,appVersion:cfg.appVersion});
  }
  function setNotice(id,message,kind){var n=el(id);if(!n)return;n.textContent=message||'';n.className=message?'notice '+kind:'';}
  function kindOf(state){return state==='valid'?'success':state==='valid_offline'?'warning':state==='not_activated'?'info':'error';}
  function render(message,kind){
   var st=client.status(),lines=[];
   el('licStatus').textContent=st.message;el('licStatus').className='notice '+kindOf(st.state);
   if(st.planName)lines.push('Plan: '+st.planName);
   if(st.licenseExpiresAt)lines.push('Licencia hasta: '+lic.formatDate(st.licenseExpiresAt));
   if((st.state==='valid'||st.state==='valid_offline')&&st.until)lines.push('Funciona sin conexión hasta: '+lic.formatDate(st.until));
   if(st.keyLast4)lines.push('Clave terminada en '+st.keyLast4+(st.label?' · equipo: '+st.label:''));
   el('licDetail').textContent=lines.join('\n');
   if(message!==undefined)setNotice('licMessage',message,kind||'info');
   return st;
  }
  function busy(on){pending=on;['licActivate','licCheck','licDeactivate'].forEach(function(id){el(id).disabled=on;});}
  function run(starter,okMessage){
   if(pending)return;
   busy(true);
   starter(function(result){
    busy(false);
    if(result&&result.ok)render(okMessage,'success');
    else render(result&&result.message?result.message:'No se pudo completar la operación.',result&&result.code==='service_unavailable'?'warning':'error');
   });
  }
  el('licActivate').onclick=function(){
   if(pending)return;
   var key=el('licKey').value,label=el('licLabel').value;
   busy(true);
   client.activate(key,label,function(result){
    busy(false);
    if(result&&result.ok){el('licKey').value='';render('Licencia activada en este equipo.','success');}
    else render(result&&result.message?result.message:'No se pudo activar.','error');
   });
  };
  el('licCheck').onclick=function(){run(function(cb){client.renew(cb);},'Licencia comprobada correctamente.');};
  el('licDeactivate').onclick=function(){run(function(cb){client.deactivate(cb);},'Equipo desactivado. Puedes activarlo de nuevo con tu clave.');};
  el('licConfig').textContent=/TAILNET/.test(cfg.apiBase||'')?'La dirección del servidor aún es un marcador. Edita apiBase en license-config.js (y el CSP en index.html).':'';
  var first=render();
  if(first.state!=='not_activated')client.renewIfDue(true,function(){render();});
  return {
   allow:function(action){return lic.isActionAllowed(action,client.status());},
   blocked:function(){var st=render();if(opts.showModule)opts.showModule();return lic.blockedMessage(st);},
   refresh:function(){render();},
   client:client
  };
 }
 return {create:create};
}));
