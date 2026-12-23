const {test}=require('node:test');
const assert=require('node:assert/strict');
const nacl=require('../panel/vendor/nacl-fast.min.js');
const L=require('../panel/license.js');
const U=require('../panel/license-ui.js');

const T0=1800000000;
const KEY='SUBF-ABCD-EFGH-JKMN-PQRS';
const signer=nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(7));
const pinned={ktest:L.b64uEncode(signer.publicKey)};
const FREE_FEATURES={panel:true,daily_generations:2,material_saving:false,custom_models:false};
const PAID_FEATURES={panel:true,daily_generations:null,material_saving:true,custom_models:true};
function utf8(s){return new Uint8Array(Buffer.from(s,'utf8'));}
function mkLease(over){
  const p=Object.assign({v:1,kid:'ktest',license_id:'lic_1',plan:'individual',features:[],device_id:'',activation_id:'act_1',
    issued_at:T0,not_before:T0,lease_expires_at:T0+7*86400,license_expires_at:T0+90*86400,grace:'none',status:'active',server_time:T0},over||{});
  const raw=utf8(JSON.stringify(p));
  return L.b64uEncode(raw)+'.'+L.b64uEncode(nacl.sign.detached(raw,signer.secretKey));
}
function memStorage(){const m={};return {getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>{m[k]=String(v);},removeItem:k=>{delete m[k];},_m:m};}
function mkEnv(){
  const env={now:T0,storage:memStorage(),reqs:[],queue:[]};
  env.transport={send(req,cb){env.reqs.push(req);const r=env.queue.shift();if(!r)return cb({kind:'network'});if(r.hold)return r.hold(cb);if(r.err)return cb(r.err);cb(null,r);}};
  env.client=L.createClient({storage:env.storage,transport:env.transport,clock:()=>env.now,pinnedKeys:pinned,appVersion:'0.9.3'});
  env.json=(status,obj)=>({status,body:JSON.stringify(obj)});
  env.call=(fn,...a)=>{let out;fn.apply(env.client,a.concat([r=>{out=r;}]));return out;};
  env.activate=(over,lic)=>{
    env.queue.push({status:200,body:JSON.stringify({activation_id:'act_1',lease:mkLease(Object.assign({device_id:env.client.getDevice().deviceId},over||{})),
      license:Object.assign({plan:'individual',plan_name:'Individual',max_devices:1,expires_at:T0+90*86400,status:'active'},lic||{}),server_time:env.now})});
    const r=env.call(env.client.activate,KEY,'PC');assert.equal(r.ok,true);env.reqs.length=0;
  };
  return env;
}
const freeEnv=()=>{const e=mkEnv();e.activate({plan:'free',features:FREE_FEATURES},{plan:'free',plan_name:'Free'});return e;};
const paidEnv=(features)=>{const e=mkEnv();e.activate({features:features===undefined?PAID_FEATURES:features});return e;};
const stateOf=e=>e.client.status();
const MATERIAL_MSG='El modo ahorro de material está disponible en los planes Individual y Taller.';

