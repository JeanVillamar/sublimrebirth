const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('fs');
const crypto=require('crypto');
const nacl=require('../panel/vendor/nacl-fast.min.js');
const sha256=require('../panel/vendor/sha256.min.js');
const L=require('../panel/license.js');

const T0=1800000000;
const KEY='SUBF-ABCD-EFGH-JKMN-PQRS';
const signer=nacl.sign.keyPair.fromSeed(new Uint8Array(32).fill(7));
const pinned={ktest:L.b64uEncode(signer.publicKey)};

function utf8(s){return new Uint8Array(Buffer.from(s,'utf8'));}
function mkLease(over,key){
  key=key||signer;
  const p=Object.assign({v:1,kid:'ktest',license_id:'lic_1',plan:'individual',features:[],device_id:'',activation_id:'act_1',
    issued_at:T0,not_before:T0,lease_expires_at:T0+7*86400,license_expires_at:T0+90*86400,grace:'none',status:'active',server_time:T0},over||{});
  const raw=utf8(JSON.stringify(p));
  return L.b64uEncode(raw)+'.'+L.b64uEncode(nacl.sign.detached(raw,key.secretKey));
}
function memStorage(){const m={};return {getItem:k=>(k in m?m[k]:null),setItem:(k,v)=>{m[k]=String(v);},removeItem:k=>{delete m[k];},_m:m};}
function mkEnv(opts){
  opts=opts||{};
  const env={now:T0,storage:opts.storage||memStorage(),reqs:[],queue:[]};
  env.transport={send(req,cb){env.reqs.push(req);const r=env.queue.shift();if(!r)return cb({kind:'network'});if(r.err)return cb(r.err);cb(null,r);}};
  env.client=L.createClient({storage:env.storage,transport:env.transport,clock:()=>env.now,pinnedKeys:pinned,
    random:n=>new Uint8Array(n).map((_,i)=>(i*7+env.reqs.length*13+(opts.seedByte||1))&255),appVersion:'0.9.1'});
  env.okResp=(over,lic)=>({status:200,body:JSON.stringify({activation_id:'act_1',
    lease:mkLease(Object.assign({device_id:env.client.getDevice().deviceId},over||{})),
    license:Object.assign({plan:'individual',plan_name:'Individual',max_devices:1,expires_at:T0+90*86400,status:'active'},lic||{}),server_time:env.now})});
  env.errResp=(status,code,extra)=>({status,body:JSON.stringify({error:Object.assign({code,message:code},extra||{})})});
  env.call=(fn,...a)=>{let out;fn.apply(env.client,a.concat([r=>{out=r;}]));return out;};
  return env;
}

function xhrFixture(run){
  const original=global.XMLHttpRequest;
  const requests=[];
  global.XMLHttpRequest=class {
    constructor(){this.headers={};this.status=0;requests.push(this);}
    open(method,url,async){Object.assign(this,{method,url,async});}
    setRequestHeader(name,value){this.headers[name]=value;}
    send(body){this.body=body;}
  };
  try{
    const storage=memStorage();
    const client=L.createClient({storage,transport:L.createXhrTransport('https://example.invalid',1234),clock:()=>T0,pinnedKeys:pinned});
    run(client,requests,storage);
  }finally{
    if(original===undefined)delete global.XMLHttpRequest;else global.XMLHttpRequest=original;
  }
}

