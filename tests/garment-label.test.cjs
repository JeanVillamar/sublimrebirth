const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const pt=72/25.4,binding='SUBLIFLOW_BINDING_V1',labelName='Etiqueta integrada',role='garmentLogo';
const coreFiles=['compat','csv','layout','artboards','order','preview-layout','model','job'];
const modelSource=`var SFSizeRegistry={schemaVersion:1,sizes:[]};
for(var i=0;i<2;i++){
 var pieces=[],w=400+i*20,h=500+i*20;
 for(var j=0;j<3;j++){
  var key=['FRENTE','ESPALDA','MANGA'][j],corners=[[0,0],[w,0],[w,-h],[0,-h]],nodes=[];
  for(var c=0;c<4;c++)nodes.push({anchor:corners[c],left:corners[c],right:corners[c]});
  pieces.push({key:key,nodes:nodes,boundsPt:[0,0,w,-h],copies:j===2?2:1,rotation:j===0&&i===1?90:0});
 }
 SFSizeRegistry.sizes.push({size:['08','12'][i],pieces:pieces});
}`;
function fixture({reopenLogo=false,privateLabel=false,missingLabel=false,picker='png',pantsModel=false,nativeText=false}={}){
 const docs=[],saved=new Map(),fonts=[{name:'Arial-BoldMT',family:'Arial',style:'Bold'},{name:'ArialMT',family:'Arial',style:'Regular'}, {name:'Brand-Medium',family:'Brand',style:'Medium'}];
 fonts.getByName=name=>{const font=fonts.find(f=>f.name===name);if(!font)throw Error('Missing font');return font;};
 const app={documents:docs,redraw(){},textFonts:fonts,open(f){const d=saved.get(f.fsName);if(!docs.includes(d))docs.push(d);d.activate();return d;}};
 let labelFileChecks=0,dialogs=0;
 const pngHeader='\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR\x00\x00\x00P\x00\x00\x00(';
 const ab=[0,0,600,-700];
 function collect(items,add){return Object.assign(items,{add,getByName(name){const found=items.find(i=>i.name===name);if(!found)throw Error('Missing '+name);return found;}});}
 function descendants(p){return p.children.flatMap(child=>[child,...descendants(child)]);}
 function item(typename,parent,where='end'){
  const p={typename,parent,name:'',children:[],position:[0,0],box:[0,0,80,-40],pathPoints:[],contents:'',kind:'point',textRanges:[],textRange:{characterAttributes:{}}};
  p.tags=collect([],()=>{const t={remove(){p.tags.splice(p.tags.indexOf(t),1);}};p.tags.push(t);return t;});
  p.remove=()=>{const doc=docs.find(d=>descendants(d).includes(p));if(doc&&Array.isArray(doc.selection))doc.selection=doc.selection.filter(x=>x!==p&&!descendants(p).includes(x));p.parent.children.splice(p.parent.children.indexOf(p),1);p.parent=null;};
  if(typename==='PlacedItem')p.embed=()=>{
   const d=app.activeDocument,parent=p.parent,raster=item('RasterItem',parent);
   raster.embedded=picker!=='linked';
   d.selection=[raster];p.remove();p.embed=()=>{throw Error('Consumed handle');};
   if(picker==='embed-error')throw Error('Error leyendo '+p.file.fsName);
   // Illustrator consumes the placed handle and does not return the resulting raster.
  };
  if(nativeText&&typename==='TextFrame')Object.defineProperty(p,'characters',{get(){const overrides=p.textRange.characterOverrides??=[];return Array.from(p.contents,(character,index)=>({contents:character,characterAttributes:overrides[index]??={...p.textRange.characterAttributes}}));}});
 const collections={layers:'Layer',groupItems:'GroupItem',pathItems:'PathItem',textFrames:'TextFrame',placedItems:'PlacedItem'};
  Object.defineProperty(p,'pageItems',{get:()=>descendants(p).filter(x=>x.typename!=='Layer')});
  for(const [plural,type] of Object.entries(collections))Object.defineProperty(p,plural,{get:()=>collect(descendants(p).filter(x=>x.typename===type),()=>{const added=item(type,p,'begin');if(type==='Layer')(typename==='Document'?p:app.activeDocument).activeLayer=added;return added;})});
  Object.defineProperties(p,{geometricBounds:{get(){
   if(p.pathPoints.length){const pts=p.pathPoints.flatMap(n=>[n.anchor,n.leftDirection,n.rightDirection]);return [Math.min(...pts.map(a=>a[0])),Math.max(...pts.map(a=>a[1])),Math.max(...pts.map(a=>a[0])),Math.min(...pts.map(a=>a[1]))];}
   const size=p.textRange.characterAttributes.size||12;
   const attrs=p.textRange.characterAttributes,glyphRatio=nativeText?.1:1;
   return typename==='TextFrame'?[p.position[0],p.position[1],p.position[0]+p.contents.length*size*.6*glyphRatio*(attrs.horizontalScale||100)/100,p.position[1]-size*glyphRatio*(attrs.verticalScale||100)/100]:p.box.slice();
  }},visibleBounds:{get:()=>p.geometricBounds}});
  p.setEntirePath=coords=>{p.pathPoints=coords.map(a=>({anchor:[...a],leftDirection:[...a],rightDirection:[...a]}));};
  function transform(fn){
   const a=fn(p.box[0],p.box[1]),b=fn(p.box[2],p.box[3]);p.box=[Math.min(a[0],b[0]),Math.max(a[1],b[1]),Math.max(a[0],b[0]),Math.min(a[1],b[1])];
   p.position=fn(...p.position);for(const n of p.pathPoints)for(const k of ['anchor','leftDirection','rightDirection'])n[k]=fn(...n[k]);for(const child of p.children)child.transform(fn);
  }
  p.transform=transform;p.translate=(x,y)=>transform((a,b)=>[a+x,b+y]);p.rotate=()=>transform((x,y)=>[-y,x]);p.resize=(x,y)=>{transform((a,b)=>[a*x/100,b*y/100]);if(nativeText&&typename==='TextFrame'){const attrs=p.textRange.characterAttributes,requested=attrs.size*x/100;if(requested<=1296)attrs.size=requested;}};
  function insert(target,placement){placement==='begin'?target.children.unshift(p):target.children.push(p);}
  p.move=(target,placement)=>{p.parent.children.splice(p.parent.children.indexOf(p),1);p.parent=target;insert(target,placement);};p.zOrder=()=>p.move(p.parent,'begin');
  p.duplicate=(target,placement)=>{
   const out=item(typename,target,placement);for(const k of ['name','position','box','pathPoints','contents','textRange','closed','clipped','clipping','filled','stroked','fillColor','embedded','hidden'])out[k]=structuredClone(p[k]);
   for(const t of p.tags)Object.assign(out.tags.add(),{name:t.name,value:t.value});for(const child of p.children)child.duplicate(out,'end');return out;
  };
  if(parent)insert(parent,where);return p;
 }
 docs.add=(colorSpace='RGB')=>{
  const d=item('Document');d.name='synthetic.ai';d.documentColorSpace=colorSpace;d.selection=[];d.layers.add();
  d.artboards=[{artboardRect:ab.slice()}];d.artboards.add=r=>d.artboards.push({artboardRect:r});d.artboards.setActiveArtboardIndex=()=>{};
  d.activate=()=>{app.activeDocument=d;};d.close=()=>docs.splice(docs.indexOf(d),1);d.saveAs=f=>saved.set(f.fsName,d);docs.push(d);d.activate();return d;
 };
 const source=docs.add(),layer=source.layers[0];
 function bind(p,r){Object.assign(p.tags.add(),{name:binding,value:r});return p;}
 const pieces=Object.fromEntries(['front','back','sleeveLeft','sleeveRight'].map(r=>[r,bind(item('PathItem',layer),r)]));
 for(const p of Object.values(pieces)){p.setEntirePath([[0,0],[80,0],[80,-40],[0,-40]]);p.closed=true;}
 for(const r of ['name','number']){const p=bind(item('TextFrame',layer),r);p.contents='X';p.position=[40,-12];}
 const logo=item('RasterItem',layer);logo.embedded=true;logo.name='synthetic logo';
 function File(path){this.fsName=String(path);this.name=this.fsName.split('/').pop();if(this.name==='garment-label.jsxinc')labelFileChecks++;this.exists=!(missingLabel&&this.name==='garment-label.jsxinc')&&(saved.has(this.fsName)||/\.(jsx|jsxinc|js)$/.test(this.fsName));this.parent={parent:'.',toString:()=> 'panel'};}
 File.saveDialog=()=>new File('copy.ai');
 File.openDialog=(_title,filter)=>{
  if(filter!=='*.png')return new File('portable.ai');
  dialogs++;if(picker==='cancel')return null;
  const f=new File('C:/private/asset.png');f.exists=true;f.open=()=>f.encoding==='BINARY';f.read=n=>(picker==='invalid'?'Not PNG':pngHeader).slice(0,n);f.close=()=>{};return f;
 };
 if(reopenLogo){bind(logo,role);source.saveAs(new File('portable.ai'));source.close();app.activeDocument=null;}
 const context=vm.createContext({app,File,PointType:{},TextType:{POINTTEXT:'point',AREATEXT:'area'},Transformation:{CENTER:'center'},ZOrderMethod:{BRINGTOFRONT:'front'},ElementPlacement:{PLACEATEND:'end',PLACEATBEGINNING:'begin'},SaveOptions:{DONOTSAVECHANGES:'discard'},DocumentColorSpace:{CMYK:'CMYK'},CMYKColor:function(){},RGBColor:function(){},IllustratorSaveOptions:function(){}});
 const aliases=Object.fromEntries(coreFiles.map(n=>['panel/data/'+n+'.js','src/core/'+n+'.js']));
 const model=pantsModel?JSON.stringify({schemaVersion:1,name:'Shirt and shorts',sizes:['S','M'].map((size,i)=>({size,
  pieces:['FRENTE','ESPALDA','MANGA_IZQ','MANGA_DER','PANTALON_IZQ','PANTALON_DER'].map(key=>{
   const width=400+i*20,height=500+i*20,corners=[[0,0],[width,0],[width,-height],[0,-height]];
   return {key,copies:1,rotation:0,boundsPt:[0,0,width,-height],nodes:corners.map(anchor=>({smooth:false,anchor,left:anchor,right:anchor}))};
  })}))}):null;
 const stubs={'panel/data/moldes-hombre.jsxinc':modelSource,'panel/models.jsxinc':model?
  `var SFModels={fromDocument:function(){return ${model};},writeDocument:function(){}};`:
  'var SFModels={fromDocument:function(){return null;}};'};
 context.$={fileName:'panel/host.jsx',global:context,evalFile(f){
  const code=stubs[f.fsName]||fs.readFileSync(aliases[f.fsName]||f.fsName,'utf8');
  // Model private declarations only for this module; this is not an ExtendScript emulator.
  vm.runInContext(privateLabel&&f.name==='garment-label.jsxinc'?`(function(){\n${code}\n})();`:code,context,{filename:f.fsName});
 }};
 context.$.evalFile(new File('panel/host.jsx'));
 const settings={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'fast',orderText:'nombre,numero,talla,cantidad\nAna,07,08,1\nLuis,09,12,1'};
 function run(action,r='',extra={}){return JSON.parse(context.SFPanel.dispatch(action,r,null,{...settings,...extra}));}
 function ok(action,r,extra){const result=run(action,r,extra);assert.equal(result.ok,true,result.message);return result;}
 return {source,layer,app,logo,pieces,saved,context,run,ok,bind,item,get labelFileChecks(){return labelFileChecks;},get dialogs(){return dialogs;},setPicker(value){picker=value;},assign(p=logo){source.selection=[p];return run('assign',role);},outputLabels(){return app.activeDocument.groupItems.filter(g=>g.name===labelName);}};
}