/* ---- feature gating (pure) ---- */
test('free lease blocks material-saving generation actions only for mode material',()=>{
  const st=stateOf(freeEnv());
  for(const action of ['reviewOrder','generateOrder']){
    const b=L.featureBlock(action,st,{mode:'material'});
    assert.equal(b.feature,'material_saving');assert.match(b.message,new RegExp(MATERIAL_MSG));assert.match(b.message,/sublimrebirth\.com\/#precios|planes/i);
    assert.equal(L.featureBlock(action,st,{mode:'fast'}),null);
    assert.equal(L.featureBlock(action,st,{mode:'player'}),null);
    assert.equal(L.featureBlock(action,st,{mode:'section'}),null);
  }
});
test('free lease blocks creating, editing and importing custom models but not using saved ones',()=>{
  const st=stateOf(freeEnv());
  for(const a of ['newModel','editModel','captureModel','saveModel','removeModelSize','removeModelPiece','importModel']){
    const b=L.featureBlock(a,st,{});assert.equal(b&&b.feature,'custom_models',a);assert.match(b.message,/Individual y Taller/);
  }
  for(const a of ['useModel','defaultModel','modelStatus','orderStatus','preview','loadCsv','restoreJob','protect','unprotect','assign'])assert.equal(L.featureBlock(a,st,{}),null,a);
});
test('FREE_ACTIONS are never feature-blocked, whatever the plan',()=>{
  const st=stateOf(freeEnv());
  for(const a of L.FREE_ACTIONS){assert.equal(L.featureBlock(a,st,{mode:'material'}),null,a);assert.equal(L.isActionAllowed(a,st),true,a);}
});
test('paid, explicit-true and old leases (features missing or an array) are never feature-blocked',()=>{
  const cases=[paidEnv(),paidEnv([]),paidEnv(null),paidEnv({panel:true})];
  for(const e of cases){
    const st=stateOf(e);
    for(const a of ['reviewOrder','generateOrder'])assert.equal(L.featureBlock(a,st,{mode:'material'}),null);
    for(const a of ['newModel','saveModel','importModel','editModel'])assert.equal(L.featureBlock(a,st,{}),null);
    assert.equal(e.client.isLimited(),false);
  }
});
test('evaluateState exposes plan name Gratis for the free plan and normalized features',()=>{
  const st=stateOf(freeEnv());
  assert.equal(st.state,'valid');assert.equal(st.planName,'Gratis');
  assert.deepEqual(st.features,{dailyGenerations:2,materialSaving:false,customModels:false});
  assert.equal(U.describe(st,T0).plan,'Gratis');
  const paid=stateOf(paidEnv());assert.equal(paid.features.dailyGenerations,null);assert.equal(paid.planName,'Individual');
});

/* ---- request id ---- */
test('request ids are 16-64 chars of [A-Za-z0-9_-] and differ between calls',()=>{
  const e=freeEnv();const a=L.makeRequestId(),b=L.makeRequestId();
  for(const id of [a,b]){assert.match(id,/^[A-Za-z0-9_-]{16,64}$/);}
  assert.notEqual(a,b);
  assert.match(L.makeRequestId(n=>new Uint8Array(n)),/^[A-Za-z0-9_-]{16,64}$/);
  e.queue.push(e.json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at_ts:T0+3600,server_time:T0}));
  const r=e.call(e.client.consumeGeneration);
  assert.match(r.requestId,/^[A-Za-z0-9_-]{16,64}$/);
});