test('manual probe sends only an unsigned, bodyless GET and reports status, network or timeout without reading bodies',()=>{
  xhrFixture((client,requests,storage)=>{
    const before=JSON.stringify(storage._m);
    assert.equal(requests.length,0);
    const results=[];
    const cases=[
      ['onload',200,{status:200}],['onload',403,{status:403}],['onload',502,{status:502}],
      ['onload',0,{reason:'network'}],['onerror',0,{reason:'network'}],['ontimeout',0,{reason:'timeout'}]
    ];
    for(const [event,status,expected] of cases){
      const count=requests.length;
      client.probeConnection(r=>results.push(r));
      assert.equal(requests.length,count+1);
      assert.equal(results.length,count);
      const xhr=requests[count];
      assert.deepEqual([xhr.method,xhr.url,xhr.async,xhr.timeout,xhr.headers,xhr.body],
        ['GET','https://example.invalid/v1/keys',true,1234,{},null]);
      assert.notEqual(xhr.withCredentials,true);
      Object.defineProperty(xhr,'responseText',{get(){assert.fail('diagnostic read the response body');}});
      xhr.status=status;
      xhr[event]({message:'raw error text'});
      xhr.onerror();
      assert.equal(results.length,count+1);
      assert.deepEqual(results[count],expected);
      assert.equal(requests.length,count+1);
      assert.equal(JSON.stringify(storage._m),before);
    }
  });
});

test('failed POST activation exposes only safe transport data without changing the activation result',()=>{
  xhrFixture((client,requests)=>{
    const unavailable={ok:false,code:'service_unavailable',message:L.messageFor('service_unavailable')};
    const cases=[
      ['onload',403,'unreadable response',{status:403},unavailable],
      ['onload',502,'private response',{status:502},unavailable],
      ['onload',0,'',{reason:'network'},unavailable],
      ['onerror',0,'',{reason:'network'},unavailable],
      ['ontimeout',0,'',{reason:'timeout'},unavailable],
      ['onload',403,'{"error":{"code":"invalid_license"}}',{status:403},
        {ok:false,code:'invalid_license',message:L.messageFor('invalid_license')}]
    ];
    for(const [event,status,body,diagnostic,result] of cases){
      const count=requests.length;
      let out;
      client.activate(KEY,'Prueba',r=>{out=r;});
      assert.equal(requests.length,count+1);
      const xhr=requests[count];
      assert.equal(xhr.method,'POST');
      assert.equal(xhr.url,'https://example.invalid/v1/activate');
      assert.equal(JSON.parse(xhr.body).license_key,KEY);
      assert.ok(xhr.headers['X-Device-Id']);
      assert.ok(xhr.headers['X-Signature']);
      Object.assign(xhr,{status,responseText:body});
      xhr[event]({message:'raw error text'});
      assert.deepEqual(out,{...result,transport:diagnostic});
      assert.equal(client.status().state,'not_activated');
      assert.equal(requests.length,count+1);
    }
  });
});

test('normal signed renewal and deactivation still read response bodies and keep their previous results',()=>{
  xhrFixture((client,requests)=>{
    const lease=mkLease({device_id:client.getDevice().deviceId});
    let out;
    const receive=r=>{out=r;};
    const reply=(status,body)=>{
      const xhr=requests.at(-1);
      Object.assign(xhr,{status,responseText:body});
      xhr.onload();
      return xhr;
    };
    client.activate(KEY,'Prueba',receive);
    reply(200,JSON.stringify({lease,activation_id:'act_1'}));
    assert.deepEqual(out,{ok:true,status:client.status()});
    assert.equal(out.status.state,'valid');
    client.renew(receive);
    const renew=reply(429,'{"error":{"code":"rate_limited"}}');
    assert.deepEqual(out,{ok:false,code:'rate_limited',message:L.messageFor('rate_limited')});
    assert.equal(client.status().state,'valid');
    client.deactivate(receive);
    const deactivate=reply(404,'{"error":{"code":"activation_not_found"}}');
    assert.deepEqual(out,{ok:true,status:client.status()});
    assert.equal(out.status.state,'not_activated');
    assert.deepEqual(requests.map(xhr=>[xhr.method,xhr.url]),[
      ['POST','https://example.invalid/v1/activate'],['POST','https://example.invalid/v1/renew'],['POST','https://example.invalid/v1/deactivate']
    ]);
    for(const xhr of [renew,deactivate]){
      assert.deepEqual(JSON.parse(xhr.body),{activation_id:'act_1'});
      assert.ok(xhr.headers['X-Signature']);
    }
  });
});