const legacyDesign={layout:'legacy',background:'solid',backgroundColor:'#FFFFFF',textColor:'#000000',font:'Arial-BoldMT'};
const customDesign={layout:'talla',background:'solid',backgroundColor:'#123456',textColor:'#FEDCBA',font:'Brand-Medium'};
const staleReview='Pulsa Revisar pedido con esta plantilla y configuración antes de generar.';
const apply=(f,labelDesign,labelDesignTarget=f.run('labelDesignStatus').labelDesignTarget)=>f.run('applyLabelDesign','',{labelDesign,labelDesignTarget});
const metadata=d=>d.textFrames.find(t=>t.name==='SUBLIFLOW_LABEL_DESIGN_V1');
const staleTarget='La plantilla activa ya no coincide con el editor de etiqueta. Selecciona la plantilla que quieras editar y pulsa Actualizar antes de aplicar.';
const noSource='Abre la plantilla de origen o recupera el pedido y pulsa Actualizar antes de editar el diseño de etiqueta.';

test('linked label text keeps artwork styling and its position relative to the logo for each size',()=>{
 const f=fixture();
 f.logo.translate(70,-30);
 const text=f.item('TextFrame',f.layer);text.contents='TALLA';text.position=[35,-85];
 text.textRange.characterAttributes={size:17,textFont:{name:'Brand-Medium'},fillColor:{red:19,green:41,blue:89}};
 const style=structuredClone(text.textRange.characterAttributes),position=text.position.slice();
 assert.equal(f.assign().ok,true);
 f.source.selection=[text];f.ok('assign','garmentSize');
 const invalid=f.item('TextFrame',f.layer);invalid.kind='area';invalid.contents='TALLA';f.source.selection=[invalid];
 assert.match(f.run('assign','garmentSize').message,/texto de punto/);
 invalid.kind='point';
 for(const contents of ['', ' ', 'S\nM']){
  invalid.contents=contents;
  assert.match(f.run('assign','garmentSize').message,/texto de punto/);
 }
 for(const selection of [[],[text,invalid],null]){
  f.source.selection=selection;
  assert.equal(f.run('assign','garmentSize').ok,false);
 }
 assert.equal(text.tags.getByName(binding).value,'garmentSize');
 const check=(expected)=>{
  const labels=f.outputLabels();assert.deepEqual(labels.map(g=>g.textFrames[0].contents).sort(),expected);
  for(const label of labels){
   const frame=label.textFrames[0],logo=label.children.find(p=>p.typename==='RasterItem');
   assert.deepEqual(frame.textRange.characterAttributes,style);
   assert.ok(Math.abs(frame.position[0]-logo.visibleBounds[0]+35)<.001);
   assert.ok(Math.abs(frame.position[1]-logo.visibleBounds[1]+55)<.001);
   assert.equal(frame.tags.length,0);
  }
 };
 f.ok('preview','08,12');check(['08','12']);
 f.source.activate();f.ok('reviewOrder');f.ok('generateOrder');check(['08','12']);
 assert.equal(text.contents,'TALLA');assert.deepEqual(text.position,position);
 f.saved.set('job.ai',f.app.activeDocument);assert.equal(f.ok('restoreJob','job.ai').state.bindings.garmentSize.count,1);
 f.ok('preview','08');check(['08']);
 f.source.activate();f.ok('save');assert.equal(f.ok('status').state.bindings.garmentSize.count,1);
 f.ok('clear','garmentSize');f.ok('preview','08');
 assert.equal(f.outputLabels()[0].textFrames[0].textRange.characterAttributes.size,12);
});

test('an optional shorts number renders only on the linked leg and survives recovery',()=>{
 const f=fixture({pantsModel:true}),orderText='nombre,numero,talla,cantidad\nAna,07,S,1\nLuis,09,M,1';
 const left=f.bind(f.item('GroupItem',f.layer),'pantsLeft'),right=f.bind(f.item('GroupItem',f.layer),'pantsRight');
 f.item('PathItem',left);f.item('PathItem',right);
 const subgroup=f.item('GroupItem',left);
 const number=f.item('TextFrame',subgroup);number.contents='XX';number.position=[40,-12];
 const generate=()=>{f.ok('reviewOrder','',{orderText});return f.ok('generateOrder','',{orderText}).report;};
 const numbers=(report,role)=>report.pieces.filter(piece=>piece.role===role).map(piece=>piece.numberText);
 assert.deepEqual(numbers(generate(),'pantsLeft'),[null,null]);
 f.source.activate();f.source.selection=[number];f.ok('assign','pantsNumber');
 const outside=f.item('TextFrame',f.layer);outside.contents='88';f.source.selection=[outside];
 assert.match(f.run('assign','pantsNumber').message,/dentro de un grupo/);
 assert.equal(number.tags.getByName(binding).value,'pantsNumber');
 const output=generate();assert.deepEqual(numbers(output,'pantsLeft'),['07','09']);assert.deepEqual(numbers(output,'pantsRight'),[null,null]);
 assert.equal(number.contents,'XX');
 assert.match(f.run('clear','pantsNumber').message,/recupera el pedido/);
 f.saved.set('job.ai',f.app.activeDocument);assert.equal(f.ok('restoreJob','job.ai').state.bindings.pantsNumber.count,1);
 assert.deepEqual(numbers(generate(),'pantsLeft'),['07','09']);
 f.source.activate();f.ok('clear','pantsNumber');assert.deepEqual(numbers(generate(),'pantsLeft'),[null,null]);
 assert.equal(number.parent,subgroup);assert.equal(right.textFrames.length,0);
 f.source.activate();const rightNumber=f.item('TextFrame',right);rightNumber.contents='XX';rightNumber.position=[40,-12];
 f.source.selection=[rightNumber];f.ok('assign','pantsNumber');f.ok('save');
 const savedOutput=generate();assert.deepEqual(numbers(savedOutput,'pantsRight'),['07','09']);assert.deepEqual(numbers(savedOutput,'pantsLeft'),[null,null]);
});