/* ---- consume ---- */
test('consume sends a device-signed POST with only activation_id, request_id and action',()=>{
  const e=freeEnv();
  e.queue.push(e.json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at:'x',resets_at_ts:T0+3600,server_time:T0}));
  const r=e.call(e.client.consumeGeneration);
  assert.equal(r.ok,true);assert.equal(r.remaining,1);assert.equal(r.limit,2);
  assert.equal(e.reqs.length,1);const q=e.reqs[0];
  assert.deepEqual([q.method,q.path],['POST','/v1/usage/consume']);
  const body=JSON.parse(q.body);assert.deepEqual(Object.keys(body).sort(),['action','activation_id','request_id']);
  assert.equal(body.action,'generate');assert.equal(body.activation_id,'act_1');assert.equal(body.request_id,r.requestId);
  const msg=L.canonicalString('POST','/v1/usage/consume',q.body,q.headers['X-Timestamp'],q.headers['X-Nonce']);
  assert.equal(nacl.sign.detached.verify(utf8(msg),L.b64uDecode(q.headers['X-Signature']),e.client.getDevice().publicKey),true);
  assert.equal(q.headers['X-Device-Id'],e.client.getDevice().deviceId);
});
test('consume remaining is stored and shown as "Te quedan N generaciones gratis hoy"',()=>{
  const e=freeEnv();
  e.queue.push(e.json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at_ts:T0+3600,server_time:T0}));
  e.call(e.client.consumeGeneration);
  assert.equal(U.describe(stateOf(e),T0).usage,'Te queda 1 generación gratis hoy.');
  e.queue.push(e.json(200,{usage:{limit:2,remaining:2,resets_at_ts:T0+3600},server_time:T0}));
  e.call(e.client.refreshUsage);
  assert.equal(U.describe(stateOf(e),T0).usage,'Te quedan 2 generaciones gratis hoy.');
});
test('unlimited plans never call consume',()=>{
  for(const e of [paidEnv(),paidEnv([])]){
    const r=e.call(e.client.consumeGeneration);
    assert.equal(r.ok,true);assert.equal(r.unlimited,true);assert.equal(e.reqs.length,0);
    assert.equal(e.call(e.client.refundGeneration,'abcdefghijklmnop').ok,true);assert.equal(e.reqs.length,0);
    assert.equal(e.call(e.client.refreshUsage).ok,true);assert.equal(e.reqs.length,0);
  }
});
test('daily limit (429) is reported without touching the license state or lease',()=>{
  const e=freeEnv();const before=e.storage._m['subliflow.license.v1'];
  e.queue.push(e.json(429,{error:{code:'daily_limit_reached',message:'x',limit:2,remaining:0,resets_at:'x',resets_at_ts:T0+3600}}));
  const r=e.call(e.client.consumeGeneration);
  assert.equal(r.ok,false);assert.equal(r.code,'daily_limit_reached');assert.equal(r.remaining,0);
  assert.equal(r.message,'Usaste tus 2 generaciones gratis de hoy. Se renuevan a las 00:00 (hora de Ecuador).');
  const st=stateOf(e);assert.equal(st.state,'valid');assert.equal(st.reason,'');
  const rec=JSON.parse(e.storage._m['subliflow.license.v1']);
  assert.equal(rec.lease,JSON.parse(before).lease);assert.equal(rec.denied,null);
  assert.equal(U.describe(st,T0).usage,'Ya usaste tus generaciones gratis de hoy.');
});
test('network error and 5xx on a limited plan block generation with an internet-required message',()=>{
  for(const res of [{err:{kind:'network'}},{err:{kind:'timeout'}},{status:502,body:'bad gateway'},{status:500,body:'{"error":{"code":"server_error"}}'}]){
    const e=freeEnv();e.queue.push(res);
    const r=e.call(e.client.consumeGeneration);
    assert.equal(r.ok,false);assert.equal(r.code,'service_unavailable');
    assert.match(r.message,/plan gratis necesita internet/);
    assert.equal(stateOf(e).state,'valid');
  }
});
test('other consume errors block generation without clearing the lease',()=>{
  const e=freeEnv();e.queue.push(e.json(403,{error:{code:'license_suspended',message:'x'}}));
  const r=e.call(e.client.consumeGeneration);
  assert.equal(r.ok,false);assert.equal(r.code,'license_suspended');
  assert.equal(stateOf(e).state,'valid');
});

/* ---- refund ---- */
test('refund posts the same request_id, signed, and updates remaining; errors are ignored',()=>{
  const e=freeEnv();
  e.queue.push(e.json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at_ts:T0+3600,server_time:T0}));
  const c=e.call(e.client.consumeGeneration);
  e.queue.push(e.json(200,{refunded:true,unlimited:false,limit:2,remaining:2,resets_at_ts:T0+3600,server_time:T0}));
  const r=e.call(e.client.refundGeneration,c.requestId);
  assert.equal(r.ok,true);assert.equal(r.remaining,2);
  const q=e.reqs[1];assert.deepEqual([q.method,q.path],['POST','/v1/usage/refund']);
  assert.deepEqual(JSON.parse(q.body),{activation_id:'act_1',request_id:c.requestId});
  assert.equal(U.describe(stateOf(e),T0).usage,'Te quedan 2 generaciones gratis hoy.');
  e.queue.push(e.json(409,{error:{code:'refund_window_expired',message:'x'}}));
  const bad=e.call(e.client.refundGeneration,c.requestId);
  assert.equal(bad.ok,false);assert.equal(stateOf(e).state,'valid');
  e.queue.push({err:{kind:'network'}});assert.equal(e.call(e.client.refundGeneration,c.requestId).ok,false);
});