test('canonical string matches the server (known vector computed by license-server/app/security.py)',()=>{
  const body='{"activation_id":"act_1"}';
  const msg=L.canonicalString('POST','/v1/renew',body,'1800000000','abcdefgh12345678');
  assert.equal(msg,'POST\n/v1/renew\nd6f7d8875ea469cbf97b9477cef2b270fb1ee348f3b7471d0422682bb7994cd2\n1800000000\nabcdefgh12345678');
});

test('device id and Ed25519 signature match server vector (seed 0..31)',()=>{
  const kp=nacl.sign.keyPair.fromSeed(new Uint8Array(Array.from({length:32},(_,i)=>i)));
  assert.equal(L.b64uEncode(kp.publicKey),'A6EHv_POEL4dcN0Y50vAmWfk1jCbpQ1fHdyGZBJVMbg');
  assert.equal(L.deviceIdFor(kp.publicKey),'56475aa75463474c0285df5dbf2bcab73da651358839e9b77481b2eab107708c');
  const msg=L.canonicalString('POST','/v1/renew','{"activation_id":"act_1"}','1800000000','abcdefgh12345678');
  assert.equal(L.signMessage(kp.secretKey,msg),'06kpP-jNd5KWAUhzSO62emx6p6oLiBP-X7vUPC7Ixw1Q5MGxOxkeBndbIhfLaD_w8IWOT7hjC_n6SR4sZj41BA');
});

test('base64url roundtrip without padding',()=>{
  for(const n of [0,1,2,3,31,32,64]){const a=new Uint8Array(n).map((_,i)=>(i*37)&255);const e=L.b64uEncode(a);assert.ok(!/[=+/]/.test(e));assert.deepEqual(Array.from(L.b64uDecode(e)),Array.from(a));}
});

test('getOrCreateDevice persists keys and is stable; device_id is sha256 of raw public key',()=>{
  const st=memStorage();
  const d1=L.getOrCreateDevice(st);const d2=L.getOrCreateDevice(st);
  assert.equal(d1.deviceId,d2.deviceId);assert.equal(d1.pub,d2.pub);
  assert.equal(d1.deviceId,sha256(L.b64uDecode(d1.pub)));
  const stored=JSON.parse(st.getItem('subliflow.license.v1'));
  assert.equal(stored.device.pub,d1.pub);assert.ok(stored.device.secret);
});

test('signRequest produces headers the server verifies (nacl verify of canonical string)',()=>{
  const d=L.getOrCreateDevice(memStorage());
  const h=L.signRequest(d,'POST','/v1/activate','{"a":1}',T0,'nonce12345678');
  assert.equal(h['X-Device-Id'],d.deviceId);assert.equal(h['X-Timestamp'],String(T0));assert.equal(h['X-Nonce'],'nonce12345678');
  const msg=utf8(L.canonicalString('POST','/v1/activate','{"a":1}',String(T0),'nonce12345678'));
  assert.ok(nacl.sign.detached.verify(msg,L.b64uDecode(h['X-Signature']),L.b64uDecode(d.pub)));
});