for(const approved of ['A','B'])test('un borrador de A no escribe en B ni invalida la aprobación de '+approved,()=>{
 const f=fixture(),a=f.source,b=f.app.documents.add();
 for(const item of f.layer.children)item.duplicate(b.activeLayer,'end');
 assert.equal(a.name,b.name);
 const approvedDoc=approved==='A'?a:b;
 approvedDoc.activate();f.ok('reviewOrder');
 a.activate();const statusA=f.ok('labelDesignStatus');
 const reject=target=>f.run('applyLabelDesign','',{labelDesign:customDesign,labelDesignTarget:target});
 const snapshot=()=>[a,b].map(d=>({layers:d.layers.length,items:d.pageItems.map(p=>[p.name,p.contents])}));
 b.activate();const previous=snapshot(),result=reject(statusA.labelDesignTarget);
 assert.deepEqual(snapshot(),previous,'un rechazo no escribe en ninguna plantilla');
 assert.deepEqual(result,{ok:false,labelDesignEditable:false,labelDesignTarget:null,message:staleTarget});
 assert.equal(typeof statusA.labelDesignTarget,'string');assert.ok(statusA.labelDesignTarget);
 approvedDoc.activate();f.ok('generateOrder');
 b.activate();const statusB=f.ok('labelDesignStatus');
 assert.deepEqual(statusB.labelDesign,legacyDesign);assert.notEqual(statusB.labelDesignTarget,statusA.labelDesignTarget);
 assert.deepEqual(reject(statusA.labelDesignTarget),result,'aunque B sea el destino cargado, el token de A no sirve');
 assert.deepEqual(f.ok('labelDesignStatus'),statusB);
 a.activate();f.ok('labelDesignStatus');
 b.activate();assert.deepEqual(reject(statusB.labelDesignTarget),result,'cargar A revoca el token anterior de B');
 assert.deepEqual(snapshot(),previous);
 const refreshed=f.ok('labelDesignStatus').labelDesignTarget;
 assert.notEqual(refreshed,statusB.labelDesignTarget);
 assert.deepEqual(apply(f,customDesign,refreshed),{ok:true,labelDesign:customDesign,labelDesignEditable:true,labelDesignTarget:refreshed,changed:true});
 assert.equal(metadata(a),undefined);assert.ok(metadata(b));
});

test('aplicar rechaza un destino ausente o de una plantilla cerrada y reabierta',()=>{
 const f=fixture(),a=f.source,status=f.ok('labelDesignStatus');
 const reject=fields=>f.run('applyLabelDesign','',{labelDesign:customDesign,...fields});
 const expected={ok:false,labelDesignEditable:false,labelDesignTarget:null,message:staleTarget};
 f.ok('reviewOrder');
 for(const fields of [{},{labelDesignTarget:null},{labelDesignTarget:17},{labelDesignTarget:''}])assert.deepEqual(reject(fields),expected);
 assert.equal(metadata(a),undefined);f.ok('generateOrder');f.app.activeDocument.close();
 a.close();f.app.activeDocument=null;
 const reopened=f.app.documents.add();assert.equal(reopened.name,a.name);
 assert.deepEqual(reject({labelDesignTarget:status.labelDesignTarget}),expected);
 assert.equal(metadata(reopened),undefined);
 reopened.close();f.app.activeDocument=null;
 assert.deepEqual(reject({labelDesignTarget:status.labelDesignTarget}),{...expected,message:noSource});
 assert.deepEqual(f.ok('labelDesignStatus'),{...status,labelDesignEditable:false,labelDesignTarget:null});
});

test('el diseño de etiqueta enumera fuentes nativas y solo cambia con una aplicación explícita y válida',()=>{
 const f=fixture(),first=f.ok('labelDesignStatus'),target=first.labelDesignTarget;
 assert.deepEqual(first,{ok:true,labelDesign:legacyDesign,labelDesignEditable:true,labelDesignTarget:target,labelFonts:Array.from(f.app.textFonts,({name,family,style})=>({name,family,style}))});
 const state=f.ok('status').state,items=f.source.pageItems,layers=f.source.layers.slice();
 f.source.selection=[f.logo];f.ok('reviewOrder');
 for(const input of [undefined,null,[],{...customDesign,layout:'wide'},{...customDesign,background:'none'},
  {...customDesign,textColor:'#1234'},{...customDesign,backgroundColor:'#123456\n'},
  {...customDesign,font:'X'.repeat(128)},{...customDesign,extra:true},{...customDesign,layout:'legacy'}]){
  assert.deepEqual(apply(f,input),{ok:false,state,message:'Configuración de etiqueta inválida.',errorLine:null,errorFile:null});
  assert.deepEqual(f.source.pageItems,items);assert.deepEqual(f.source.layers.slice(),layers);
 }
 assert.equal(apply(f,{...customDesign,font:'Brand-Missing'}).message,'Instala o activa la fuente Brand-Missing en Illustrator, o elige otra fuente para la etiqueta.');
 assert.deepEqual(apply(f,legacyDesign),{ok:true,labelDesign:legacyDesign,labelDesignEditable:true,labelDesignTarget:target,changed:false});
 assert.deepEqual(f.source.pageItems,items);assert.deepEqual(f.source.layers.slice(),layers);
 f.ok('generateOrder');assert.equal(f.outputLabels().length,0);
 f.source.activate();f.ok('reviewOrder');
 assert.deepEqual(apply(f,customDesign),{ok:true,labelDesign:customDesign,labelDesignEditable:true,labelDesignTarget:target,changed:true});
 assert.deepEqual(f.source.selection,[f.logo]);assert.equal(f.source.activeLayer,f.layer);
 assert.equal(f.run('generateOrder').message,staleReview);
 f.ok('reviewOrder');const stored=metadata(f.source),encoded=stored.contents;
 assert.deepEqual(apply(f,{...customDesign,textColor:'#fedcba'}),{ok:true,labelDesign:customDesign,labelDesignEditable:true,labelDesignTarget:target,changed:false});
 assert.equal(apply(f,{...customDesign,font:48}).ok,false);assert.equal(metadata(f.source),stored);assert.equal(stored.contents,encoded);
 f.ok('generateOrder');assert.equal(f.outputLabels().length,0);
});

test('los dos diseños se aplican al frente: logo proporcional, texto exacto, RGB/CMYK y fondo opcional',()=>{
 const f=fixture(),config={labelsEnabled:true};
 f.ok('reviewOrder','',config);const baseline=f.ok('generateOrder','',config).report;
 f.source.activate();assert.equal(f.assign().ok,true);
 f.ok('preview','08,12',{labelDesign:customDesign});assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents).sort(),['08','12']);
 f.source.activate();assert.equal(apply(f,customDesign).changed,true);
 f.ok('reviewOrder','',config);assert.deepEqual(f.ok('generateOrder','',config).report,baseline);
 for(const [i,g] of f.outputLabels().entries()){
  const t=g.textFrames[0],art=g.children.find(p=>p.typename==='RasterItem'),bg=g.pathItems[0],b=art.visibleBounds;
  assert.equal(t.contents,['TALLA 08','TALLA 12'][i]);assert.match(g.parent.name,/-FRENTE-1 \|/);
  assert.equal(t.textRange.characterAttributes.textFont.name,'Brand-Medium');
  assert.deepEqual({...t.textRange.characterAttributes.fillColor},{red:254,green:220,blue:186});
  assert.equal(bg.filled,true);assert.deepEqual({...bg.fillColor},{red:18,green:52,blue:86});
  assert.ok(Math.abs(bg.geometricBounds[2]-bg.geometricBounds[0]-50*pt)<.001);
  assert.ok(Math.abs(bg.geometricBounds[1]-bg.geometricBounds[3]-20*pt)<.001);
  assert.equal(t.textRange.characterAttributes.size,12);
  assert.ok(b[2]<t.visibleBounds[0]);assert.ok(Math.abs((b[2]-b[0])/(b[1]-b[3])-2)<.001);
 }
 f.source.activate();f.source.documentColorSpace='CMYK';
 const solid={...customDesign,layout:'size'};assert.equal(apply(f,solid).changed,true);
 f.ok('preview','08,12');const c=f.outputLabels()[0].pathItems[0].fillColor;
 assert.equal(typeof c.black,'number');assert.ok([c.cyan,c.magenta,c.yellow,c.black].every(v=>v>=0&&v<=100));
 f.source.activate();assert.equal(apply(f,{...solid,background:'transparent'}).changed,true);
 f.ok('preview','08,12');assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents).sort(),['08','12']);
 for(const g of f.outputLabels()){
  assert.equal(g.pathItems.length,0);const art=g.children.find(p=>p.typename==='RasterItem');
  assert.equal(art.embedded,true);assert.ok(art.visibleBounds[2]<g.textFrames[0].visibleBounds[0]);
 }
});

function longSize(f,frontWidth){
 const load=f.context.$.evalFile;
 f.context.$.evalFile=file=>{
  load(file);if(!file.name.startsWith('moldes-'))return;
  const entry=f.context.SFSizeRegistry.sizes[0];entry.size='INFANTIL 08';
  if(frontWidth!==undefined){
   const front=entry.pieces[0];front.boundsPt[2]=frontWidth;
   for(const n of front.nodes)for(const key of ['anchor','left','right'])if(n[key][0]===400)n[key][0]=frontWidth;
  }
 };
}
const longOrder={orderText:'nombre,numero,talla,cantidad\nANA,01,INFANTIL 08,1'};
const longDesign={...customDesign,font:'ArialMT'};

