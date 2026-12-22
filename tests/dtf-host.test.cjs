const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
const pinned=publicKey.export({format:'der',type:'spki'}).subarray(-32).toString('base64url');
function sign(claims){const raw=Buffer.from(JSON.stringify({...claims,kid:'test'}));return raw.toString('base64url')+'.'+crypto.sign(null,raw,privateKey).toString('base64url');}
const paid=sign({v:1,plan:'individual',status:'active',not_before:0,lease_expires_at:4102444800,license_expires_at:4102444800});

function fixture(){
 const docs=[],app={documents:docs,redraw(){}};
 const items=[],files=new Map();let target=null;
 function document(name,width=400,height=400){
  const d={name,typename:'Document',documentColorSpace:'RGB',artboards:[{artboardRect:[0,height,width,0]}],selection:[]};
  d.artboards.setActiveArtboardIndex=()=>{};
  d.layers=[{typename:'Layer',parent:d,children:[]}];
  d.exportFile=(destination,_format,options)=>{
   d.exportOptions=options;
   const b=d.artboards[0].artboardRect;
   const w=Math.round((b[2]-b[0])*options.horizontalScale/100),h=Math.round((b[1]-b[3])*options.verticalScale/100);
   files.set(destination.fsName+'.png',png(w,h,d.opaque?2:6).toString('latin1'));
  };
  d.activate=()=>{app.activeDocument=d;};
  d.close=()=>{docs.splice(docs.indexOf(d),1);};
  docs.push(d);d.activate();return d;
 }
 function path(name,owner,box){
  const item={name,typename:'PathItem',parent:owner,visibleBounds:box.slice(),geometricBounds:box.slice(),tags:[]};
  item.duplicate=layer=>path(name,layer,item.visibleBounds);
  item.resize=(x,y)=>{item.visibleBounds=item.visibleBounds.map((v,i)=>v*(i%2?y:x)/100);};
  item.translate=(x,y)=>{item.visibleBounds=item.visibleBounds.map((v,i)=>v+(i%2?y:x));};
  owner.children.push(item);items.push(item);return item;
 }
 const master=document('Diseños.ai');
 const a=path('Escudo',master.layers[0],[10,70,70,40]);
 const b=path('Logo',master.layers[0],[30,20,50,0]);
 master.selection=[a,b];
 docs.add=(space,width,height)=>document('DTF generado',width,height);
 function File(name){
  const path=String(name),separator=path.lastIndexOf('/');
  this.fsName=path;this.name=path.slice(separator+1);
  this.parent={fsName:path.slice(0,separator),toString:()=> 'panel'};
  Object.defineProperty(this,'exists',{get:()=>files.has(path)||/^panel\//.test(path)});
  let cursor=0;
  this.open=mode=>{if(mode==='w')files.set(path,'');return files.has(path);};
  this.close=()=>true;
  this.read=count=>{const out=files.get(path).slice(cursor,cursor+count);cursor+=out.length;return out;};
  this.write=chunk=>{files.set(path,files.get(path)+chunk);return true;};
  this.remove=()=>files.delete(path);
  this.rename=leaf=>{const next=path.slice(0,separator+1)+leaf;if(files.has(next))return false;files.set(next,files.get(path));files.delete(path);return true;};
 }
 File.saveDialog=()=>target?new File(target):null;
 function ExternalObject(path){
  assert.equal(path,'lib:panel/vendor/dtf-verifier.dll');
  this.unload=()=>{};
  this.authorize=(token,kid,key,challenge)=>{
   assert.equal(kid,'test');
   assert.equal(key,pinned);
   const parts=token.split('.');
   if(parts.length!==2)return false;
   const raw=Buffer.from(parts[0],'base64url');
   if(!crypto.verify(null,raw,publicKey,Buffer.from(parts[1],'base64url')))return false;
   const c=JSON.parse(raw);
   const now=Math.floor(Date.now()/1000);
   if(c.purpose==='generate_dtf')return Boolean(challenge&&c.request_id===challenge&&c.iat<=now+30&&c.exp>now&&c.exp-c.iat===90);
   return c.plan==='individual'&&c.status==='active'&&c.not_before<=now&&c.lease_expires_at>now&&c.license_expires_at>now;
  };
 }
 const context=vm.createContext({app,File,ExternalObject,ExportType:{PNG24:1},ExportOptionsPNG24:function(){},DocumentColorSpace:{RGB:'RGB'},Transformation:{CENTER:'center'},ElementPlacement:{PLACEATEND:'end'},SaveOptions:{DONOTSAVECHANGES:'discard'}});
 context.$={fileName:'panel/host.jsx',global:context,evalFile(file){
  if(file.fsName==='panel/license-config.js'){context.SFLicenseConfig={pinnedKeys:{test:pinned}};return;}
  const pathname=/^panel\/data\//.test(file.fsName)?file.fsName.replace('panel/data/','src/core/'):file.fsName;
  vm.runInContext(fs.readFileSync(pathname,'utf8'),context);
 }};
 vm.runInContext(fs.readFileSync('panel/host.jsx','utf8'),context);
 function dispatch(action,settings,authorization=paid){
  if(action==='dtfArrange')settings={...settings,authorization};
  const result=JSON.parse(context.SFPanel.dispatch(action,'',null,settings||null));
  assert.equal(context.SFDtf,undefined);
  return result;
 }
 return {app,master,items,files,dispatch,savePath(value){target=value;}};
}
const point=72/25.4;

test('acomoda varios diseños con cantidad y medida reales en una mesa independiente',()=>{
 const {app,master,dispatch}=fixture();
 const original=master.selection.map(item=>item.visibleBounds.slice());
 const capture=dispatch('dtfCapture');
 assert.equal(capture.ok,true,capture.message);
 assert.deepEqual(capture.dtfDesigns.map(x=>x.label),['Escudo','Logo']);
 const designs=capture.dtfDesigns.map((x,i)=>({id:x.id,widthMm:i===0?30:20,quantity:i===0?2:1}));
 const result=dispatch('dtfArrange',{designs,widthMm:80,heightMm:75,marginMm:5,gapMm:4});
 assert.equal(result.ok,true,result.message);
 assert.equal(result.dtfArranged,true);
 assert.notEqual(app.activeDocument,master);
 const sizes=app.activeDocument.layers[0].children.map(item=>{const b=item.visibleBounds;return [Math.round((b[2]-b[0])/point),Math.round((b[1]-b[3])/point)];});
 assert.deepEqual(sizes.sort(),[[20,20],[30,15],[30,15]]);
 assert.deepEqual(master.selection.map(item=>item.visibleBounds),original);
 const cancelled=dispatch('dtfExport');
 assert.equal(cancelled.ok,false);
 assert.match(cancelled.message,/cancelada/i);
});

test('rechaza falta de selección, un pedido fuera de la mesa y el documento incorrecto',()=>{
 const {app,master,dispatch}=fixture();
 const selections=master.selection;master.selection=[];
 assert.match(dispatch('dtfCapture').message,/selecciona/i);
 master.selection=selections;
 const capture=dispatch('dtfCapture');
 const designs=capture.dtfDesigns.map(x=>({id:x.id,widthMm:60,quantity:4}));
 assert.match(dispatch('dtfArrange',{designs,widthMm:55,heightMm:55,marginMm:5,gapMm:5}).message,/no cabe/i);
 assert.equal(app.documents.length,1);
 assert.equal(app.activeDocument,master);
 assert.match(dispatch('dtfExport').message,/mesa DTF/i);
});


function png(width,height,type=6){
 const header=Buffer.alloc(13);
 header.writeUInt32BE(width,0);header.writeUInt32BE(height,4);header[8]=8;header[9]=type;
 function chunk(name,bytes){
  const id=Buffer.from(name),len=Buffer.alloc(4),crc=Buffer.alloc(4);
  len.writeUInt32BE(bytes.length);
  let value=-1;
  for(const byte of Buffer.concat([id,bytes])){
   value^=byte;
   for(let bit=0;bit<8;bit++)value=(value>>>1)^((value&1)?0xedb88320:0);
  }
  crc.writeUInt32BE((value^-1)>>>0);
  return Buffer.concat([len,id,bytes,crc]);
 }
 const data=Buffer.alloc((width*(type===6?4:3)+1)*height);
 return Buffer.concat([
  Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',header),
  chunk('IDAT',require('node:zlib').deflateSync(data)),chunk('IEND',Buffer.alloc(0))
 ]);
}
function prepareExport(f){
 const capture=f.dispatch('dtfCapture');
 const designs=capture.dtfDesigns.map(x=>({id:x.id,widthMm:5,quantity:1}));
 const result=f.dispatch('dtfArrange',{designs,widthMm:20,heightMm:15,marginMm:1,gapMm:2});
 assert.equal(result.ok,true,result.message);
 return f.app.activeDocument;
}
test('exporta PNG transparente de tamaño real y no sobrescribe archivos',()=>{
 const f=fixture();
 const sheet=prepareExport(f);
 f.savePath('/exports/Mesa DTF.png');
 const result=f.dispatch('dtfExport');
 assert.equal(result.ok,true,result.message);
 assert.equal(sheet.exportOptions.artBoardClipping,true);
 assert.equal(sheet.exportOptions.transparency,true);
 const path='/exports/Mesa DTF.png';
 assert.deepEqual([...f.files.keys()],[path]);
 const rendered=Buffer.from(f.files.get(path),'latin1');
 assert.equal(rendered[25],6);
 assert.equal(rendered.readUInt32BE(16),236);
 assert.equal(rendered.readUInt32BE(20),177);
 const size=rendered.indexOf('pHYs')+4;
 assert.equal(rendered.readUInt32BE(size),11811);
 assert.equal(rendered.readUInt32BE(size+4),11811);
 assert.equal(rendered[size+8],1);
 assert.match(f.dispatch('dtfExport').message,/PNG existente/i);
 assert.equal(f.files.get(path),rendered.toString('latin1'));
});
test('no publica PNG sin transparencia ni exporta una mesa redimensionada',()=>{
 const f=fixture();
 const sheet=prepareExport(f);
 f.savePath('/exports/Salida.png');
 sheet.opaque=true;
 assert.match(f.dispatch('dtfExport').message,/alfa/i);
 assert.equal(f.files.size,0);
 sheet.artboards[0].artboardRect[2]+=2;
 assert.match(f.dispatch('dtfExport').message,/medidas.*cambiaron/i);
 assert.equal(f.files.size,0);
});

test('rejects rows from a previous selection in the same document',()=>{
 const {app,master,dispatch}=fixture();
 const previous=dispatch('dtfCapture');
 master.selection=[master.selection[1]];
 const current=dispatch('dtfCapture');
 const settings={widthMm:80,heightMm:75,marginMm:5,gapMm:4};
 const stale=dispatch('dtfArrange',{...settings,designs:[{id:previous.dtfDesigns[0].id,widthMm:30,quantity:2}]});
 assert.equal(stale.ok,false);
 assert.match(stale.message,/selección DTF cambió/i);
 assert.equal(app.documents.length,1);
 const fresh=dispatch('dtfArrange',{...settings,designs:[{id:current.dtfDesigns[0].id,widthMm:20,quantity:1}]});
 assert.equal(fresh.dtfArranged,true,fresh.message);
 assert.deepEqual(app.activeDocument.layers[0].children.map(item=>item.name),['Logo']);
});

test('requires a server generation permit before creating a DTF sheet',()=>{
 const {app,dispatch}=fixture();
 const capture=dispatch('dtfCapture');
 const designs=capture.dtfDesigns.map(x=>({id:x.id,widthMm:5,quantity:1}));
 const result=dispatch('dtfArrange',{designs,widthMm:20,heightMm:15,marginMm:1,gapMm:2},null);
 assert.equal(result.ok,false);
 assert.match(result.message,/autorización/i);
 assert.equal(app.documents.length,1);
});

test('a signed free permit is bound to one native DTF sheet',()=>{
 const {app,master,dispatch}=fixture();
 const capture=dispatch('dtfCapture');
 const designs=capture.dtfDesigns.map(x=>({id:x.id,widthMm:5,quantity:1}));
 const settings={designs,widthMm:20,heightMm:15,marginMm:1,gapMm:2};
 const request=dispatch('dtfPrepare');
 assert.equal(request.ok,true,request.message);
 assert.equal(dispatch('dtfPrepare').challenge,request.challenge);
 const now=Math.floor(Date.now()/1000);
 const claims={v:1,purpose:'generate_dtf',request_id:request.challenge,iat:now,exp:now+90};
 const permit=sign(claims);
 for(const token of [
  sign({...claims,request_id:'dtf_wrong_challenge'}),
  sign({...claims,iat:0,exp:90}),
  sign({v:1,plan:'free',status:'active',not_before:0,lease_expires_at:4102444800,license_expires_at:4102444800}),
  permit.split('.')[0]+'.'+Buffer.alloc(64).toString('base64url')
 ]){
  assert.equal(dispatch('dtfArrange',settings,token).ok,false);
  assert.equal(app.documents.length,1);
 }
 assert.equal(dispatch('dtfArrange',settings,permit).dtfArranged,true);
 master.activate();
 assert.equal(dispatch('dtfArrange',settings,permit).ok,false);
 assert.equal(app.documents.length,2);
});