/* ---- status usage ---- */
test('refreshUsage uses a signed GET /v1/status (query not signed) and reads the usage block',()=>{
  const e=freeEnv();
  e.queue.push(e.json(200,{activation:{id:'act_1'},license:{},usage:{limit:2,remaining:0,resets_at:'x',resets_at_ts:T0+3600},server_time:T0}));
  const r=e.call(e.client.refreshUsage);assert.equal(r.ok,true);assert.equal(r.remaining,0);
  const q=e.reqs[0];assert.deepEqual([q.method,q.path,q.query,q.body],['GET','/v1/status','?activation_id=act_1','']);
  const msg=L.canonicalString('GET','/v1/status','',q.headers['X-Timestamp'],q.headers['X-Nonce']);
  assert.equal(nacl.sign.detached.verify(utf8(msg),L.b64uDecode(q.headers['X-Signature']),e.client.getDevice().publicKey),true);
  assert.equal(U.describe(stateOf(e),T0).usage,'Ya usaste tus generaciones gratis de hoy.');
});
test('stale usage after the reset time is not displayed',()=>{
  const e=freeEnv();
  e.queue.push(e.json(200,{allowed:true,unlimited:false,limit:2,remaining:1,resets_at_ts:T0+3600,server_time:T0}));
  e.call(e.client.consumeGeneration);
  e.now=T0+7200;assert.equal(U.describe(stateOf(e),e.now).usage,'');
});
test('the xhr transport appends the query to the URL',()=>{
  const original=global.XMLHttpRequest;let url;
  global.XMLHttpRequest=class{open(m,u){url=u;}setRequestHeader(){}send(){}};
  try{L.createXhrTransport('https://example.invalid',1000).send({method:'GET',path:'/v1/status',query:'?activation_id=act_1',headers:{},body:''},()=>{});}
  finally{if(original===undefined)delete global.XMLHttpRequest;else global.XMLHttpRequest=original;}
  assert.equal(url,'https://example.invalid/v1/status?activation_id=act_1');
});