test('TALLA INFANTIL 08 conserva el texto y cabe en un frente amplio en vista previa y generación',()=>{
 const f=fixture(),size='INFANTIL 08';longSize(f);assert.equal(f.assign().ok,true);
 const legacyPreview=f.ok('preview',size).previewReport;
 assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents),[size]);
 f.source.activate();f.ok('reviewOrder','',longOrder);
 const legacyOrder=f.ok('generateOrder','',longOrder).report;
 f.source.activate();assert.equal(apply(f,longDesign).changed,true);
 const preview=f.run('preview',size),previewLabels=f.outputLabels();
 f.source.activate();f.ok('reviewOrder','',longOrder);
 const order=f.run('generateOrder','',longOrder),orderLabels=f.outputLabels();
 assert.deepEqual([preview,order].map(r=>[r.ok,r.message]),[
  [true,'Vista previa creada: 4 piezas en 1 mesas.\nGuarda el documento nuevo si deseas conservarlo.\nRevisa el recorte, la cobertura, logos y textos.\nUsa Volver a plantilla para continuar.'],
  [true,'Pedido generado: 1 uniformes, 4 piezas y 1 mesas en un solo documento. Revisa la salida y guárdala desde Archivo > Guardar como en Illustrator.']
 ]);
 assert.equal(order.generated,true);
 assert.deepEqual(preview.previewReport,legacyPreview);assert.deepEqual(order.report,legacyOrder);
 for(const labels of [previewLabels,orderLabels]){
  assert.deepEqual(labels.map(g=>g.textFrames[0].contents),['TALLA INFANTIL 08']);
  const [g]=labels,t=g.textFrames[0],art=g.children.find(p=>p.typename==='RasterItem');
  const [l,top,r,bottom]=g.pathItems[0].geometricBounds,[ml,mt,mr,mb]=g.parent.pathItems.find(p=>p.clipping).geometricBounds;
  const [al,at,ar,ab]=art.visibleBounds,[tl,tt,tr,tb]=t.visibleBounds;
  assert.equal(t.textRange.characterAttributes.textFont.name,'ArialMT');
  assert.ok(t.textRange.characterAttributes.size>=8&&t.textRange.characterAttributes.size<12);
  assert.ok(r-l>=50*pt-.001&&l>ml&&top<mt&&r<mr&&bottom>mb);
  assert.ok(al>l&&at<top&&ab>bottom&&ar<tl&&tt<top&&tr<r&&tb>bottom);
  assert.ok(Math.abs((ar-al)/(at-ab)-2)<.001);
 }
});

test('si solo cabe el ancho normal, no genera TALLA INFANTIL 08 fuera del frente ni por debajo de 8 pt',()=>{
 const f=fixture();longSize(f,165);assert.equal(f.assign().ok,true);
 assert.equal(apply(f,longDesign).changed,true);
 const before=f.source.pageItems.slice(),logoBounds=f.logo.visibleBounds;
 const message='Talla INFANTIL 08: no cabe la etiqueta integrada dentro del borde inferior derecho del frente. Revisa el molde o quita el vínculo del logo.';
 function checkSource(){
  assert.equal(f.app.activeDocument,f.source);assert.deepEqual(f.app.documents.slice(),[f.source]);
  assert.deepEqual(f.source.pageItems,before);assert.deepEqual(f.logo.visibleBounds,logoBounds);
 }
 const preview=f.run('preview','INFANTIL 08');checkSource();
 f.ok('reviewOrder','',longOrder);
 const order=f.run('generateOrder','',longOrder);checkSource();
 for(const result of [preview,order]){
  assert.equal(result.ok,false);assert.equal(result.message,message);assert.equal(result.state.bindings[role].count,1);
 }
});

test('el diseño se guarda aparte en plantilla y pedido, se recupera sin la fuente instalada y no se edita en salida',()=>{
 const f=fixture();assert.equal(apply(f,customDesign).changed,true);f.ok('save');
 const copy=f.app.activeDocument;f.saved.set('portable.ai',copy);copy.close();f.source.activate();f.ok('open');
 assert.deepEqual(f.ok('labelDesignStatus').labelDesign,customDesign);assert.deepEqual(Array.from(copy.artboards[0].artboardRect),[-30,30,110,-70]);
 assert.equal(metadata(copy).parent.visible,false);assert.equal(metadata(copy).parent.printable,false);
 f.source.activate();f.ok('reviewOrder');f.ok('generateOrder');const noLogo=f.app.activeDocument;
 const readOnly=f.ok('labelDesignStatus');
 assert.equal(readOnly.labelDesignEditable,false);assert.equal(readOnly.labelDesignTarget,null);
 assert.deepEqual(apply(f,legacyDesign),{ok:false,labelDesignEditable:false,labelDesignTarget:null,message:noSource});
 assert.deepEqual(f.ok('labelDesignStatus').labelDesign,customDesign);assert.equal(f.outputLabels().length,0);
 f.source.activate();assert.equal(f.assign().ok,true);f.ok('reviewOrder');f.ok('generateOrder');
 const job=f.app.activeDocument;f.saved.set('job.ai',job);
 const jobData=JSON.parse(job.textFrames.find(t=>t.name==='SUBLIFLOW_JOB_V1').contents.replace(/\r/g,''));
 assert.equal(jobData.schemaVersion,2);assert.deepEqual(jobData.batch,{index:0,count:1});assert.equal(Object.hasOwn(jobData.settings,'labelDesign'),false);
 const missing='Instala o activa la fuente Brand-Medium en Illustrator, o elige otra fuente para la etiqueta.';
 f.app.textFonts.pop();f.ok('restoreJob','job.ai');const restored=f.app.activeDocument;
 const status=f.ok('labelDesignStatus');assert.equal(status.labelDesignEditable,true);assert.deepEqual(status.labelDesign,customDesign);
 assert.equal(status.labelFonts.some(font=>font.name==='Brand-Medium'),false);
 assert.equal(f.run('preview','08').message,missing);assert.equal(f.app.activeDocument,restored);
 assert.equal(f.run('reviewOrder').message,missing);assert.equal(f.run('generateOrder').message,missing);
 assert.equal(apply(f,{...customDesign,font:'ArialMT'}).changed,true);f.ok('preview','08');
 assert.equal(f.outputLabels()[0].textFrames[0].textRange.characterAttributes.textFont.name,'ArialMT');
 job.activate();const stored=metadata(job),original=stored.contents,documents=f.app.documents.length;
 for(const bad of ['2|size|solid|#FFFFFF|#000000|ArialMT','X'.repeat(1000)]){
  stored.contents=bad;assert.equal(f.run('restoreJob','job.ai').ok,false);assert.equal(f.app.documents.length,documents);
  assert.equal(apply(f,legacyDesign).ok,false);assert.equal(stored.contents,bad);
 }
 stored.contents=original;
});

test('la revisión usa el diseño guardado, no ajustes propuestos, y nota cambios nativos tras revisar',()=>{
 const f=fixture();assert.equal(f.assign().ok,true);
 assert.equal(apply(f,customDesign).changed,true);f.ok('reviewOrder','',{labelDesign:legacyDesign});
 const record=metadata(f.source),encoded=record.contents;
 record.contents=encoded.replace('#FEDCBA','#000000');assert.equal(f.run('generateOrder').message,staleReview);
 record.contents=encoded;f.ok('reviewOrder');
 f.ok('generateOrder','',{labelDesign:{layout:'size'}});assert.equal(f.outputLabels()[0].textFrames[0].contents,'TALLA 08');
});

