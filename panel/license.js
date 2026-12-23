/* SublimRebirth license client (ES5, UMD). Talks to license-server (see license-server/docs/API.md).
 * Pure functions + createClient() with injectable transport, storage and clock so it is testable without a browser.
 * Never sends designs, player names or orders: only the fields documented in API.md.
 * The license key is used for one request and never stored (only its last 4 characters). */
(function(root,factory){
 if(typeof module==='object'&&module.exports)module.exports=factory(require('./vendor/nacl-fast.min.js'),require('./vendor/sha256.min.js'));
 else root.SFLicense=factory(root.nacl,root.sha256);
}(this,function(nacl,sha256){
 var STORE_KEY='subliflow.license.v1',RENEW_INTERVAL=86400,LOCAL_TOLERANCE=60,SERVER_TOLERANCE=300;
 var FREE_ACTIONS=['status','orderStatus','modelStatus','validate','select','save','open','exportModel','return','cancelModelEdit','clear'];
 var DENY_CODES=['license_revoked','license_suspended','license_expired','activation_not_found'];
 var PLANS_URL='https://sublimrebirth.com/#precios';
 /* Panel actions that need a paid feature. Material saving is a layout mode (settings.mode==='material') used by the order actions;
  * custom models are every action that creates, edits or imports the user's own models. Using saved or default models stays free. */
 var MATERIAL_ACTIONS=['reviewOrder','generateOrder'];
 var CUSTOM_MODEL_ACTIONS=['newModel','editModel','captureModel','saveModel','removeModelSize','removeModelPiece','importModel'];
 var FEATURE_MESSAGES={
  material_saving:'El modo ahorro de material está disponible en los planes Individual y Taller. Elige otro modo de distribución o mejora tu plan.',
  custom_models:'Crear, editar o importar tus propios modelos está disponible en los planes Individual y Taller. Puedes seguir usando los modelos incluidos.'
 };
 var GENERATE_ACTION='generate';

 /* ---- encoding ---- */
 var B64='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
 function b64uEncode(bytes){
  var out='',i,n=bytes.length,a,b,c;
  for(i=0;i<n;i+=3){
   a=bytes[i];b=i+1<n?bytes[i+1]:0;c=i+2<n?bytes[i+2]:0;
   out+=B64.charAt(a>>2)+B64.charAt(((a&3)<<4)|(b>>4));
   if(i+1<n)out+=B64.charAt(((b&15)<<2)|(c>>6));
   if(i+2<n)out+=B64.charAt(c&63);
  }
  return out;
 }
 function b64uDecode(text){
  if(typeof text!=='string'||/[^A-Za-z0-9_-]/.test(text)||text.length%4===1)throw new Error('base64url');
  var out=[],buf=0,bits=0,i,v;
  for(i=0;i<text.length;i++){v=B64.indexOf(text.charAt(i));buf=(buf<<6)|v;bits+=6;if(bits>=8){bits-=8;out.push((buf>>bits)&255);buf&=(1<<bits)-1;}}
  return new Uint8Array(out);
 }
 function utf8Bytes(s){var bin=unescape(encodeURIComponent(s)),out=new Uint8Array(bin.length),i;for(i=0;i<bin.length;i++)out[i]=bin.charCodeAt(i);return out;}
 function utf8Text(bytes){var s='',i;for(i=0;i<bytes.length;i++)s+=String.fromCharCode(bytes[i]);return decodeURIComponent(escape(s));}
 function hex(bytes){var s='',i,h;for(i=0;i<bytes.length;i++){h=bytes[i].toString(16);s+=h.length<2?'0'+h:h;}return s;}

 /* ---- device identity and request proof ---- */
 function deviceIdFor(publicKey){return sha256(publicKey);}
 function canonicalString(method,path,body,ts,nonce){return method+'\n'+path+'\n'+sha256(body||'')+'\n'+ts+'\n'+nonce;}
 function signMessage(secretKey,message){return b64uEncode(nacl.sign.detached(utf8Bytes(message),secretKey));}
 function signRequest(device,method,path,body,ts,nonce){
  return {'X-Device-Id':device.deviceId,'X-Timestamp':String(ts),'X-Nonce':nonce,
   'X-Signature':signMessage(device.secretKey,canonicalString(method,path,body,String(ts),nonce))};
 }
 function readRecord(storage){
  try{var raw=storage.getItem(STORE_KEY);if(raw){var r=JSON.parse(raw);if(r&&typeof r==='object'&&r.v===1)return r;}}catch(e){}
  return null;
 }
 function writeRecord(storage,rec){try{return storage.setItem(STORE_KEY,JSON.stringify(rec))!==false;}catch(e){return false;}}
 function makeDevice(pubB64,secretB64){
  var pub=b64uDecode(pubB64),secret=b64uDecode(secretB64);
  return {pub:pubB64,publicKey:pub,secretKey:secret,deviceId:deviceIdFor(pub)};
 }
 function getOrCreateDevice(storage){
  var rec=readRecord(storage);
  if(rec&&rec.device){try{return makeDevice(rec.device.pub,rec.device.secret);}catch(e){}}
  var kp=nacl.sign.keyPair();
  rec=rec||{v:1};
  rec.device={pub:b64uEncode(kp.publicKey),secret:b64uEncode(kp.secretKey)};
  writeRecord(storage,rec);
  return makeDevice(rec.device.pub,rec.device.secret);
 }

 /* ---- lease verification ---- */
 function verifyLease(token,pinnedKeys,deviceId,now){
  var parts,raw,sig,payload,pub;
  try{
   parts=String(token).split('.');
   if(parts.length!==2||!parts[0]||!parts[1])return {ok:false,reason:'malformed'};
   raw=b64uDecode(parts[0]);sig=b64uDecode(parts[1]);payload=JSON.parse(utf8Text(raw));
  }catch(e){return {ok:false,reason:'malformed'};}
  if(!payload||typeof payload!=='object')return {ok:false,reason:'malformed'};
  if(!pinnedKeys||typeof payload.kid!=='string'||!Object.prototype.hasOwnProperty.call(pinnedKeys,payload.kid))return {ok:false,reason:'unknown_kid'};
  try{pub=b64uDecode(pinnedKeys[payload.kid]);if(sig.length!==64||!nacl.sign.detached.verify(raw,sig,pub))return {ok:false,reason:'bad_signature'};}
  catch(e){return {ok:false,reason:'bad_signature'};}
  if(payload.v!==1||payload.status!=='active'||typeof payload.lease_expires_at!=='number'||typeof payload.license_expires_at!=='number'||typeof payload.not_before!=='number')return {ok:false,reason:'bad_lease_content'};
  if(payload.device_id!==deviceId)return {ok:false,reason:'device_mismatch'};
  if(now<payload.not_before-SERVER_TOLERANCE)return {ok:false,reason:'not_yet_valid',payload:payload};
  if(now>=payload.license_expires_at)return {ok:false,reason:'license_expired',payload:payload};
  if(now>=payload.lease_expires_at)return {ok:false,reason:'lease_expired',payload:payload};
  return {ok:true,payload:payload};
 }

 /* ---- messages (Spanish UI text) ---- */
 function pad(n){return n<10?'0'+n:''+n;}
 function formatDate(epoch){var d=new Date(epoch*1000);return pad(d.getDate())+'/'+pad(d.getMonth()+1)+'/'+d.getFullYear()+' '+pad(d.getHours())+':'+pad(d.getMinutes());}
 var MESSAGES={
  invalid_license:'La clave de licencia no es válida. Revísala e inténtalo de nuevo.',
  license_expired:'Tu licencia está vencida. Renueva el pago para seguir usando las funciones de producción.',
  license_suspended:'Tu licencia está suspendida. Contacta con soporte.',
  license_revoked:'Tu licencia fue revocada. Contacta con soporte.',
  activation_not_found:'Este equipo ya no está activado. Vuelve a activar con tu clave.',
  stale_timestamp:'El reloj de este equipo es incorrecto. Corrige la fecha y hora de Windows e inténtalo de nuevo.',
  clock_rollback_detected:'El reloj de este equipo es incorrecto. Corrige la fecha y hora de Windows e inténtalo de nuevo.',
  replayed_nonce:'No se pudo completar la solicitud. Inténtalo de nuevo.',
  rate_limited:'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
  invalid_signature:'El servidor no reconoció este equipo. Vuelve a activar la licencia.',
  bad_request:'La solicitud no es válida. Revisa la clave e inténtalo de nuevo.',
  service_unavailable:'No se pudo contactar con el servicio de licencias. Revisa tu conexión (Tailscale) e inténtalo de nuevo.',
  lease_rejected:'La respuesta del servidor no es de confianza (firma o equipo no coinciden). No se activó nada.',
  not_activated:'Este equipo no está activado.',
  server_error:'El servicio de licencias tuvo un problema. Inténtalo más tarde.',
  consume_in_progress:'Ya hay una generación en curso. Espera a que termine e inténtalo de nuevo.',
  free_needs_internet:'El plan gratis necesita internet para generar. Conéctate e inténtalo de nuevo.'
 };
 function dailyLimitMessage(limit){
  return (limit===1?'Usaste tu generación gratis de hoy.':'Usaste tus '+(limit>0?limit:2)+' generaciones gratis de hoy.')+' Se renuevan a las 00:00 (hora de Ecuador).';
 }
 function messageFor(code,extra){
  var m=MESSAGES[code]||'No se pudo completar la operación ('+code+').';
  if(code==='device_limit_reached'){
   m='Se alcanzó el límite de equipos de esta licencia'+(extra&&extra.max_devices?' ('+extra.max_devices+')':'')+'. Libera otro equipo con “Desactivar este equipo” y vuelve a intentarlo.';
   if(extra&&extra.devices&&extra.devices.length){var names=[],i;for(i=0;i<extra.devices.length;i++)names.push(extra.devices[i].label||extra.devices[i].device_id);m+=' Equipos activos: '+names.join(', ')+'.';}
  }
  return m;
 }
 function stateMessage(state,info){
  info=info||{};
  if(state==='valid')return 'Licencia activa'+(info.until?' hasta '+formatDate(info.until):'')+'.';
  if(state==='valid_offline')return 'Sin conexión con el servicio de licencias: puedes seguir trabajando hasta '+formatDate(info.until)+'.';
  if(state==='service_unavailable')return 'No se pudo contactar con el servicio de licencias y terminó el periodo sin conexión. Conéctate (Tailscale) para continuar.';
  if(state==='expired')return info.reason==='license_expired'&&!info.hasLease?MESSAGES.license_expired:'La licencia necesita renovarse. Conéctate para comprobarla.';
  if(state==='clock_rollback')return MESSAGES.stale_timestamp+' Es necesario comprobar la licencia en línea.';
  if(state==='invalid')return MESSAGES[info.reason]||'La licencia no es válida en este equipo. Vuelve a activarla.';
  return MESSAGES.not_activated;
 }


 /* ---- plan features (backward compatible: a lease without feature keys is unlimited with everything allowed) ---- */
 function normalizeFeatures(p){
  var f=p&&p.features&&typeof p.features==='object'&&Object.prototype.toString.call(p.features)!=='[object Array]'?p.features:{},d=f.daily_generations;
  return {dailyGenerations:typeof d==='number'&&d>=0&&d%1===0?d:null,materialSaving:f.material_saving!==false,customModels:f.custom_models!==false};
 }
 function usageFor(u,features,now){
  if(features.dailyGenerations===null||!u||typeof u.remaining!=='number')return null;
  if(typeof u.resets_at_ts==='number'&&now>=u.resets_at_ts)return null;
  return {limit:typeof u.limit==='number'?u.limit:features.dailyGenerations,remaining:u.remaining,resetsAtTs:u.resets_at_ts||0};
 }
 /* Returns null when the action may proceed, else {feature,message} for the paid feature it needs. Never blocks FREE_ACTIONS. */
 function featureBlock(action,state,settings){
  var f=state&&typeof state==='object'?state.features:null;
  if(!f||FREE_ACTIONS.indexOf(action)>=0)return null;
  if(!f.customModels&&CUSTOM_MODEL_ACTIONS.indexOf(action)>=0)return {feature:'custom_models',message:FEATURE_MESSAGES.custom_models};
  if(!f.materialSaving&&MATERIAL_ACTIONS.indexOf(action)>=0&&settings&&settings.mode==='material')return {feature:'material_saving',message:FEATURE_MESSAGES.material_saving};
  return null;
 }
 function makeRequestId(random){return b64uEncode((random||function(n){return nacl.randomBytes(n);})(18));}

 /* ---- state machine ---- */
 function evaluateState(stored,now,pinnedKeys){
  var s=stored||{},res={state:'not_activated',reason:'',message:'',until:0,plan:'',planName:'',features:normalizeFeatures(null),usage:null,licenseExpiresAt:0,maxDevices:(s.license&&s.license.max_devices)||0,lastCheckAt:s.last_renew_ok_at||0,keyLast4:s.key_last4||'',label:s.label||'',renewDue:false},v,p,info,floorLocal,floorServer,until;
  function done(state,reason){res.state=state;res.reason=reason||'';res.message=stateMessage(state,{reason:res.reason,until:res.until,hasLease:!!s.lease});return res;}
  if(!s.lease){
   if(s.denied)return done(s.denied==='license_expired'?'expired':'invalid',s.denied);
   return done('not_activated');
  }
  var devId=s.device&&s.device.pub?deviceIdFor(b64uDecode(s.device.pub)):'';
  v=verifyLease(s.lease,pinnedKeys,devId,now);
  if(!v.payload)return done('invalid',v.reason==='device_mismatch'?'device_mismatch':'bad_lease_signature');
  p=v.payload;
  res.plan=p.plan||'';res.planName=p.plan==='free'?'Gratis':(s.license&&s.license.plan_name)||p.plan||'';
  res.features=normalizeFeatures(p);res.usage=usageFor(s.usage,res.features,now);res.licenseExpiresAt=p.license_expires_at;
  until=Math.min(p.lease_expires_at,p.license_expires_at);res.until=until;
  floorLocal=(s.last_local_time||0)-LOCAL_TOLERANCE;
  floorServer=Math.max(p.issued_at||0,s.last_seen_server_time||0)-SERVER_TOLERANCE;
  if(now<floorLocal||now<floorServer||v.reason==='not_yet_valid')return done('clock_rollback','clock_rollback');
  if(!v.ok){return done(s.last_attempt==='unavailable'?'service_unavailable':'expired',v.reason);}
  res.renewDue=now-(s.last_renew_ok_at||0)>=RENEW_INTERVAL||s.last_attempt==='unavailable';
  return done(s.last_attempt==='unavailable'?'valid_offline':'valid');
 }

 function isActionAllowed(action,state){
  var st=state&&typeof state==='object'?state.state:state;
  if(FREE_ACTIONS.indexOf(action)>=0)return true;
  return st==='valid'||st==='valid_offline';
 }
 function blockedMessage(info){
  var m=info&&info.message?info.message:MESSAGES.not_activated;
  return 'Esta función requiere una licencia activa. '+m;
 }

 /* ---- classification of server answers ---- */
 function classify(err,res){
  var data,e;
  if(err||!res)return {kind:'unavailable'};
  if(res.status>=500)return {kind:'unavailable'};
  try{data=JSON.parse(res.body);}catch(x){return {kind:'unavailable'};}
  if(!data||typeof data!=='object'||Object.prototype.toString.call(data)==='[object Array]')return {kind:'unavailable'};
  if(res.status>=200&&res.status<300)return {kind:'ok',data:data};
  e=data.error;
  if(e&&typeof e==='object'&&typeof e.code==='string'&&res.status>=400&&res.status<500)return {kind:'error',code:e.code,error:e};
  return {kind:'unavailable'};
 }

 function transportOutcome(err,res){
  var status=!err&&res&&res.status;
  if(typeof status==='number'&&status>=100&&status<=599&&status%1===0)return {status:status};
  return {reason:err&&err.kind==='timeout'?'timeout':'network'};
 }

 /* ---- client ---- */
 function createClient(opts){
  var storage=opts.storage,transport=opts.transport,clock=opts.clock,pinned=opts.pinnedKeys,appVersion=opts.appVersion||'',
   random=opts.random||function(n){return nacl.randomBytes(n);},device=getOrCreateDevice(storage);
  function rec(){return readRecord(storage)||{v:1};}
  function save(r){r.device={pub:device.pub,secret:b64uEncode(device.secretKey)};return writeRecord(storage,r);}
  function now(){return Math.floor(clock());}
  function clearLease(r,denied){delete r.usage;delete r.lease;delete r.activation_id;delete r.license;delete r.key_last4;delete r.last_renew_ok_at;r.denied=denied||null;}
  function send(method,path,payload,cb,reportTransport,query){
   var body=payload===null?'':JSON.stringify(payload),ts=now(),headers=signRequest(device,method,path,body,ts,hex(random(16))),req;
   headers['Content-Type']='application/json';
   req={method:method,path:path,headers:headers,body:body};
   if(query)req.query=query;/* the signature covers the path only, never the query string */
   transport.send(req,function(err,res){
    var out=classify(err,res);
    if(reportTransport&&out.kind!=='ok')cb(out,transportOutcome(err,res));
    else cb(out);
   });
  }
  function accept(r,out,activationFallback){
   var d=out.data,v;
   if(typeof d.lease!=='string')return false;
   v=verifyLease(d.lease,pinned,device.deviceId,now());
   if(!v.ok)return false;
   r.lease=d.lease;r.activation_id=d.activation_id||activationFallback||r.activation_id;
   if(d.license&&typeof d.license==='object')r.license={plan:d.license.plan,plan_name:d.license.plan_name,max_devices:d.license.max_devices,expires_at:d.license.expires_at,status:d.license.status};
   r.last_seen_server_time=Math.max(r.last_seen_server_time||0,typeof d.server_time==='number'?d.server_time:0);
   r.last_local_time=now();r.last_renew_ok_at=now();r.last_attempt='ok';r.denied=null;r.clock_message=null;
   return true;
  }
  function failResult(out){
   if(out.kind==='unavailable')return {ok:false,code:'service_unavailable',message:MESSAGES.service_unavailable};
   var res={ok:false,code:out.code,message:messageFor(out.code,out.error)};
   if(out.code==='device_limit_reached'){res.devices=out.error.devices||[];res.maxDevices=out.error.max_devices;}
   return res;
  }
  function storeUsage(d,mutation){
   if(mutation)usageVersion++;
   var r=rec();
   if(!d||typeof d.remaining!=='number')return;
   r.usage={limit:typeof d.limit==='number'?d.limit:undefined,remaining:d.remaining,resets_at_ts:typeof d.resets_at_ts==='number'?d.resets_at_ts:0};
   save(r);
  }
  var usageVersion=0;/* bumped only by a completed consume/refund (not by status writes) so a status snapshot that started earlier can be dropped */
  var refundInFlight=false,afterRefund=null;
  var storedRefunds=rec().pending_refunds;
  var refundQueue=Array.isArray(storedRefunds)?storedRefunds:storedRefunds&&storedRefunds.ids?
   storedRefunds.ids.map(function(id){return {activation_id:storedRefunds.activation_id,request_id:id};}):[];
  var refundQueueSaved=storage.persistent!==false;
  function saveRefundQueue(){
   var r=rec();
   if(refundQueue.length)r.pending_refunds=refundQueue;
   else delete r.pending_refunds;
   refundQueueSaved=save(r);
  }
  function finishRefundDrain(cb,result){
   refundInFlight=false;
   var next=afterRefund;afterRefund=null;
   cb(result);
   if(next)next();
  }
  function drainRefunds(cb,usageUpdated){
   var entry=refundQueue[0];
   sendRefund(entry.activation_id,entry.request_id,false,function(result){
    if(result.refunded)usageUpdated=true;
    if(result.refunded||result.unlimited||result.code==='refund_window_expired'||result.code==='usage_not_found'||result.code==='activation_not_found'){
     refundQueue.shift();saveRefundQueue();
     if(refundQueue.length){drainRefunds(cb,usageUpdated);return;}
    }
    if(refundQueue.length&&!refundQueueSaved)result.refundPendingInMemory=true;
    if(usageUpdated)result.usageUpdated=true;
    finishRefundDrain(cb,result);
   });
  }
  function sendRefund(activation,requestId,cancelPending,cb){
   var body={activation_id:activation,request_id:requestId};
   if(cancelPending)body.cancel_pending=true;
   send('POST','/v1/usage/refund',body,function(out){
    if(out.kind==='ok'){
     if(out.data.unlimited===true){cb({ok:true,unlimited:true});return;}
     if(rec().activation_id===activation)storeUsage(out.data,true);
     cb(usageResult(out.data,{refunded:out.data.refunded===true}));return;
    }
    cb(failResult(out));
   });
  }
  var consumeInFlight=false;/* in memory only: two overlapping consumes must never share a request id */
  var PENDING_CONSUME_TTL=600;/* matches the server's refund window: an unanswered consume is reconciled for this long */
  function limitedNow(){
   var r=rec(),st=evaluateState(r,now(),pinned);
   return !!(r.activation_id&&r.lease&&(st.state==='valid'||st.state==='valid_offline')&&st.features.dailyGenerations!==null);
  }
  function usageResult(d,extra){
   var o={ok:true,unlimited:false,limit:d.limit,remaining:d.remaining},k;
   for(k in extra)if(Object.prototype.hasOwnProperty.call(extra,k))o[k]=extra[k];
   return o;
  }
  var client={
   getDevice:function(){return device;},
   status:function(){
    var r=rec(),n=now(),st=evaluateState(r,n,pinned);
    if(r.lease&&n>(r.last_local_time||0)){r.last_local_time=n;save(r);}
    return st;
   },
   shouldRenew:function(){
    var r=rec();
    if(!r.lease||!r.activation_id)return false;
    return now()-(r.last_renew_ok_at||0)>=RENEW_INTERVAL||r.last_attempt==='unavailable'||evaluateState(r,now(),pinned).state==='clock_rollback';
   },
   probeConnection:function(cb){
    transport.send({method:'GET',path:'/v1/keys',headers:{},statusOnly:true},function(err,res){cb(transportOutcome(err,res));});
   },
   activate:function(licenseKey,label,cb){
    var key=String(licenseKey||'').replace(/^\s+|\s+$/g,''),r=rec(),fp=sha256(key.toUpperCase()).substr(0,16),
     label2=String(label||'').replace(/^\s+|\s+$/g,'').substr(0,64)||'Illustrator';
    if(!key){cb({ok:false,code:'invalid_license',message:MESSAGES.invalid_license});return;}
    if(!r.pending||r.pending.fp!==fp){r.pending={fp:fp,request_id:hex(random(16))};save(r);}
    send('POST','/v1/activate',{license_key:key,device_pub:device.pub,device_label:label2,app_version:appVersion,request_id:r.pending.request_id},function(out,diagnostic){
     var r2=rec(),result;
     if(out.kind==='ok'){
      if(!accept(r2,out)){cb({ok:false,code:'lease_rejected',message:MESSAGES.lease_rejected});return;}
      r2.key_last4=key.toUpperCase().substr(-4);r2.label=label2;delete r2.pending;save(r2);
      cb({ok:true,status:client.status()});return;
     }
     result=failResult(out);result.transport=diagnostic;
     cb(result);
    },true);
   },
   renew:function(cb){
    var r=rec();
    if(!r.lease||!r.activation_id){cb({ok:false,code:'not_activated',message:MESSAGES.not_activated});return;}
    send('POST','/v1/renew',{activation_id:r.activation_id},function(out){
     var r2=rec();
     if(out.kind==='ok'){
      if(!accept(r2,out,r2.activation_id)){cb({ok:false,code:'lease_rejected',message:MESSAGES.lease_rejected});return;}
      save(r2);cb({ok:true,status:client.status()});return;
     }
     if(out.kind==='unavailable'){r2.last_attempt='unavailable';save(r2);cb(failResult(out));return;}
     if(DENY_CODES.indexOf(out.code)>=0)clearLease(r2,out.code);
     else if(out.code==='stale_timestamp'||out.code==='clock_rollback_detected'){r2.clock_message=out.code;if(typeof out.error.server_time==='number')r2.last_seen_server_time=Math.max(r2.last_seen_server_time||0,out.error.server_time);}
     save(r2);cb(failResult(out));
    });
   },
   isLimited:function(){return limitedNow();},
   dtfLease:function(){return rec().lease||null;},
   /* Quota for plans with a daily generation limit. Unlimited plans never reach the network. */
   consumeGeneration:function(cb,action,challenge){
    var r=rec(),id,limit,pend;
    action=action||GENERATE_ACTION;
    if(!limitedNow()){cb({ok:true,unlimited:true});return;}
    if(consumeInFlight||afterRefund){cb({ok:false,code:'consume_in_progress',message:MESSAGES.consume_in_progress});return;}
    if(refundInFlight){
     afterRefund=function(){
      if(rec().activation_id!==r.activation_id||!limitedNow()){
       cb({ok:false,code:'not_activated',message:MESSAGES.not_activated});return;
      }
      client.consumeGeneration(cb,action,challenge);
     };
     return;
    }
    limit=evaluateState(r,now(),pinned).features.dailyGenerations;
    consumeInFlight=true;
    pend=r.pending_consume;/* a stored id only survives an uncertain outcome (lost answer or reload): replay it */
    if(pend&&(pend.activation_id!==r.activation_id||now()-pend.at<0||now()-pend.at>PENDING_CONSUME_TTL))pend=null;
    if(pend&&((challenge&&challenge!==pend.request_id)||(!challenge&&pend.action==='generate_dtf'))){
     client.refundGeneration(pend.request_id,function(refund){
      consumeInFlight=false;
      // The server reports expiry only after finding a committed reservation.
      if(refund.code!=='refund_window_expired'){
       if(!refund.ok){cb(refund);return;}
       if(!refund.refunded&&!refund.unlimited){cb({ok:false,code:'service_unavailable',message:MESSAGES.free_needs_internet});return;}
      }
      var current=rec();
      if(current.pending_consume&&current.pending_consume.request_id===pend.request_id){delete current.pending_consume;save(current);}
      client.consumeGeneration(cb,action,challenge);
     },true);
     return;
    }
    if(pend){id=pend.request_id;action=pend.action||GENERATE_ACTION;}
    else{id=challenge||makeRequestId(random);r.pending_consume={activation_id:r.activation_id,request_id:id,action:action,at:now()};save(r);}
    send('POST','/v1/usage/consume',{activation_id:r.activation_id,request_id:id,action:action},function(out){
     var d,res,r2;
     consumeInFlight=false;
     if(out.kind!=='unavailable'){r2=rec();if(r2.pending_consume){delete r2.pending_consume;save(r2);}}/* definitive answer: nothing left to reconcile */
     if(out.kind==='ok'){
      d=out.data;
      if(d.unlimited===true){cb(d.permit?{ok:true,unlimited:true,requestId:id,permit:d.permit}:{ok:true,unlimited:true,requestId:id});return;}
      if(d.allowed===false||typeof d.remaining!=='number'){cb({ok:false,code:'service_unavailable',message:MESSAGES.free_needs_internet});return;}
      storeUsage(d,true);cb(usageResult(d,d.permit?{requestId:id,permit:d.permit}:{requestId:id}));return;
     }
     if(out.kind==='unavailable'){cb({ok:false,code:'service_unavailable',message:MESSAGES.free_needs_internet});return;}
     if(out.code==='daily_limit_reached'){
      storeUsage({limit:out.error.limit,remaining:0,resets_at_ts:out.error.resets_at_ts},true);
      cb({ok:false,code:out.code,limit:out.error.limit||limit,remaining:0,message:dailyLimitMessage(out.error.limit||limit)});return;
     }
     res=failResult(out);cb(res);/* no lease or state change: renew owns license state */
    });
   },
   queueRefund:function(requestId,cb){
    var activation=rec().activation_id;
    if(!activation){cb({ok:false,code:'not_activated'});return;}
    var exists=refundQueue.some(function(entry){return entry.activation_id===activation&&entry.request_id===requestId;});
    if(!exists){
     refundQueue.push({activation_id:activation,request_id:requestId});
     saveRefundQueue();
    }
    client.retryRefunds(cb);
   },
   retryRefunds:function(cb){
    if(refundInFlight||consumeInFlight||!refundQueue.length){
     cb({ok:true,refundPendingInMemory:refundQueue.length>0&&!refundQueueSaved});return;
    }
    refundInFlight=true;
    drainRefunds(cb,false);
   },
   refundGeneration:function(requestId,cb,cancelPending){
    var r=rec(),st=evaluateState(r,now(),pinned);
    if(!r.activation_id||((st.state==='valid'||st.state==='valid_offline')&&st.features.dailyGenerations===null)){cb({ok:true,unlimited:true});return;}
    sendRefund(r.activation_id,requestId,cancelPending,function(result){
     cb(rec().activation_id===r.activation_id?result:{ok:false,code:'not_activated'});
    });
   },
   refreshUsage:function(cb){
    var r=rec(),version=usageVersion;
    if(!limitedNow()){cb({ok:true,unlimited:true});return;}
    send('GET','/v1/status',null,function(out){
     var u=out.kind==='ok'?out.data.usage:null,cur;
     if(out.kind==='ok'&&u&&typeof u.remaining==='number'){
      if(version!==usageVersion){cur=rec().usage;if(cur){cb(usageResult(cur,{}));return;}}/* a consume/refund finished meanwhile: this snapshot is older */
      storeUsage(u);cb(usageResult(u,{}));return;
     }
     cb(out.kind==='ok'?{ok:false,code:'bad_request',message:messageFor('bad_request')}:failResult(out));
    },false,'?activation_id='+encodeURIComponent(r.activation_id));
   },
   renewIfDue:function(force,cb){
    if(!force&&!client.shouldRenew()){cb({ok:true,skipped:true,status:client.status()});return;}
    client.renew(cb);
   },
   deactivate:function(cb){
    var r=rec();
    if(!r.activation_id){cb({ok:true,status:client.status()});return;}
    send('POST','/v1/deactivate',{activation_id:r.activation_id},function(out){
     var r2=rec();
     if(out.kind==='ok'||(out.kind==='error'&&out.code==='activation_not_found')){clearLease(r2,null);save(r2);cb({ok:true,status:client.status()});return;}
     cb(failResult(out));
    });
   }
  };
  return client;
 }

 /* ---- browser adapters ---- */
 function createXhrTransport(baseUrl,timeoutMs){
  return {send:function(req,cb){
   var done=false,xhr=new XMLHttpRequest(),k;
   function finish(err,res){if(done)return;done=true;cb(err,res);}
   try{
    xhr.open(req.method,baseUrl+req.path+(req.query||''),true);xhr.timeout=timeoutMs||15000;
    for(k in req.headers)if(Object.prototype.hasOwnProperty.call(req.headers,k))xhr.setRequestHeader(k,req.headers[k]);
    xhr.onload=function(){
     if(req.statusOnly)finish(null,{status:xhr.status});
     else finish(null,{status:xhr.status,body:xhr.responseText});
    };
    xhr.onerror=function(){finish({kind:'network'});};
    xhr.ontimeout=function(){finish({kind:'timeout'});};
    xhr.onabort=function(){finish({kind:'network'});};
    xhr.send(req.body||null);
   }catch(e){finish({kind:'network'});}
  }};
 }
 function createLocalStorage(win){
  var mem={},persistent=false,ls=null;
  try{ls=win&&win.localStorage;if(ls){ls.setItem('subliflow.license.probe','1');ls.removeItem('subliflow.license.probe');persistent=true;}}catch(e){ls=null;}
  return {
   persistent:persistent,
   getItem:function(k){try{if(ls)return ls.getItem(k);}catch(e){}return Object.prototype.hasOwnProperty.call(mem,k)?mem[k]:null;},
   setItem:function(k,v){var value=String(v);mem[k]=value;try{if(ls){ls.setItem(k,value);return ls.getItem(k)===value;}}catch(e){}return false;},
   removeItem:function(k){delete mem[k];try{if(ls)ls.removeItem(k);}catch(e){}}
  };
 }

 return {
  b64uEncode:b64uEncode,b64uDecode:b64uDecode,deviceIdFor:deviceIdFor,canonicalString:canonicalString,signMessage:signMessage,signRequest:signRequest,
  getOrCreateDevice:getOrCreateDevice,verifyLease:verifyLease,evaluateState:evaluateState,isActionAllowed:isActionAllowed,blockedMessage:blockedMessage,
  messageFor:messageFor,formatDate:formatDate,classify:classify,createClient:createClient,createXhrTransport:createXhrTransport,createLocalStorage:createLocalStorage,
  FREE_ACTIONS:FREE_ACTIONS,featureBlock:featureBlock,normalizeFeatures:normalizeFeatures,makeRequestId:makeRequestId,dailyLimitMessage:dailyLimitMessage,
  PLANS_URL:PLANS_URL,FEATURE_MESSAGES:FEATURE_MESSAGES,MATERIAL_ACTIONS:MATERIAL_ACTIONS,CUSTOM_MODEL_ACTIONS:CUSTOM_MODEL_ACTIONS
 };
}));