/* ---- CodeRabbit PR #4: uncertain consume, late refund, stale status snapshot ---- */
const OK2=(remaining)=>({allowed:true,unlimited:false,limit:2,remaining,resets_at_ts:T0+3600,server_time:T0});
test('a consume whose answer was lost is retried with the same request id instead of consuming again',()=>{
  const e=freeEnv();
  e.queue.push({err:{kind:'timeout'}});
  const lost=e.call(e.client.consumeGeneration);
  assert.equal(lost.ok,false);assert.equal(lost.code,'service_unavailable');
  e.queue.push(e.json(200,OK2(1)));
  const again=e.call(e.client.consumeGeneration);
  assert.equal(again.ok,true);
  assert.equal(JSON.parse(e.reqs[1].body).request_id,JSON.parse(e.reqs[0].body).request_id);
  assert.equal(again.requestId,JSON.parse(e.reqs[0].body).request_id);
  /* resolved: the next consume gets a fresh id */
  e.queue.push(e.json(200,OK2(0)));
  e.call(e.client.consumeGeneration);
  assert.notEqual(JSON.parse(e.reqs[2].body).request_id,JSON.parse(e.reqs[0].body).request_id);
});
test('overlapping consumes never share a request id: the second is rejected while the first is in flight',()=>{
  const e=freeEnv();
  let release;
  e.queue.push({hold:cb=>{release=()=>cb(null,e.json(200,OK2(1)));}});
  let first;e.client.consumeGeneration(r=>{first=r;});
  const second=e.call(e.client.consumeGeneration);
  assert.equal(second.ok,false);assert.equal(second.code,'consume_in_progress');
  assert.equal(e.reqs.length,1);/* the rejected call sent nothing */
  release();
  assert.equal(first.ok,true);
  /* the guard is released after the answer: the next consume is allowed and gets a fresh id */
  e.queue.push(e.json(200,OK2(0)));
  assert.equal(e.call(e.client.consumeGeneration).ok,true);
  assert.notEqual(JSON.parse(e.reqs[1].body).request_id,JSON.parse(e.reqs[0].body).request_id);
});
test('the in-flight guard is released after an unavailable answer, which keeps the id for the replay',()=>{
  const e=freeEnv();
  e.queue.push({err:{kind:'timeout'}});
  assert.equal(e.call(e.client.consumeGeneration).code,'service_unavailable');
  e.queue.push(e.json(200,OK2(1)));
  assert.equal(e.call(e.client.consumeGeneration).ok,true);
  assert.equal(JSON.parse(e.reqs[1].body).request_id,JSON.parse(e.reqs[0].body).request_id);
});
test('a definitive quota rejection clears the pending id; a stale pending id is not reused',()=>{
  const e=freeEnv();
  e.queue.push({err:{kind:'network'}});e.call(e.client.consumeGeneration);
  e.queue.push(e.json(429,{error:{code:'daily_limit_reached',message:'x',limit:2,remaining:0,resets_at_ts:T0+3600}}));
  assert.equal(e.call(e.client.consumeGeneration).code,'daily_limit_reached');
  e.queue.push(e.json(200,OK2(1)));e.call(e.client.consumeGeneration);
  assert.notEqual(JSON.parse(e.reqs[2].body).request_id,JSON.parse(e.reqs[0].body).request_id);
  const f=freeEnv();
  f.queue.push({err:{kind:'network'}});f.call(f.client.consumeGeneration);
  f.now=T0+601;f.queue.push(f.json(200,OK2(1)));f.call(f.client.consumeGeneration);
  assert.notEqual(JSON.parse(f.reqs[1].body).request_id,JSON.parse(f.reqs[0].body).request_id);
});
test('refund is still sent after the cached lease expired',()=>{
  const e=freeEnv();
  e.queue.push(e.json(200,OK2(1)));const c=e.call(e.client.consumeGeneration);
  e.now=T0+8*86400;/* lease (7 days) expired */
  assert.equal(e.client.isLimited(),false);
  e.queue.push(e.json(200,{refunded:true,unlimited:false,limit:2,remaining:2,resets_at_ts:T0+9*86400,server_time:e.now}));
  const r=e.call(e.client.refundGeneration,c.requestId);
  assert.equal(e.reqs.length,2);assert.deepEqual([e.reqs[1].method,e.reqs[1].path],['POST','/v1/usage/refund']);
  assert.equal(r.ok,true);
});
test('a status snapshot that started before a consume is discarded when it answers late',()=>{
  const e=freeEnv();
  let release;
  e.queue.push({hold:cb=>{release=()=>cb(null,e.json(200,{usage:{limit:2,remaining:2,resets_at_ts:T0+3600},server_time:T0}));}});
  let refreshed;e.client.refreshUsage(r=>{refreshed=r;});
  e.queue.push(e.json(200,OK2(1)));
  e.call(e.client.consumeGeneration);
  release();
  assert.equal(JSON.parse(e.storage._m['subliflow.license.v1']).usage.remaining,1);
  assert.equal(refreshed.ok,true);assert.equal(refreshed.remaining,1);
});
test('overlapping status refreshes each store their answer (a status write is not a quota mutation)',()=>{
  const e=freeEnv();
  const rel=[];
  const usage=n=>e.json(200,{usage:{limit:2,remaining:n,resets_at_ts:T0+3600},server_time:T0});
  e.queue.push({hold:cb=>{rel.push(()=>cb(null,usage(2)));}});
  e.queue.push({hold:cb=>{rel.push(()=>cb(null,usage(1)));}});
  let a,b;e.client.refreshUsage(r=>{a=r;});e.client.refreshUsage(r=>{b=r;});
  rel[0]();rel[1]();
  assert.equal(JSON.parse(e.storage._m['subliflow.license.v1']).usage.remaining,1);
  assert.equal(b.remaining,1);
});