test('importa PNG local, conserva 08 y no cambia el corte, la identificación ni las mesas',()=>{
 const f=fixture(),config={labelsEnabled:true};f.source.selection=[f.logo];const active=f.source.activeLayer;
 const review=f.ok('reviewOrder','',config);
 assert.equal(review.garmentLabel.message,'Sin logo vinculado: no se imprimirá etiqueta integrada');
 const baseline=f.ok('generateOrder','',config).report;assert.equal(f.outputLabels().length,0);
 f.source.activate();f.ok('reviewOrder','',config);
 const imported=f.ok('importLogo');assert.equal(f.dialogs,1);assert.equal(imported.state.garmentLabel.kind,'bound');assert.equal(imported.state.bindings[role].count,1);
 const asset=f.source.pageItems.find(p=>p!==f.logo&&p.typename==='RasterItem');
 assert.equal(asset.embedded,true);assert.equal(asset.parent.printable,false);assert.ok(asset.visibleBounds[0]>600);
 assert.equal(f.source.pageItems.some(p=>p.typename==='PlacedItem'),false);assert.equal(f.source.activeLayer,active);assert.deepEqual(f.source.selection,[f.logo]);
 assert.doesNotMatch(JSON.stringify(imported),/private|asset\.png/);
 assert.equal(f.run('generateOrder','',config).message,'Pulsa Revisar pedido con esta plantilla y configuración antes de generar.');
 assert.equal(f.ok('reviewOrder','',config).garmentLabel.kind,'bound');
 assert.deepEqual(f.ok('generateOrder','',config).report,baseline);
 assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents),['08','12']);
 for(const g of f.outputLabels()){
  assert.match(g.parent.name,/^R\d+-U\d+-FRENTE-1 \|/);assert.equal(g.children.find(p=>p.typename==='RasterItem').tags.length,0);
  const b=g.pathItems[0].geometricBounds,mask=g.parent.pathItems.find(p=>p.clipping).geometricBounds;
  assert.ok(Math.abs(mask[2]-b[2]-5*pt)<.001&&Math.abs(b[3]-mask[3]-5*pt)<.001);
 }
 const output=f.app.activeDocument,stored=output.pageItems.find(p=>p.typename==='RasterItem'&&p.tags.length);
 assert.equal(stored.parent.parent.printable,false);assert.equal(stored.parent.parent.visible,false);assert.ok(output.artboards.every(ab=>stored.visibleBounds[0]>ab.artboardRect[2]));
 f.saved.set('job.ai',output);f.ok('restoreJob','job.ai');
 function checkPortable(){const d=f.app.activeDocument,logo=d.pageItems.find(p=>p.typename==='RasterItem'&&p.embedded);
  assert.equal(logo.parent.printable,false);assert.ok(logo.visibleBounds[0]>d.artboards[0].artboardRect[2]);assert.deepEqual(Array.from(d.artboards[0].artboardRect),[-30,30,110,-70]);
 }
 checkPortable();f.source.activate();f.ok('save');f.saved.set('portable.ai',f.app.activeDocument);f.source.activate();f.ok('open');checkPortable();
 f.ok('preview','08');assert.equal(f.outputLabels()[0].textFrames[0].contents,'08');
 f.source.activate();f.ok('importLogo');assert.equal(asset.parent,null);assert.equal(f.logo.parent,f.layer);
 const importedAgain=f.source.pageItems.find(p=>p!==f.logo&&p.typename==='RasterItem');assert.equal(f.assign().ok,true);assert.equal(importedAgain.parent,null);
 f.ok('importLogo');assert.equal(f.logo.tags.length,0);assert.equal(f.logo.parent,f.layer);
 f.ok('clear',role);assert.deepEqual(f.source.pageItems.filter(p=>p.typename==='RasterItem'),[f.logo]);assert.deepEqual(f.source.layers.slice(),[f.layer]);
});
test('quitar vínculo elimina el PNG propio aunque cambie la capa, sin borrar arte ajeno',()=>{
 for(const change of ['name','printable']){
  const f=fixture();f.ok('importLogo');
  const asset=f.source.pageItems.find(p=>p!==f.logo&&p.typename==='RasterItem'),layer=asset.parent;
  if(change==='name')layer.name='Logo de la marca';else layer.printable=true;
  const sibling=f.item('RasterItem',layer);sibling.name=asset.name;sibling.embedded=true;
  const result=f.ok('clear',role);
  assert.equal(result.message,'Vínculo retirado. El diseño se conserva.');
  assert.deepEqual(result.state.garmentLabel,{kind:'missing',message:'Sin logo vinculado: no se imprimirá etiqueta integrada'});
  assert.equal(result.state.bindings[role].count,0);
  assert.equal(f.source.pageItems.includes(asset),false);
  assert.deepEqual(layer.pageItems,[sibling]);assert.ok(f.source.layers.includes(layer));
  assert.equal(f.logo.parent,f.layer);
 }
});
test('Pedidos muestra un estado neutro en la salida, no valida el logo de recuperación como plantilla',()=>{
 const f=fixture(),missing={kind:'missing',message:'Sin logo vinculado: no se imprimirá etiqueta integrada'};
 assert.deepEqual(f.ok('orderStatus').garmentLabel,missing);
 f.ok('reviewOrder');f.ok('generateOrder');assert.equal(f.outputLabels().length,0);
 assert.deepEqual(f.ok('orderStatus').garmentLabel,missing);

 f.source.activate();f.ok('importLogo');f.ok('reviewOrder');f.ok('generateOrder');
 const output=f.app.activeDocument,labelTexts=()=>f.outputLabels().map(g=>g.textFrames[0].contents);
 assert.deepEqual(labelTexts(),['08','12']);
 assert.deepEqual(f.ok('orderStatus').garmentLabel,{kind:'generated',message:'Documento de pedido generado: el logo guardado es para recuperar la plantilla. Revisa el arte de salida.'});
 assert.equal(f.app.activeDocument,output);assert.deepEqual(labelTexts(),['08','12']);

 f.saved.set('job.ai',output);f.ok('restoreJob','job.ai');
 assert.equal(f.ok('orderStatus').garmentLabel.kind,'bound');
 f.source.activate();const asset=f.source.pageItems.find(p=>p!==f.logo&&p.typename==='RasterItem');
 asset.move(f.item('GroupItem',asset.parent),'end');
 const invalid={kind:'invalid',message:'Logo vinculado no válido. Selecciona un logo independiente en una capa, no dentro de una pieza ni como máscara.'};
 assert.deepEqual(f.ok('orderStatus').garmentLabel,invalid);
 const review=f.run('reviewOrder');assert.equal(review.ok,false);
 assert.deepEqual(review.state.garmentLabel,invalid);
});
test('un pedido generado protege el logo de recuperación al asignar, importar o quitar vínculo',()=>{
 const f=fixture();f.ok('importLogo');f.ok('reviewOrder');f.ok('generateOrder');
 const output=f.app.activeDocument,candidateLayer=output.layers.add();
 const candidate=f.item('RasterItem',candidateLayer);candidate.embedded=true;output.selection=[candidate];
 const items=output.pageItems,stored=items.find(p=>p.typename==='RasterItem'&&p.tags.length);
 const master=stored.parent,layer=master.parent,storedBounds=stored.visibleBounds;
 assert.notEqual(output,f.source);assert.equal(layer.visible,false);assert.equal(layer.printable,false);
 const outputArt=()=>f.outputLabels().map(g=>g.pageItems.map(p=>[p.typename,p.contents,p.visibleBounds]));
 const printed=outputArt(),boards=output.artboards.map(a=>Array.from(a.artboardRect));
 const sizes=()=>f.outputLabels().map(g=>g.textFrames[0].contents);
 assert.deepEqual(sizes(),['08','12']);
 const state=f.ok('status').state,sourceItems=f.source.pageItems,sourceLogo=sourceItems.find(p=>p.typename==='RasterItem'&&p!==f.logo);
 const dialogs=f.dialogs;
 for(const action of ['assign','importLogo','clear']){
  const result=f.run(action,role);
  assert.equal(result.ok,false);
  assert.match(result.message,/plantilla de origen/);
  assert.deepEqual(result.state,state);
 }
 assert.equal(f.dialogs,dialogs);
 assert.equal(f.app.activeDocument,output);assert.deepEqual(sizes(),['08','12']);
 assert.deepEqual(outputArt(),printed);assert.deepEqual(output.artboards.map(a=>Array.from(a.artboardRect)),boards);
 assert.equal(output.pageItems.includes(stored),true,'el maestro debe retener el ráster incrustado');
 assert.deepEqual(output.pageItems,items);assert.equal(stored.parent,master);assert.equal(master.parent,layer);
 assert.equal(layer.visible,false);assert.equal(layer.printable,false);assert.equal(stored.embedded,true);assert.deepEqual(stored.visibleBounds,storedBounds);
 assert.equal(stored.tags.getByName(binding).value,role);
 assert.deepEqual(f.source.pageItems,sourceItems);assert.equal(sourceLogo.tags.getByName(binding).value,role);
});
test('la etiqueta escala y centra logos recortados usando solo el contorno visible',()=>{
 const f=fixture();
 const group=f.item('GroupItem',f.layer);group.clipped=true;group.box=[0,100,1000,0];
 const mask=f.item('PathItem',group);mask.setEntirePath([[0,100],[100,100],[100,0],[0,0]]);mask.clipping=true;mask.closed=true;
 const art=f.item('PathItem',group);art.setEntirePath([[0,100],[1000,100],[1000,0],[0,0]]);art.closed=true;
 assert.equal(f.assign(group).ok,true);
 for(const custom of [false,true]){
  f.source.activate();
  if(custom)assert.equal(apply(f,customDesign).ok,true);
  f.ok('preview','08');
  const label=f.outputLabels()[0],b=label.pathItems.find(p=>p.parent===label).geometricBounds;
  const visible=label.groupItems[0].pathItems.find(p=>p.clipping).geometricBounds;
  const width=(custom?15:10)*pt;
  assert.ok(Math.abs(visible[2]-visible[0]-width)<.01);
  const centerX=custom?b[0]+8.5*pt:(b[0]+b[2])/2;
  assert.ok(Math.abs((visible[0]+visible[2])/2-centerX)<.01);
 }
});
test('cancelar, rechazar PNG o fallar al incrustar conserva logo, selección, capa y aprobación',()=>{
 for(const [picker,message] of [
  ['cancel','Carga de PNG cancelada.'],['invalid','Selecciona un archivo PNG válido.'],
  ['embed-error','No se pudo incrustar el PNG. El logo anterior se conserva.'],['linked','No se pudo incrustar el PNG. El logo anterior se conserva.']
 ]){
  const f=fixture();f.ok('importLogo');const existing=f.source.pageItems.find(p=>p.typename==='RasterItem'&&p!==f.logo);
  const selected=picker==='embed-error'?existing:f.pieces.front,active=selected.parent;
  f.source.selection=[selected];f.source.activeLayer=active;
  const layers=f.source.layers.slice(),items=f.source.pageItems.slice(),bounds=f.source.artboards[0].artboardRect.slice();
  f.ok('reviewOrder');f.setPicker(picker);const result=f.run('importLogo');
  assert.equal(result.ok,false);assert.equal(result.message,message);assert.equal(result.state.garmentLabel.kind,'bound');assert.equal(f.dialogs,2);
  assert.deepEqual(f.source.pageItems.slice(),items);assert.deepEqual(f.source.layers.slice(),layers);assert.deepEqual(f.source.selection,[selected]);
  assert.equal(f.source.activeLayer,active);assert.deepEqual(f.source.artboards[0].artboardRect,bounds);
  f.ok('generateOrder');assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents),['08','12']);
 }
});
test('Plantilla y revisión distinguen vínculo inválido y duplicado',()=>{
 const f=fixture();f.bind(f.logo,role);f.logo.embedded=false;
 for(const [kind,reason] of [['invalid',/Incrusta las imágenes/],['duplicate',/duplicado/i]]){
  const status=f.ok('status').state.garmentLabel;assert.equal(status.kind,kind);assert.match(status.message,reason);
  assert.deepEqual(f.ok('orderStatus').garmentLabel,status);
  const review=f.run('reviewOrder');assert.equal(review.ok,false);assert.deepEqual(review.state.garmentLabel,status);assert.equal(f.dialogs,0);
  if(kind==='invalid')f.bind(f.item('RasterItem',f.layer),role);
 }
 f.ok('clear',role);f.ok('importLogo');const png=f.source.pageItems.find(p=>p.typename==='RasterItem'&&p.tags.length);
 png.duplicate(png.parent,'end');const conflict=f.run('importLogo');assert.equal(conflict.ok,false);
 assert.equal(conflict.message,'Quita el vínculo duplicado antes de cargar otro PNG.');assert.equal(conflict.state.garmentLabel.kind,'duplicate');assert.equal(f.dialogs,1);
 f.ok('clear',role);assert.equal(f.source.pageItems.includes(f.logo),true);assert.deepEqual(f.source.layers.slice(),[f.layer]);
});
test('el vínculo asigna y retira sin mover el arte; rechaza recursos no portátiles y piezas vinculadas',()=>{
 const f=fixture(),before=f.logo.visibleBounds;
 const assigned=f.assign();assert.equal(assigned.ok,true,assigned.message);assert.equal(assigned.state.bindings[role].count,1);
 for(const type of ['PlacedItem','RasterItem']){
  const linked=f.item(type,f.layer);linked.embedded=false;
  const rejected=f.assign(linked);assert.equal(rejected.ok,false);assert.equal(rejected.message,'Incrusta las imágenes del logo antes de vincularlo.');
  assert.equal(rejected.state.bindings[role].count,1);assert.equal(f.logo.tags.getByName(binding).value,role);assert.equal(linked.tags.length,0);
 }
 assert.match(f.assign(f.pieces.front).message,/ya está asignado a front/);
 assert.equal(f.ok('clear',role).state.bindings[role].count,0);assert.equal(f.logo.tags.length,0);
 assert.deepEqual(f.logo.visibleBounds,before);assert.equal(f.logo.parent,f.layer);
});