test('verifyLease accepts a good lease, rejects tampered, other device, unpinned kid, wrong key',()=>{
  const dev='d'.repeat(64);
  const good=mkLease({device_id:dev});
  const r=L.verifyLease(good,pinned,dev,T0+10);assert.equal(r.ok,true);assert.equal(r.payload.activation_id,'act_1');
  const [p,s]=good.split('.');
  const tampered=L.b64uEncode(utf8(JSON.stringify(Object.assign(JSON.parse(Buffer.from(L.b64uDecode(p)).toString()),{lease_expires_at:T0+999999999}))))+'.'+s;
  assert.equal(L.verifyLease(tampered,pinned,dev,T0+10).reason,'bad_signature');
  assert.equal(L.verifyLease(good,pinned,'e'.repeat(64),T0+10).reason,'device_mismatch');
  assert.equal(L.verifyLease(mkLease({device_id:dev,kid:'other'}),pinned,dev,T0+10).reason,'unknown_kid');
  const rogue=nacl.sign.keyPair();
  assert.equal(L.verifyLease(mkLease({device_id:dev},rogue),pinned,dev,T0+10).reason,'bad_signature');
  assert.equal(L.verifyLease('garbage',pinned,dev,T0).reason,'malformed');
  assert.equal(L.verifyLease(mkLease({device_id:dev,status:'revoked'}),pinned,dev,T0+10).reason,'bad_lease_content');
});

test('verifyLease time checks: not_before, lease expiry, license expiry (exact boundaries)',()=>{
  const dev='d'.repeat(64);
  const t=mkLease({device_id:dev,lease_expires_at:T0+100,license_expires_at:T0+50});
  assert.equal(L.verifyLease(t,pinned,dev,T0+49).ok,true);
  const a=L.verifyLease(t,pinned,dev,T0+50);assert.equal(a.ok,false);assert.equal(a.reason,'license_expired');assert.ok(a.payload);
  const t2=mkLease({device_id:dev,lease_expires_at:T0+100});
  assert.equal(L.verifyLease(t2,pinned,dev,T0+100).reason,'lease_expired');
  const t3=mkLease({device_id:dev,not_before:T0+5000,issued_at:T0+5000});
  assert.equal(L.verifyLease(t3,pinned,dev,T0).reason,'not_yet_valid');
});

test('activate stores lease, masks the key and never persists it in clear',()=>{
  const e=mkEnv();e.queue.push(e.okResp());
  const r=e.call(e.client.activate,KEY,'Taller');
  assert.equal(r.ok,true);
  const raw=JSON.stringify(e.storage._m);
  assert.ok(!raw.includes(KEY));assert.ok(!raw.includes('ABCD-EFGH'));assert.ok(raw.includes('PQRS'));
  const st=e.client.status();assert.equal(st.state,'valid');assert.equal(st.keyLast4,'PQRS');assert.equal(st.plan,'individual');
  const req=e.reqs[0];assert.equal(req.method,'POST');assert.equal(req.path,'/v1/activate');
  const body=JSON.parse(req.body);assert.equal(body.license_key,KEY);assert.equal(body.device_label,'Taller');
  assert.equal(body.device_pub,e.client.getDevice().pub);assert.equal(body.app_version,'0.9.1');
  assert.deepEqual(Object.keys(body).sort(),['app_version','device_label','device_pub','license_key','request_id']);
  assert.ok(nacl.sign.detached.verify(utf8(L.canonicalString('POST','/v1/activate',req.body,req.headers['X-Timestamp'],req.headers['X-Nonce'])),L.b64uDecode(req.headers['X-Signature']),L.b64uDecode(body.device_pub)));
});

test('activate default label is Illustrator',()=>{
  const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  assert.equal(JSON.parse(e.reqs[0].body).device_label,'Illustrator');
});

test('idempotent retry reuses request_id for the same attempt; success rotates it',()=>{
  const e=mkEnv();
  e.queue.push({err:{kind:'timeout'}});e.queue.push(e.okResp());
  const r1=e.call(e.client.activate,KEY,'x');assert.equal(r1.ok,false);assert.equal(r1.code,'service_unavailable');
  e.call(e.client.activate,KEY,'x');
  const ids=e.reqs.map(r=>JSON.parse(r.body).request_id);
  assert.equal(ids[0],ids[1]);
  assert.notEqual(e.reqs[0].headers['X-Nonce'],e.reqs[1].headers['X-Nonce']);
  const e2=mkEnv();e2.queue.push(e2.errResp(404,'invalid_license'));e2.queue.push(e2.errResp(404,'invalid_license'));
  e2.call(e2.client.activate,KEY,'');e2.call(e2.client.activate,'SUBF-0000-0000-0000-0000','');
  assert.notEqual(JSON.parse(e2.reqs[0].body).request_id,JSON.parse(e2.reqs[1].body).request_id);
});