test('switching from an uncertain DTF request waits for confirmed cancellation',()=>{
  const e=freeEnv();
  const first='dtf_pending_sheet_one',next='dtf_pending_sheet_two';
  const reserve=id=>{let result;e.client.consumeGeneration(r=>{result=r;},'generate_dtf',id);return result;};
  e.queue.push({err:{kind:'network'}});
  assert.equal(reserve(first).code,'service_unavailable');
  e.queue.push(e.json(404,{error:{code:'usage_not_found'}}));
  assert.equal(reserve(next).code,'usage_not_found');
  assert.equal(e.reqs.length,2);
  assert.deepEqual(JSON.parse(e.reqs[1].body),{activation_id:'act_1',request_id:first,cancel_pending:true});

  e.queue.push(e.json(200,{refunded:false,remaining:1,limit:2}));
  assert.equal(reserve(next).code,'service_unavailable');
  assert.equal(e.reqs.length,3);

  e.queue.push(e.json(200,{refunded:true,remaining:2,limit:2}));
  e.queue.push(e.json(200,{allowed:true,remaining:1,limit:2,permit:'signed'}));
  assert.equal(reserve(next).requestId,next);
  assert.equal(JSON.parse(e.reqs[3].body).request_id,first);
  assert.equal(JSON.parse(e.reqs[4].body).request_id,next);
});

test('an expired refund releases a confirmed old reservation before switching actions',()=>{
  const e=freeEnv(),id='dtf_expired_sheet_one';
  const reserve=()=>{let result;e.client.consumeGeneration(r=>{result=r;},'generate_dtf',id);return result;};
  e.queue.push({err:{kind:'timeout'}});
  assert.equal(reserve().code,'service_unavailable');
  e.queue.push(e.json(409,{error:{code:'refund_window_expired'}}));
  e.queue.push(e.json(200,{allowed:true,remaining:0,limit:2}));
  const next=e.call(e.client.consumeGeneration);
  assert.equal(next.ok,true);
  assert.notEqual(next.requestId,id);
  assert.deepEqual(e.reqs.map(r=>r.path),['/v1/usage/consume','/v1/usage/refund','/v1/usage/consume']);
  assert.equal(JSON.parse(e.reqs[1].body).request_id,id);
  assert.equal(JSON.parse(e.reqs[2].body).action,'generate');
});

test('failed DTF refund is replayed once at a time after reconnect and panel reload',()=>{
  const e=freeEnv(),id='dtf-refund-00000001';
  e.queue.push({err:{kind:'network'}});
  assert.equal(e.call(e.client.queueRefund,id).code,'service_unavailable');

  const restarted=L.createClient({storage:e.storage,transport:e.transport,clock:()=>e.now,pinnedKeys:pinned});
  let finish;
  e.queue.push({hold:cb=>{finish=cb;}});
  restarted.retryRefunds(()=>{});
  restarted.retryRefunds(()=>{});
  assert.equal(e.reqs.length,2);
  assert.deepEqual(e.reqs.map(r=>JSON.parse(r.body).request_id),[id,id]);
  finish(null,e.json(200,{refunded:true,unlimited:false,limit:2,remaining:2}));
  restarted.retryRefunds(()=>{});
  assert.equal(e.reqs.length,2);
});

test('a terminal DTF refund expiry stops retries',()=>{
  const e=freeEnv(),id='dtf-refund-00000002';
  e.queue.push(e.json(409,{error:{code:'refund_window_expired',message:'expired'}}));
  assert.equal(e.call(e.client.queueRefund,id).code,'refund_window_expired');
  e.client.retryRefunds(()=>{});
  assert.equal(e.reqs.length,1);
});