test('la previsualización conserva recortes y muestra tallas exactas solo dentro del frente rotado o normal',()=>{
 const f=fixture(),before=f.logo.visibleBounds,baseline=f.ok('preview','08,12');assert.equal(f.outputLabels().length,0);
 f.source.activate();assert.equal(f.assign().ok,true);
 const preview=f.ok('preview','08,12');assert.deepEqual(preview.previewReport.pieces,baseline.previewReport.pieces);
 const labels=f.outputLabels().sort((a,b)=>a.parent.name.localeCompare(b.parent.name));assert.equal(labels.length,2);
 for(const [i,label] of labels.entries()){
  const size=['08','12'][i],mask=label.parent.pathItems.find(p=>p.clipping),mb=mask.geometricBounds;
  const bg=label.pathItems[0].geometricBounds,copy=label.children.find(p=>p.typename==='RasterItem'),b=copy.visibleBounds;
  assert.equal(label.parent.name,size+' | front');assert.equal(label.textFrames[0].contents,size);assert.equal(label.textFrames[0].textRange.characterAttributes.size,12);
  assert.ok(Math.abs(mb[2]-bg[2]-5*pt)<.001);assert.ok(Math.abs(bg[3]-mb[3]-5*pt)<.001);
  assert.ok(bg[2]>b[2]&&bg[1]>b[1]&&bg[0]<b[0]&&bg[3]<b[3]);assert.ok(Math.abs((b[2]-b[0])/(b[1]-b[3])-2)<.001);
  assert.equal(label.parent.children[0],mask);assert.equal(copy.tags.length,0);
 }
 assert.deepEqual(f.logo.visibleBounds,before);assert.equal(f.logo.parent,f.layer);
});

test('busca hacia adentro de una base curva y rechaza un frente insuficiente sin tocar el maestro',()=>{
 const f=fixture();assert.equal(f.assign().ok,true);f.ok('preview','08');f.source.activate();
 assert.equal(apply(f,customDesign).changed,true);
 // Replace only the synthetic registry loader; the preview still builds and clips its actual contour.
 f.context.$.evalFile=(()=>{const original=f.context.$.evalFile;return file=>{
  original(file);if(!file.name.startsWith('moldes-'))return;
  vm.runInContext(`var nodes=SFSizeRegistry.sizes[0].pieces[0].nodes;nodes[2].left=[400,-390];nodes[3].right=[210,-500];`,f.context);
 };})();
 f.ok('preview','08');const label=f.outputLabels()[0],mask=label.parent.pathItems.find(p=>p.clipping).geometricBounds,bg=label.pathItems[0].geometricBounds;
 assert.ok(mask[2]-bg[2]>5*pt||bg[3]-mask[3]>5*pt);assert.equal(label.textFrames[0].contents,'TALLA 08');
 f.source.activate();const load=f.context.$.evalFile;
 f.context.$.evalFile=file=>{load(file);if(file.name.startsWith('moldes-'))vm.runInContext(`var piece=SFSizeRegistry.sizes[0].pieces[0];piece.boundsPt=[0,0,100,-500];for(var j=0;j<4;j++){var a=piece.nodes[j].anchor;piece.nodes[j].left=piece.nodes[j].right=piece.nodes[j].anchor=[a[0]/4,a[1]];}`,f.context);};
 const before=f.app.documents.length,result=f.run('preview','08');assert.equal(result.ok,false);assert.equal(result.message,'Talla 08: no cabe la etiqueta integrada dentro del borde inferior derecho del frente. Revisa el molde o quita el vínculo del logo.');
 assert.equal(f.app.documents.length,before);assert.equal(f.app.activeDocument,f.source);assert.equal(result.state.bindings[role].count,1);
});

test('pedido y reposición de frente usan la etiqueta integrada sin afectar identificación, corte ni recuperación',()=>{
 const f=fixture(),config={labelsEnabled:true,labelFontPt:10};
 function generate(extra){f.source.activate();f.ok('reviewOrder','',extra);return f.ok('generateOrder','',extra).report;}
 const baseline=generate(config);assert.ok(baseline.labels.length);assert.equal(f.outputLabels().length,0);
 f.source.activate();f.ok('reviewOrder','',config);assert.equal(f.assign().ok,true);
 const stale='Pulsa Revisar pedido con esta plantilla y configuración antes de generar.';
 assert.equal(f.run('generateOrder','',config).message,stale);
 const withLogo=generate(config);assert.deepEqual(withLogo,baseline);assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents),['08','12']);
 f.saved.set('job.ai',f.app.activeDocument);assert.equal(f.ok('restoreJob','job.ai').state.bindings[role].count,1);
 f.source.activate();f.ok('save');assert.equal(f.ok('status').state.bindings[role].count,1);
 const replacement=generate({replacement:{row:2,unit:1,role:'front'}});assert.equal(replacement.pieces.length,1);assert.equal(replacement.labels.length,0);assert.equal(f.outputLabels()[0].textFrames[0].contents,'08');
 generate({replacement:{row:2,unit:1,role:'back'}});assert.equal(f.outputLabels().length,0);
 f.source.activate();f.ok('reviewOrder');const replacementLogo=f.item('RasterItem',f.layer);replacementLogo.embedded=true;replacementLogo.name=f.logo.name;
 f.logo.tags.getByName(binding).remove();f.bind(replacementLogo,role);assert.equal(f.run('generateOrder').message,stale);
 f.ok('reviewOrder');f.ok('clear',role);assert.equal(f.run('generateOrder').message,stale);
});

test('un host frío reabre un logo portátil y genera todo el pedido aunque evalFile mantenga declaraciones privadas',()=>{
 const f=fixture({reopenLogo:true,privateLabel:true}),before=f.logo.visibleBounds;
 assert.equal(f.ok('open').state.bindings[role].count,1);assert.equal(f.labelFileChecks,0);
 assert.equal(f.ok('reviewOrder').summary.uniforms,2);
 const order=f.ok('generateOrder');assert.equal(order.generated,true);assert.equal(order.report.uniforms,2);assert.equal(order.report.pieces.length,8);
 assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents),['08','12']);
 assert.deepEqual(f.logo.visibleBounds,before);assert.equal(f.logo.tags.getByName(binding).value,role);
});