test('activate rejects a lease with unpinned kid or other device and stores nothing',()=>{
  const e=mkEnv();
  e.queue.push(e.okResp({kid:'evil'}));
  let r=e.call(e.client.activate,KEY,'');assert.equal(r.ok,false);assert.equal(r.code,'lease_rejected');
  assert.equal(e.client.status().state,'not_activated');
  e.queue.push(e.okResp({device_id:'f'.repeat(64)}));
  r=e.call(e.client.activate,KEY,'');assert.equal(r.code,'lease_rejected');
  assert.equal(e.client.status().state,'not_activated');
});

test('activate error codes map to Spanish messages; device_limit_reached carries devices',()=>{
  const e=mkEnv();
  e.queue.push(e.errResp(409,'device_limit_reached',{max_devices:1,devices:[{label:'PC-A',device_id:'ab..cd'}]}));
  const r=e.call(e.client.activate,KEY,'');
  assert.equal(r.code,'device_limit_reached');assert.match(r.message,/límite de equipos/i);assert.match(r.message,/PC-A/);
  for(const [st,code,re] of [[404,'invalid_license',/no es válida/i],[403,'license_expired',/vencid/i],[403,'license_suspended',/suspendid/i],[403,'license_revoked',/revocad/i],[401,'stale_timestamp',/reloj/i],[429,'rate_limited',/intentos|espera/i]]){
    const x=mkEnv();x.queue.push(x.errResp(st,code));const rr=x.call(x.client.activate,KEY,'');
    assert.equal(rr.code,code);assert.match(rr.message,re);
  }
});

test('failed activate does not damage an existing valid lease',()=>{
  const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.queue.push(e.errResp(404,'invalid_license'));e.call(e.client.activate,'SUBF-0000-0000-0000-0000','');
  assert.equal(e.client.status().state,'valid');
});

test('evaluateState: valid, expiry, offline window and not_activated',()=>{
  const e=mkEnv();assert.equal(e.client.status().state,'not_activated');
  e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.now=T0+3600;assert.equal(e.client.status().state,'valid');
  e.queue.push({err:{kind:'network'}});const rr=e.call(e.client.renew);assert.equal(rr.code,'service_unavailable');
  let s=e.client.status();assert.equal(s.state,'valid_offline');assert.match(s.message,/puedes seguir trabajando/i);assert.equal(s.until,T0+7*86400);
  e.now=T0+7*86400-1;assert.equal(e.client.status().state,'valid_offline');
  e.now=T0+7*86400;s=e.client.status();assert.equal(s.state,'service_unavailable');
  assert.equal(L.isActionAllowed('generateOrder',s.state),false);
});

test('expired without outage attempt reports expired; license expiry caps the lease',()=>{
  const e=mkEnv();e.queue.push(e.okResp({lease_expires_at:T0+200,license_expires_at:T0+100}));e.call(e.client.activate,KEY,'');
  e.now=T0+100;assert.equal(e.client.status().state,'expired');
});

test('clock rollback is detected vs last local time and vs server time',()=>{
  const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.now=T0+86400;assert.equal(e.client.status().state,'valid');
  e.now=T0+86400-30;assert.equal(e.client.status().state,'valid');
  e.now=T0+86400-120;let s=e.client.status();assert.equal(s.state,'clock_rollback');assert.match(s.message,/reloj/i);
  assert.equal(L.isActionAllowed('generateOrder',s.state),false);
  const e2=mkEnv();e2.queue.push(e2.okResp({issued_at:T0+10000,not_before:T0}));e2.now=T0;
  e2.call(e2.client.activate,KEY,'');e2.now=T0-1000;assert.equal(e2.client.status().state,'clock_rollback');
});