test('a deactivated DTF license stops queued refund retries',()=>{
  const e=freeEnv(),id='dtf-refund-00000003';
  e.queue.push({err:{kind:'network'}});
  e.call(e.client.queueRefund,id);
  e.queue.push(e.json(404,{error:{code:'activation_not_found',message:'deactivated'}}));
  e.client.retryRefunds(()=>{});
  e.client.retryRefunds(()=>{});
  assert.equal(e.reqs.length,2);
});

test('a DTF refund is sent and retried in memory even if saving the queue fails',()=>{
  const e=freeEnv(),id='dtf-refund-00000004';
  e.storage.setItem=()=>{throw new Error('quota exceeded');};
  e.queue.push({err:{kind:'network'}});
  const attempt=e.call(e.client.queueRefund,id);
  assert.equal(attempt.code,'service_unavailable');
  assert.equal(attempt.refundPendingInMemory,true);
  e.queue.push(e.json(200,{refunded:true,limit:2,remaining:2}));
  e.client.retryRefunds(()=>{});
  assert.deepEqual(e.reqs.map(r=>JSON.parse(r.body).request_id),[id,id]);
});

test('reconnect drains several DTF refunds without waiting between settled IDs',()=>{
  const e=freeEnv(),ids=['dtf-refund-00000005','dtf-refund-00000006'];
  for(const id of ids){
    e.queue.push({err:{kind:'network'}});
    e.call(e.client.queueRefund,id);
  }
  e.reqs.length=0;
  e.queue.push(e.json(409,{error:{code:'refund_window_expired'}}),
    e.json(200,{refunded:true,limit:2,remaining:2}));
  e.client.retryRefunds(()=>{});
  assert.deepEqual(e.reqs.map(r=>JSON.parse(r.body).request_id),ids);
});

test('a DTF refund survives license suspension and panel restart',()=>{
  const e=freeEnv(),id='dtf-refund-00000007';
  e.queue.push({err:{kind:'network'}});
  e.call(e.client.queueRefund,id);
  e.queue.push(e.json(403,{error:{code:'license_suspended'}}));
  e.call(e.client.renew);
  const reopened=L.createClient({storage:e.storage,transport:e.transport,clock:()=>e.now,pinnedKeys:pinned});
  e.queue.push(e.json(200,{refunded:true,limit:2,remaining:2}));
  reopened.retryRefunds(()=>{});
  assert.deepEqual(JSON.parse(e.reqs.at(-1).body),{activation_id:'act_1',request_id:id});
  assert.equal(reopened.status().state,'invalid');
});

test('a consume waits for an active DTF refund and stores the newer balance',()=>{
  const e=freeEnv();let finish,result;
  e.queue.push({hold:cb=>{finish=cb;}}, e.json(200,{allowed:true,limit:2,remaining:1}));
  e.client.queueRefund('dtf-refund-00000008',()=>{});
  e.client.consumeGeneration(r=>{result=r;});
  assert.equal(e.reqs.length,1);
  finish(null,e.json(200,{refunded:true,limit:2,remaining:2}));
  assert.equal(result.remaining,1);
  assert.equal(JSON.parse(e.storage.getItem('subliflow.license.v1')).usage.remaining,1);
});

test('a deferred consume cannot proceed after its activation is suspended',()=>{
  const e=freeEnv();let finish,result;
  e.queue.push({hold:cb=>{finish=cb;}},e.json(403,{error:{code:'license_suspended'}}));
  e.client.queueRefund('dtf-refund-00000009',()=>{});
  e.client.consumeGeneration(r=>{result=r;});
  e.call(e.client.renew);
  finish(null,e.json(200,{refunded:true,limit:2,remaining:2}));
  assert.equal(result.ok,false);
  assert.equal(result.code,'not_activated');
  assert.deepEqual(e.reqs.map(r=>r.path),['/v1/usage/refund','/v1/renew']);
});
