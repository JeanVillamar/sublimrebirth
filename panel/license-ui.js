/* "Licencia" view controller and action gate (ES5, UMD). Holds no secrets: the license key is typed, sent once and cleared.
 * Pure helpers (formatKey, validateKey, describe, ...) are exported for tests; create() wires them to the DOM. */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFLicenseUI=factory();
}(this,function(){
 var KEY_LEN=20,PREFIX='SUBF',DAY=86400;
 var MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
 var ICONS={ok:'✓',warn:'⚠',bad:'×',info:'ℹ'};

 /* ---- pure helpers ---- */
 function formatKey(raw){
  var s=String(raw||'').toUpperCase().replace(/[^A-Z0-9]/g,'').substr(0,KEY_LEN),out=[],i;
  for(i=0;i<s.length;i+=4)out.push(s.substr(i,4));
  return out.join('-');
 }
 function validateKey(raw){
  var f=formatKey(raw),n=f.replace(/-/g,'').length,head=f.replace(/-/g,'').substr(0,4),missing;
  if(!n)return {formatted:f,valid:false,message:'',missing:KEY_LEN};
  if(head!==PREFIX.substr(0,head.length))return {formatted:f,valid:false,message:'La clave debe empezar por SUBF.',missing:KEY_LEN-n};
  missing=KEY_LEN-n;
  if(missing>0)return {formatted:f,valid:false,message:missing===1?'Falta 1 carácter.':'Faltan '+missing+' caracteres.',missing:missing};
  return {formatted:f,valid:true,message:'',missing:0};
 }
 function formatLongDate(epoch){var d=new Date(epoch*1000);return d.getDate()+' de '+MONTHS[d.getMonth()]+' de '+d.getFullYear();}
 function daysLeft(until,now){var n=Math.ceil((until-now)/DAY);return n>0?n:0;}
 function plural(n,one,many){return n+' '+(n===1?one:many);}
 function relativeTime(then,now){
  var s=now-then,m,h,d;
  if(!then)return '';
  if(s<60)return 'hace un momento';
  m=Math.floor(s/60);if(m<60)return 'hace '+m+' min';
  h=Math.floor(m/60);if(h<24)return 'hace '+h+' h';
  d=Math.floor(h/24);return 'hace '+plural(d,'día','días');
 }
 function maskKey(last4){return last4?'SUBF-****-****-****-'+last4:'';}
 function describe(st,now){
  var s=st.state,hasAct=!!st.keyLast4,until=st.until||0,reason=st.reason||'',
   v={showActivate:!hasAct,showStatus:s!=='not_activated',showCheck:hasAct,showDeactivate:hasAct,checkPrimary:true,checkLabel:'Comprobar ahora',
    welcome:s==='not_activated'?'Activa tu licencia':'Activa de nuevo tu licencia',tone:'info',icon:ICONS.info,badge:'',explain:'',plan:'',expiry:'',remaining:'',devices:'',checked:'',usage:'',showPlans:false};
  function set(tone,badge,explain){v.tone=tone;v.icon=ICONS[tone==='ok'?'ok':tone==='warn'?'warn':'bad'];v.badge=badge;v.explain=explain||'';}
  if(s==='valid'){set('ok','Activa','');v.checkPrimary=false;}
  else if(s==='valid_offline')set('warn','Sin conexión, funciona hasta '+formatLongDate(until),'Puedes seguir trabajando hasta '+formatLongDate(until)+'. Conéctate a internet para renovar.');
  else if(s==='service_unavailable')set('warn','Requiere conexión','No pudimos comprobar tu licencia y terminó el tiempo sin conexión. Conéctate a internet y pulsa Comprobar ahora.');
  else if(s==='clock_rollback')set('warn','Requiere conexión','Revisa la fecha y hora de Windows. Después conéctate a internet y pulsa Comprobar ahora.');
  else if(s==='expired'&&reason==='license_expired')set('bad','Vencida',hasAct?'Renueva tu suscripción y pulsa Comprobar ahora.':'Renueva tu suscripción y vuelve a activar tu licencia con tu clave.');
  else if(s==='expired')set('warn','Requiere conexión','Necesitamos comprobar tu licencia. Conéctate a internet y pulsa Comprobar ahora.');
  else if(s==='invalid'&&reason==='license_suspended')set('bad','Suspendida','Tu licencia está suspendida. Escribe a soporte para resolverlo.');
  else if(s==='invalid'&&reason==='license_revoked')set('bad','Revocada','Tu licencia fue revocada. Escribe a soporte para resolverlo.');
  else if(s==='invalid'&&reason==='activation_not_found')set('bad','Equipo no activado','Este equipo ya no está activado. Vuelve a activarlo con tu clave.');
  else if(s==='invalid')set('bad','Activación no válida','La activación ya no es válida en este equipo. Vuelve a activarla con tu clave.');
  if(s==='not_activated'){v.showCheck=false;v.showDeactivate=false;}
  if(hasAct&&s!=='not_activated'){
   v.plan=st.planName||'';
   if(st.licenseExpiresAt&&(s==='valid'||s==='valid_offline')){
    v.expiry='Vence el '+formatLongDate(st.licenseExpiresAt);
    var n=daysLeft(st.licenseExpiresAt,now);
    v.remaining=n===0?'Vence hoy':n===1?'Queda 1 día':'Quedan '+n+' días';
   }
   if(st.usage&&(s==='valid'||s==='valid_offline'))v.usage=usageText(st.usage.remaining);
   v.showPlans=!!st.features&&(st.features.dailyGenerations!==null||!st.features.materialSaving||!st.features.customModels);
   if(st.maxDevices)v.devices='Equipos permitidos: '+st.maxDevices;
   if(st.lastCheckAt)v.checked='Comprobada '+relativeTime(st.lastCheckAt,now);
  }
  return v;
 }
 function usageText(n){
  return n<=0?'Ya usaste tus generaciones gratis de hoy.':n===1?'Te queda 1 generación gratis hoy.':'Te quedan '+n+' generaciones gratis hoy.';
 }
 function friendlyError(r){
  var c=r&&r.code,names=[],i,m;
  if(c==='device_limit_reached'){
   m='Se alcanzó el límite de equipos de esta licencia'+(r.maxDevices?' ('+r.maxDevices+')':'')+'. Para usarla aquí, abre SublimRebirth en el otro equipo y pulsa “Desactivar este equipo”, o escribe a soporte.';
   if(r.devices&&r.devices.length){for(i=0;i<r.devices.length;i++)names.push(r.devices[i].label||'otro equipo');m+=' Equipos en uso: '+names.join(', ')+'.';}
   return m;
  }
  if(c==='invalid_license'||c==='bad_request')return 'No reconocemos esa clave. Revisa que la copiaste completa desde el correo de compra.';
  if(c==='stale_timestamp'||c==='clock_rollback_detected')return 'La fecha u hora de este equipo no es correcta. Revisa la fecha y hora de Windows e inténtalo de nuevo.';
  if(c==='service_unavailable')return 'No hay conexión con el servicio de licencias. Revisa tu conexión a internet e inténtalo de nuevo.';
  if(c==='rate_limited')return 'Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.';
  return r&&r.message?r.message:'No se pudo completar la operación. Inténtalo de nuevo.';
 }
 function transportText(out,getOnly){
  var status=out&&out.status;
  if(typeof status==='number'&&status>=100&&status<=599&&status%1===0){
   return 'HTTP '+status+(getOnly&&status===200?' (solo GET; no comprueba la activación)':'')+'.';
  }
  if(out&&out.reason==='timeout')return 'tiempo de espera agotado.';
  if(out&&out.reason==='network')return 'sin respuesta legible.';
  return '';
 }
 function gateMessage(st,now){
  var v=describe(st,now),why=st.state==='not_activated'?'Este equipo todavía no está activado.':v.badge?v.badge+'.':'';
  return 'Esta función necesita una licencia activa. '+why+' Abre la pestaña Licencia para activarla o comprobarla. Puedes seguir abriendo, guardando y exportando tu trabajo.';
 }

 /* ---- view ---- */
 function create(opts){
  var doc=opts.document,lic=opts.license,cfg=opts.config,pending=false,client=opts.client,lastError='',confirming=false,renderedState,
   clock=opts.now||function(){return new Date().getTime()/1000;};
  function el(id){return doc.getElementById(id);}
  function now(){return Math.floor(clock());}
  if(!client){
   client=lic.createClient({storage:lic.createLocalStorage(opts.window),transport:lic.createXhrTransport(cfg.apiBase,cfg.requestTimeoutMs),
    clock:clock,pinnedKeys:cfg.pinnedKeys,appVersion:cfg.appVersion});
  }
  function setText(id,t){var n=el(id);if(n){n.textContent=t||'';n.hidden=!t;}}
  function setNotice(message,kind){var n=el('licMessage');n.textContent=message||'';n.className=message?'notice '+kind:'';}
  function keyState(){return validateKey(el('licKey').value);}
  function syncKey(){
   var k=keyState(),input=el('licKey'),hint=el('licKeyHint');
   if(input.value!==k.formatted)input.value=k.formatted;
   hint.textContent=k.valid?'Clave lista. Pulsa Activar licencia.':(k.message||'Formato: SUBF-XXXX-XXXX-XXXX-XXXX');
   hint.className='lic-hint'+(k.valid?' lic-hint-ok':k.message&&k.formatted.length>=1?' lic-hint-warn':'');
   el('licActivate').disabled=pending||!k.valid;
   return k;
  }
  function supportText(st){
   var dev=client.getDevice?client.getDevice():null,id=dev&&dev.deviceId?String(dev.deviceId).substr(0,8):'(sin dato)';
   return ['Clave: '+(maskKey(st.keyLast4)||'(sin activar)'),'Equipo: '+id,'Versión del panel: '+(cfg.appVersion||'?'),'Estado: '+st.state+(st.reason?' / '+st.reason:''),
    'Último error: '+(lastError||'ninguno')].join('\n');
  }
  function render(message,kind,status){
   var st=status||client.status(),v=describe(st,now()),b=el('licBadge');
   renderedState=st.state;
   el('licActivateCard').hidden=!v.showActivate;el('licStatusCard').hidden=!v.showStatus;
   el('licWelcome').textContent=v.welcome;
   b.className='lic-badge lic-'+v.tone;el('licIcon').textContent=v.icon;el('licBadgeText').textContent=v.badge;
   setText('licPlan',v.plan);setText('licExpiry',v.expiry);setText('licRemaining',v.remaining);setText('licDevices',v.devices);setText('licUsage',v.usage);el('licPlans').hidden=!v.showPlans;setText('licChecked',v.checked);setText('licExplain',v.explain);
   el('licCheck').hidden=!v.showCheck;el('licCheck').className=v.checkPrimary?'primary lic-big':'lic-big';
   el('licDeactivateBox').hidden=!v.showDeactivate;
   if(!v.showDeactivate)confirming=false;
   el('licConfirm').hidden=!confirming;el('licDeactivate').hidden=confirming;
   el('licSupportText').textContent=supportText(st);
   syncKey();
   if(message!==undefined)setNotice(message,kind||'info');
   if(opts.onStatus)opts.onStatus(st);
   return st;
  }
  var LABELS={licActivate:'Activar licencia',licCheck:'Comprobar ahora',licConfirmYes:'Confirmar'};
  function busy(on,id,text){
   pending=on;
   ['licActivate','licCheck','licDeactivate','licConfirmYes','licConfirmNo'].forEach(function(b){el(b).disabled=on;});
   if(LABELS[id])el(id).textContent=on?text:LABELS[id];
   if(!on)syncKey();
  }
  function run(id,busyText,starter,okMessage){
   if(pending)return;
   busy(true,id,busyText);
   starter(function(result){
    busy(false,id);
    if(result&&result.ok){lastError='';render(okMessage,'success');refreshUsage();}
    else{lastError=result&&result.code||'desconocido';render(friendlyError(result),result&&result.code==='service_unavailable'?'warning':'error');}
   });
  }
  function activate(){
   var k=keyState();
   if(pending||!k.valid)return;
   el('licActivationTransport').textContent='';
   busy(true,'licActivate','Activando…');
   client.activate(k.formatted,el('licLabel').value,function(result){
    var detail;
    busy(false,'licActivate');
    if(result&&result.ok){lastError='';el('licKey').value='';render('Licencia activada en este equipo.','success');}
    else{
     detail=transportText(result&&result.transport,false);
     el('licActivationTransport').textContent=detail?'Activación (POST): '+detail:'';
     lastError=result&&result.code||'desconocido';render(friendlyError(result),'error');
    }
   });
  }
  el('licKey').oninput=syncKey;
  el('licKey').onkeydown=function(e){if(e&&(e.keyCode===13||e.key==='Enter')){if(e.preventDefault)e.preventDefault();activate();}};
  el('licActivate').onclick=activate;
  el('licProbe').onclick=function(){
   var button=el('licProbe'),output=el('licConnectionResult');
   if(button.disabled)return;
   button.disabled=true;
   output.textContent='Probando conexión…';
   client.probeConnection(function(result){
    button.disabled=false;
    output.textContent='Conexión: '+(transportText(result,true)||'sin respuesta legible.');
   });
  };
  el('licCheck').onclick=function(){run('licCheck','Comprobando…',function(cb){client.renew(cb);},'Licencia comprobada correctamente.');};
  el('licDeactivate').onclick=function(){
   if(pending)return;
   confirming=true;el('licConfirm').hidden=false;el('licDeactivate').hidden=true;
   if(el('licConfirmNo').focus)el('licConfirmNo').focus();
  };
  el('licConfirmNo').onclick=function(){
   confirming=false;el('licConfirm').hidden=true;el('licDeactivate').hidden=false;
   if(el('licDeactivate').focus)el('licDeactivate').focus();
  };
  el('licConfirmYes').onclick=function(){
   confirming=false;
   run('licConfirmYes','Desactivando…',function(cb){client.deactivate(cb);},'Equipo desactivado. Puedes activar la licencia en otro equipo con tu clave.');
  };
  el('licPlans').onclick=function(){api.openPlans();};
  el('licCopy').onclick=function(){
   var ok=false,ta;
   try{
    ta=doc.createElement('textarea');ta.value=el('licSupportText').textContent;
    if(ta.className!==undefined)ta.className='lic-hidden-copy';
    if(ta.setAttribute)ta.setAttribute('readonly','readonly');
    doc.body.appendChild(ta);ta.select();ok=doc.execCommand('copy');
    if(ta.parentNode)ta.parentNode.removeChild(ta);
   }catch(e){ok=false;}
   el('licCopied').textContent=ok?'Detalles copiados.':'No se pudo copiar. Selecciona el texto y cópialo con Ctrl+C.';
  };
  el('licConfig').textContent=/TAILNET/.test(cfg.apiBase||'')?'La dirección del servidor aún es un marcador. Edita apiBase en license-config.js (y el CSP en index.html).':'';
  var first=render();
  function refreshUsage(){
   if(typeof client.isLimited!=='function'||!client.isLimited())return;
   client.refreshUsage(function(){render();});
  }
  function renderRefund(r){
   if(r.refundPendingInMemory)render('No se pudo guardar la devolución pendiente. Mantén abierto el panel y reconéctate para reintentar.','warning');
   else render();
  }
  if(opts.window&&typeof client.retryRefunds==='function'){
   var retryRefunds=function(){client.retryRefunds(function(r){if(r.refunded||r.usageUpdated||r.refundPendingInMemory)renderRefund(r);});};
   if(opts.window.addEventListener)opts.window.addEventListener('online',retryRefunds);
   if(opts.window.setInterval)opts.window.setInterval(retryRefunds,15000);
   retryRefunds();
  }
  if(first.state!=='not_activated')client.renewIfDue(true,function(){render();refreshUsage();});
  var api={
   allow:function(action){
    var st=client.status();
    if(st.state!==renderedState)render(undefined,undefined,st);
    return lic.isActionAllowed(action,st);
   },
   blocked:function(){var st=render();if(opts.showModule)opts.showModule();return gateMessage(st,now());},
   refresh:function(){render();},
   /* Paid-feature gate for an action; returns the upsell message or '' when allowed. */
   featureBlock:function(action,settings){var b=lic.featureBlock(action,client.status(),settings);return b?b.message:'';},
   /* Which controls the current plan locks (used to disable them; the dispatcher enforces the same rules). */
   features:function(){var st=client.status();return st.features||{dailyGenerations:null,materialSaving:true,customModels:true};},
   limited:function(){return typeof client.isLimited==='function'&&client.isLimited();},
   dtfLease:function(){return client.dtfLease();},
   consume:function(cb,action,challenge){client.consumeGeneration(function(r){render();cb(r);},action,challenge);},
   refund:function(id,cb,retryOnReconnect){
    var refund=retryOnReconnect?client.queueRefund:client.refundGeneration;
    refund(id,function(r){
     if(!r.ok)(opts.log||function(m){if(typeof console!=='undefined')console.log(m);})('SublimRebirth: no se pudo devolver la generación ('+(r.code||'error')+').');
     renderRefund(r);if(cb)cb(r);
    });
   },
   openPlans:function(){
    var bridge=opts.window&&opts.window.__adobe_cep__,url=lic.PLANS_URL;
    try{if(bridge&&bridge.openURLInDefaultBrowser){bridge.openURLInDefaultBrowser(url);return;}if(opts.window&&opts.window.open)opts.window.open(url);}catch(e){}
   },
   client:client
  };
  return api;
 }
 return {create:create,formatKey:formatKey,validateKey:validateKey,formatLongDate:formatLongDate,daysLeft:daysLeft,relativeTime:relativeTime,maskKey:maskKey,
  describe:describe,friendlyError:friendlyError,gateMessage:gateMessage};
}));