test('la generación vuelve a inicializar el módulo aunque no sobreviva el registro de la revisión ni el de la validación',()=>{
 const f=fixture({reopenLogo:true});f.ok('open');f.ok('reviewOrder');
 const load=f.context.$.evalFile;let enteredBatch=false;
 delete f.context.SFGarmentLabel;
 f.context.$.evalFile=file=>{
  load(file);if(file.name!=='batch.jsxinc')return;
  const render=f.context.SFBatch.render;
  f.context.SFBatch.render=(...args)=>{
   // Exercise the real batch/preview entry without a module left behind by validation.
   enteredBatch=true;f.context.SFGarmentLabel=undefined;return render(...args);
  };
 };
 const order=f.run('generateOrder');assert.equal(enteredBatch,true);assert.equal(order.ok,true,order.message);assert.equal(order.generated,true);
 assert.deepEqual(f.outputLabels().map(g=>g.textFrames[0].contents),['08','12']);
});

test('si el archivo evaluado no registra el módulo, generar informa cómo actualizar sin usar un registro anterior',()=>{
 const f=fixture({reopenLogo:true});f.ok('open');f.ok('reviewOrder');
 const load=f.context.$.evalFile;f.context.$.evalFile=file=>{if(file.name!=='garment-label.jsxinc')load(file);};
 const result=f.run('generateOrder');assert.equal(result.ok,false);
 assert.equal(result.message,'Falta el componente de la etiqueta integrada. Actualiza la extensión.');
 assert.equal(result.state.bindings[role].count,1);assert.equal(f.app.activeDocument,f.source);assert.deepEqual(f.app.documents.slice(),[f.source]);assert.equal(f.outputLabels().length,0);
});

test('una plantilla etiquetada sin el archivo informa cómo actualizar; una sin logo no comprueba ese archivo',()=>{
 const tagged=fixture({reopenLogo:true,missingLabel:true});tagged.ok('open');
 const rejected=tagged.run('generateOrder');assert.equal(rejected.ok,false);
 assert.equal(rejected.message,'Falta el componente de la etiqueta integrada. Actualiza la extensión.');
 assert.equal(rejected.state.bindings[role].count,1);assert.equal(tagged.app.activeDocument,tagged.source);assert.deepEqual(tagged.app.documents.slice(),[tagged.source]);assert.equal(tagged.outputLabels().length,0);
 const plain=fixture({missingLabel:true});assert.equal(plain.ok('preview','08').previewReport.sizes[0],'08');assert.equal(plain.outputLabels().length,0);
 plain.source.activate();plain.ok('reviewOrder');assert.equal(plain.ok('generateOrder').generated,true);assert.equal(plain.outputLabels().length,0);
 assert.equal(plain.labelFileChecks,0);
});

test('volver a la plantilla distingue un pedido generado de uno guardado',()=>{
 const f=fixture();f.ok('reviewOrder');f.ok('generateOrder');
 assert.match(f.ok('return').message,/guardado sin confirmar/);
 f.ok('reviewOrder');f.ok('generateOrder');
 const output=f.app.activeDocument;output.saved=true;output.fullName={exists:true,name:'lote.ai'};
 assert.match(f.ok('return').message,/guardado en Illustrator/);
 f.saved.set('lote.ai',output);
 assert.match(f.ok('restoreJob','lote.ai').message,/Lote 1 de 1/);
});
test('an imported PNG and its size text keep the same layout through copy and recovery',()=>{
 const f=fixture();f.ok('importLogo','garmentLogo');
 const logo=f.source.pageItems.find(p=>p.typename==='RasterItem'&&p.name==='Logo PNG incrustado');
 const text=f.item('TextFrame',f.layer);text.contents='TALLA';text.position=[logo.visibleBounds[0]-35,logo.visibleBounds[1]-43];
 f.source.selection=[text];f.ok('assign','garmentSize');
 const measure=(mark,art)=>[
  Math.round((mark.position[0]-art.visibleBounds[0])*100)/100,
  Math.round((mark.position[1]-art.visibleBounds[1])*100)/100
 ];
 const offset=measure(text,logo);
 const checkArtwork=()=>{
  for(const label of f.outputLabels()){
   assert.equal(label.textFrames[0].contents,'08');
   assert.deepEqual(measure(label.textFrames[0],label.children.find(p=>p.typename==='RasterItem')),offset);
  }
  assert.equal(f.outputLabels().length,1);
 };
 f.ok('save');
 const copy=f.app.activeDocument;
 const savedLogo=copy.pageItems.find(p=>p.name==='Logo PNG incrustado');
 const savedSize=copy.textFrames.find(p=>p.contents==='TALLA');
 assert.deepEqual(measure(savedSize,savedLogo),offset);
 assert.ok(savedSize.visibleBounds[0]>copy.artboards[0].artboardRect[2]);
 f.ok('preview','08');checkArtwork();
 const orderText='nombre,numero,talla,cantidad\nAna,07,08,1';
 f.source.activate();f.ok('reviewOrder','',{orderText});f.ok('generateOrder','',{orderText});checkArtwork();
 f.saved.set('job.ai',f.app.activeDocument);f.ok('restoreJob','job.ai');f.ok('preview','08');checkArtwork();
 assert.deepEqual(measure(text,logo),offset);
});
test('a linked size bypasses a missing editor font and rejects text nested in the front',()=>{
 const f=fixture();f.ok('labelDesignStatus');assert.equal(apply(f,customDesign).changed,true);
 const font=f.app.textFonts.findIndex(candidate=>candidate.name===customDesign.font);
 f.app.textFonts.splice(font,1);
 f.pieces.front.tags.getByName(binding).remove();
 const group=f.bind(f.item('GroupItem',f.layer),'front');
 f.pieces.front.move(group,'end');
 const nested=f.item('TextFrame',group);nested.contents='SIZE';
 f.source.selection=[nested];
 assert.match(f.run('assign','garmentSize').message,/separado de las piezas/);
 nested.remove();
 const text=f.item('TextFrame',f.layer);text.contents='SIZE';text.position=[86,-12];text.textRange.characterAttributes.size=19;
 assert.equal(f.assign().ok,true);f.source.selection=[text];f.ok('assign','garmentSize');
 f.ok('preview','08');
 assert.equal(f.outputLabels()[0].textFrames[0].contents,'TALLA 08');
 assert.equal(f.outputLabels()[0].textFrames[0].textRange.characterAttributes.size,19);
 f.source.activate();f.ok('reviewOrder');f.ok('generateOrder');
 assert.deepEqual(f.outputLabels().map(label=>label.textFrames[0].contents).sort(),['TALLA 08','TALLA 12']);
});
test('pants numbers inherit an existing group policy and render even if they are the only text',()=>{
 for(const policy of ['fixed','scale']){
  const f=fixture({pantsModel:true}),orderText='nombre,numero,talla,cantidad\nAna,07,S,1\nLuis,09,M,1';
  const left=f.bind(f.item('GroupItem',f.layer),'pantsLeft'),right=f.bind(f.item('GroupItem',f.layer),'pantsRight');
  if(policy==='scale')f.item('PathItem',left);
  f.item('PathItem',right);
  const subgroup=f.item('GroupItem',left),number=f.item('TextFrame',subgroup);
  number.contents='99';number.position=[40,-12];
  const rule=subgroup.tags.add();rule.name='SUBLIFLOW_ADAPTATION_V1';rule.value=policy;
  if(policy==='scale')f.item('PathItem',subgroup);
  f.source.selection=[number];f.ok('assign','pantsNumber');
  f.ok('reviewOrder','',{orderText});
  const result=f.ok('generateOrder','',{orderText});
  assert.deepEqual(result.report.pieces.filter(piece=>piece.role==='pantsLeft').map(piece=>piece.numberText),['07','09']);
  const output=f.app.activeDocument,record=output.textFrames.find(frame=>frame.name==='SUBLIFLOW_JOB_V1');
  assert.equal(JSON.parse(record.contents.replace(/\r/g,'')).schemaVersion,3);
  const printed=output.textFrames.filter(frame=>frame.parent.clipped&&/^(07|09)$/.test(frame.contents)&&frame.tags.some(tag=>tag.value==='pantsNumber'));
  if(policy==='fixed')assert.equal(printed.filter(frame=>frame.tags.some(tag=>tag.name==='SUBLIFLOW_ADAPTATION_V1'&&tag.value==='fixed')).length,2);
  assert.equal(number.parent,subgroup);
  f.saved.set('job.ai',output);f.ok('restoreJob','job.ai');f.ok('reviewOrder','',{orderText});f.ok('generateOrder','',{orderText});
 }
});
test('native size fill changes invalidate an approval and distant unparked text cannot make a recoverable order',()=>{
 const f=fixture(),text=f.item('TextFrame',f.layer);text.contents='SIZE';text.position=[94,-14];
 const attrs=text.textRange.characterAttributes;
 attrs.textFont={name:'Brand-Medium'};attrs.size=17;attrs.fillColor={typename:'RGBColor',red:29,green:50,blue:90};
 text.textRanges=[{characterAttributes:attrs}];
 assert.equal(f.assign().ok,true);f.source.selection=[text];f.ok('assign','garmentSize');
 f.ok('reviewOrder');attrs.fillColor.red=101;
 assert.equal(f.run('generateOrder').message,staleReview);
 f.ok('clear','garmentLogo');text.position=[17000,-14];f.ok('reviewOrder');
 const before=f.app.documents.length;
 assert.match(f.run('generateOrder').message,/lienzo admitido para recuperar/);
 assert.equal(f.app.documents.length,before);
 assert.equal(f.app.activeDocument,f.source);
});
test('applied label layout and color override the placement and fill of linked size artwork',()=>{
 const f=fixture(),text=f.item('TextFrame',f.layer);text.contents='MUESTRA';text.position=[-45,-11];
 const attrs=text.textRange.characterAttributes;attrs.size=17;attrs.textFont={name:'ArialMT'};attrs.fillColor={red:1,green:2,blue:3};
 assert.equal(f.assign().ok,true);f.source.selection=[text];f.ok('assign','garmentSize');
 assert.equal(apply(f,customDesign).changed,true);
 f.ok('reviewOrder');f.ok('generateOrder');
 const labels=f.outputLabels();
 assert.deepEqual(labels.map(g=>g.textFrames[0].contents).sort(),['TALLA 08','TALLA 12']);
 for(const label of labels){
  const result=label.textFrames[0],logo=label.children.find(child=>child.typename==='RasterItem');
  assert.ok(logo.visibleBounds[2]<result.visibleBounds[0]);
  assert.equal(result.textRange.characterAttributes.textFont.name,'ArialMT');
  assert.equal(result.textRange.characterAttributes.size,17);
  assert.deepEqual([result.textRange.characterAttributes.fillColor.red,result.textRange.characterAttributes.fillColor.green,result.textRange.characterAttributes.fillColor.blue],[254,220,186]);
 }
 assert.equal(text.contents,'MUESTRA');assert.deepEqual(text.position,[-45,-11]);
 assert.equal(text.textRange.characterAttributes.fillColor.red,1);
});