test('rollback recovers after a successful online renew',()=>{
  const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.now=T0+86400;e.client.status();e.now=T0+86400-1000;assert.equal(e.client.status().state,'clock_rollback');
  e.queue.push(e.okResp({issued_at:e.now,not_before:e.now,lease_expires_at:e.now+7*86400,server_time:e.now}));
  assert.equal(e.call(e.client.renew).ok,true);assert.equal(e.client.status().state,'valid');
});

test('renew success refreshes the lease',()=>{
  const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.now=T0+2*86400;e.queue.push(e.okResp({issued_at:e.now,not_before:e.now,lease_expires_at:e.now+7*86400}));
  const r=e.call(e.client.renew);assert.equal(r.ok,true);
  assert.equal(JSON.parse(e.reqs[1].body).activation_id,'act_1');assert.equal(e.reqs[1].path,'/v1/renew');
  assert.equal(e.client.status().until,T0+9*86400);
});

test('outage classification: network, timeout, 5xx, non-JSON never clear a valid lease',()=>{
  for(const resp of [{err:{kind:'network'}},{err:{kind:'timeout'}},{status:503,body:'{"error":{"code":"server_error"}}'},{status:200,body:'<html>portal</html>'},{status:404,body:'<html>nope</html>'},{status:502,body:''}]){
    const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
    e.queue.push(resp);const r=e.call(e.client.renew);
    assert.equal(r.code,'service_unavailable');
    assert.equal(e.client.status().state,'valid_offline');
    assert.ok(JSON.parse(e.storage.getItem('subliflow.license.v1')).lease);
  }
});

test('revoked/suspended/expired/activation_not_found on renew clear the lease but keep device keys',()=>{
  for(const [st,code,state] of [[403,'license_revoked','invalid'],[403,'license_suspended','invalid'],[403,'license_expired','expired'],[404,'activation_not_found','invalid']]){
    const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
    const dev=e.client.getDevice().pub;
    e.queue.push(e.errResp(st,code));const r=e.call(e.client.renew);
    assert.equal(r.code,code);
    const saved=JSON.parse(e.storage.getItem('subliflow.license.v1'));
    assert.ok(!saved.lease);assert.ok(!saved.activation_id);assert.equal(saved.device.pub,dev);
    const s=e.client.status();assert.equal(s.state,state);assert.equal(s.reason,code);assert.equal(L.isActionAllowed('generateOrder',s.state),false);
  }
});

test('transient errors on renew (clock, rate limit, bad signature) keep the lease',()=>{
  for(const [st,code] of [[401,'stale_timestamp'],[409,'clock_rollback_detected'],[429,'rate_limited'],[401,'invalid_signature'],[422,'bad_request'],[401,'replayed_nonce']]){
    const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
    e.queue.push(e.errResp(st,code,{server_time:T0}));e.call(e.client.renew);
    assert.ok(['valid','valid_offline'].includes(e.client.status().state),code);
  }
});

test('deactivate clears the lease on success and when activation is already gone; keeps it on outage',()=>{
  let e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.queue.push({status:200,body:JSON.stringify({activation_id:'act_1',status:'deactivated',server_time:T0})});
  assert.equal(e.call(e.client.deactivate).ok,true);assert.equal(e.client.status().state,'not_activated');
  assert.equal(e.reqs[1].path,'/v1/deactivate');
  e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.queue.push(e.errResp(404,'activation_not_found'));e.call(e.client.deactivate);assert.equal(e.client.status().state,'not_activated');
  e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.queue.push({err:{kind:'network'}});const r=e.call(e.client.deactivate);
  assert.equal(r.code,'service_unavailable');assert.ok(['valid','valid_offline'].includes(e.client.status().state));
});