test('scale with size registers multiple objects and anchors pants artwork to the piece across sizes',()=>{
 const f=fixture({pantsModel:true}),orderText='nombre,numero,talla,cantidad\nAna,07,S,1\nLuis,09,M,1';
 const left=f.bind(f.item('GroupItem',f.layer),'pantsLeft'),right=f.bind(f.item('GroupItem',f.layer),'pantsRight');
 f.item('PathItem',left);f.item('PathItem',right);
 const badge=f.item('PathItem',left),letter=f.item('TextFrame',left);
 badge.name='crest';badge.setEntirePath([[48,-18],[56,-18],[56,-24],[48,-24]]);
 letter.contents='07';letter.position=[21,-14];letter.textRange.characterAttributes.size=10;
 f.source.selection=[badge,letter];const registered=f.ok('unprotect');
 assert.equal(registered.state.scaledCount,2);assert.match(registered.message,/2 objetos/);
 f.ok('reviewOrder','',{orderText});f.ok('generateOrder','',{orderText});
 const output=f.app.activeDocument;
 const crests=output.pathItems.filter(p=>p.name==='crest'&&p.parent.clipped);
 assert.equal(crests.length,2);
 const widths=[];
 for(const crest of crests){
  const mask=crest.parent.pathItems.find(p=>p.clipping).geometricBounds,b=crest.geometricBounds;
  assert.ok(Math.abs(((b[0]+b[2])/2-mask[0])/(mask[2]-mask[0])-.65)<.001);
  assert.ok(Math.abs((mask[1]-b[1])/(mask[1]-mask[3])-.45)<.001);
  widths.push(b[2]-b[0]);
 }
 assert.notEqual(widths[0],widths[1]);
 assert.match(f.run('unprotect').message,/Vuelve a la plantilla/);
});

test('front bounds errors identify unnamed text and its source group for size M',()=>{
 const f=fixture({pantsModel:true}),orderText='nombre,numero,talla,cantidad\nAna,07,M,1';
 for(const role of ['pantsLeft','pantsRight']){
  const piece=f.bind(f.item('GroupItem',f.layer),role);f.item('PathItem',piece);
 }
 const front=replaceFrontGroup(f);
 const subgroup=f.item('GroupItem',front);subgroup.name='Patrocinadores';
 const text=f.item('TextFrame',subgroup);text.contents='PATROCINIO';text.position=[0,0];text.textRange.characterAttributes.size=50;
 f.source.selection=[text];f.ok('protect');
 // Simulate a smaller front mold while keeping the original art unchanged.
 const load=f.context.$.evalFile;
 f.context.$.evalFile=file=>{
  load(file);
  if(file.name==='models.jsxinc')vm.runInContext("var realRead=SFModels.fromDocument; SFModels.fromDocument=function(){var x=realRead(); var p=x.sizes[1].pieces[0];p.boundsPt=[0,0,150,-500]; for(var i=0;i<p.nodes.length;i++)p.nodes[i].anchor[0]=p.nodes[i].left[0]=p.nodes[i].right[0]=i===1||i===2?150:0; return x;};",f.context);
 };
 f.ok('reviewOrder','',{orderText});
 const result=f.run('generateOrder','',{orderText});
 assert.equal(result.ok,false);
 assert.match(result.message,/Talla M.*Frente.*PATROCINIO.*Patrocinadores/);
});
function replaceFrontGroup(f){
 const old=f.pieces.front;
 old.tags.getByName(binding).remove();
 const front=f.bind(f.item('GroupItem',f.layer),'front');old.move(front,'end');
 return front;
}

test('preview and order scale the visible crest inside a larger clipping mask',()=>{
 const f=fixture({pantsModel:true}),orderText='nombre,numero,talla,cantidad\nAna,07,S,1\nLuis,09,M,1';
 for(const role of ['pantsLeft','pantsRight']){
  const piece=f.bind(f.item('GroupItem',f.layer),role);f.item('PathItem',piece);
 }
 const front=replaceFrontGroup(f);front.clipped=true;
 const addPath=(parent,left,top,right,bottom)=>{
  const path=f.item('PathItem',parent);
  path.setEntirePath([[left,top],[right,top],[right,bottom],[left,bottom]]);
  return path;
 };
 const outer=addPath(front,0,0,100,-100);outer.clipping=true;
 const crest=f.item('GroupItem',front);crest.name='Recorte del escudo';crest.clipped=true;
 const oversized=addPath(crest,-20,20,350,-320);oversized.clipping=true;
 const mark=addPath(crest,60,-25,75,-40);mark.name='Escudo';
 addPath(crest,375,-25,390,-40);
 f.source.selection=[crest];f.ok('unprotect');
 const verify=()=>{
  const result=f.app.activeDocument.groupItems.filter(g=>g.name==='Recorte del escudo'&&!g.parent.tags.some(tag=>tag.value==='front'));
  assert.equal(result.length,2);
  for(const g of result){
   const art=g.pathItems.find(p=>p.name==='Escudo'),piece=g.parent.pathItems.find(p=>p.clipping&&p.parent===g.parent);
   const b=art.geometricBounds,m=piece.geometricBounds;
   assert.ok(Math.abs(((b[0]+b[2])/2-m[0])/(m[2]-m[0])-.675)<.001);
   assert.ok(Math.abs((m[1]-b[1])/(m[1]-m[3])-.25)<.001);
   assert.ok(g.clipped&&g.pathItems.some(p=>p.clipping));
  }
 };
 f.ok('preview','S,M');verify();
 f.source.activate();f.ok('reviewOrder','',{orderText});f.ok('generateOrder','',{orderText});verify();
 assert.deepEqual(oversized.geometricBounds,[-20,20,350,-320]);
});

test('large preview numbers stay editable and continue growing above the native point-size limit',()=>{
 const f=fixture({nativeText:true});
 const number=f.source.textFrames.find(p=>p.tags.some(tag=>tag.value==='number'));
 number.contents='00';number.position=[27,-4];
 number.textRange.characterAttributes.size=275;
 f.ok('preview','08,12');
 const numbers=f.app.activeDocument.textFrames.filter(p=>p.tags.some(tag=>tag.value==='number')).reverse();
 assert.equal(numbers.length,2);
 assert.ok(numbers[0].geometricBounds[1]-numbers[0].geometricBounds[3]>129.6);
 for(const p of numbers){
  const attrs=p.textRange.characterAttributes;
  assert.ok(attrs.size<=1296);
  assert.ok(attrs.horizontalScale>100&&attrs.verticalScale>100);
 }
 assert.ok(numbers[1].textRange.characterAttributes.verticalScale>numbers[0].textRange.characterAttributes.verticalScale);
 assert.equal(number.textRange.characterAttributes.size,275);
});

test('order replaces only the unsupported space glyph in the Ecuador font without changing CSV contents',()=>{
 const f=fixture({nativeText:true});
 const name=f.source.textFrames.find(p=>p.tags.some(tag=>tag.value==='name'));
 const font={name:'ECUADORWC2026GOMBOFONTS'};
 name.textRange.characterAttributes.textFont=font;
 name.textRange.characterAttributes.size=4;
 const number=f.source.textFrames.find(p=>p.tags.some(tag=>tag.value==='number'));
 number.textRange.characterAttributes.size=12;
 const options={orderText:'nombre,numero,talla,cantidad\nANA MARÍA,07,08,1'};
 f.ok('reviewOrder','',options);f.ok('generateOrder','',options);
 const result=f.app.activeDocument.textFrames.find(p=>p.contents==='ANA MARÍA'&&p.tags.some(tag=>tag.value==='name'));
 assert.equal(result.contents,'ANA MARÍA');
 assert.equal(result.characters[2].characterAttributes.textFont.name,font.name);
 assert.equal(result.characters[3].characterAttributes.textFont.name,'ArialMT');
 assert.equal(result.characters[4].characterAttributes.textFont.name,font.name);
 assert.equal(name.contents,'X');
});