test('renewal policy: due when never renewed, older than 24h, or last attempt failed; renewIfDue honors it',()=>{
  const e=mkEnv();assert.equal(e.client.shouldRenew(),false);
  e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');
  e.now=T0+3600;assert.equal(e.client.shouldRenew(),false);
  e.call(e.client.renewIfDue,false);assert.equal(e.reqs.length,1);
  e.now=T0+86400;assert.equal(e.client.shouldRenew(),true);
  e.queue.push(e.okResp({issued_at:e.now,not_before:e.now,lease_expires_at:e.now+7*86400}));
  e.call(e.client.renewIfDue,false);assert.equal(e.reqs.length,2);
  e.call(e.client.renewIfDue,true);assert.equal(e.reqs.length,3);
});

test('status/renew with no activation does not touch the network',()=>{
  const e=mkEnv();const r=e.call(e.client.renew);assert.equal(r.ok,false);assert.equal(r.code,'not_activated');assert.equal(e.reqs.length,0);
});

test('requests only contain allowed fields and no design/order data',()=>{
  const e=mkEnv();e.queue.push(e.okResp());e.call(e.client.activate,KEY,'');e.queue.push(e.okResp());e.call(e.client.renew);
  assert.deepEqual(Object.keys(JSON.parse(e.reqs[1].body)),['activation_id']);
});

test('isActionAllowed: free actions always; others only valid/valid_offline',()=>{
  for(const a of ['status','orderStatus','modelStatus','validate','select','save','open','exportModel','return','cancelModelEdit','clear'])
    for(const s of ['not_activated','expired','invalid','clock_rollback','service_unavailable','valid'])assert.equal(L.isActionAllowed(a,s),true,a+s);
  for(const a of ['assign','preview','generateOrder','reviewOrder','loadCsv','newModel','importModel','useModel'])
    for(const [s,ok] of [['valid',true],['valid_offline',true],['not_activated',false],['expired',false],['invalid',false],['clock_rollback',false],['service_unavailable',false],[undefined,false]])
      assert.equal(L.isActionAllowed(a,s),ok,a+s);
  assert.equal(L.isActionAllowed('generateOrder',{state:'valid'}),true);
});

test('gate message explains why an action is blocked (Spanish)',()=>{
  assert.match(L.blockedMessage({state:'not_activated',message:''}),/licencia/i);
  assert.match(L.blockedMessage({state:'expired',message:'Tu licencia está vencida.'}),/vencida/);
});

test('corrupt storage yields a fresh device and not_activated',()=>{
  const st=memStorage();st.setItem('subliflow.license.v1','{not json');
  const e=mkEnv({storage:st});assert.equal(e.client.status().state,'not_activated');assert.ok(e.client.getDevice().deviceId);
});

test('vendored libraries match the checksums recorded in panel/vendor/README.md',()=>{
  const readme=fs.readFileSync(__dirname+'/../panel/vendor/README.md','utf8');
  for(const f of ['nacl-fast.min.js','sha256.min.js','dtf-verifier.dll']){
    const h=crypto.createHash('sha256').update(fs.readFileSync(__dirname+'/../panel/vendor/'+f)).digest('hex');
    assert.ok(readme.includes(h),f);
  }
});

test('panel scripts stay ES5 (no arrows, let/const, classes, template literals)',()=>{
  for(const f of ['license.js','license-config.js','license-ui.js']){
    const s=fs.readFileSync(__dirname+'/../panel/'+f,'utf8');
    assert.ok(!/=>|\blet\s|\bconst\s|\bclass\s|`/.test(s),f);
  }
});

test('evaluateState exposes maxDevices and lastCheckAt for the Licencia view',()=>{
  const st=L.evaluateState({license:{max_devices:2},last_renew_ok_at:1234,key_last4:'ABCD'},2000,{});
  assert.equal(st.maxDevices,2);assert.equal(st.lastCheckAt,1234);
  const none=L.evaluateState(null,2000,{});assert.equal(none.maxDevices,0);assert.equal(none.lastCheckAt,0);
});
