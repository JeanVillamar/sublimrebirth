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
function fixture({reopenLogo=false,privateLabel=false,missingLabel=false,picker='png'}={}){
 const docs=[],saved=new Map(),app={documents:docs,redraw(){},textFonts:{getByName:name=>({name})},open(f){const d=saved.get(f.fsName);if(!docs.includes(d))docs.push(d);d.activate();return d;}};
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
  const collections={layers:'Layer',groupItems:'GroupItem',pathItems:'PathItem',textFrames:'TextFrame',placedItems:'PlacedItem'};
  Object.defineProperty(p,'pageItems',{get:()=>descendants(p).filter(x=>x.typename!=='Layer')});
  for(const [plural,type] of Object.entries(collections))Object.defineProperty(p,plural,{get:()=>collect(descendants(p).filter(x=>x.typename===type),()=>{const added=item(type,p,'begin');if(type==='Layer')(typename==='Document'?p:app.activeDocument).activeLayer=added;return added;})});
  Object.defineProperties(p,{geometricBounds:{get(){
   if(p.pathPoints.length){const pts=p.pathPoints.flatMap(n=>[n.anchor,n.leftDirection,n.rightDirection]);return [Math.min(...pts.map(a=>a[0])),Math.max(...pts.map(a=>a[1])),Math.max(...pts.map(a=>a[0])),Math.min(...pts.map(a=>a[1]))];}
   const size=p.textRange.characterAttributes.size||12;
   return typename==='TextFrame'?[p.position[0],p.position[1],p.position[0]+p.contents.length*size*.6,p.position[1]-size]:p.box.slice();
  }},visibleBounds:{get:()=>p.geometricBounds}});
  p.setEntirePath=coords=>{p.pathPoints=coords.map(a=>({anchor:[...a],leftDirection:[...a],rightDirection:[...a]}));};
  function transform(fn){
   const a=fn(p.box[0],p.box[1]),b=fn(p.box[2],p.box[3]);p.box=[Math.min(a[0],b[0]),Math.max(a[1],b[1]),Math.max(a[0],b[0]),Math.min(a[1],b[1])];
   p.position=fn(...p.position);for(const n of p.pathPoints)for(const k of ['anchor','leftDirection','rightDirection'])n[k]=fn(...n[k]);for(const child of p.children)child.transform(fn);
  }
  p.transform=transform;p.translate=(x,y)=>transform((a,b)=>[a+x,b+y]);p.rotate=()=>transform((x,y)=>[-y,x]);p.resize=(x,y)=>transform((a,b)=>[a*x/100,b*y/100]);
  function insert(target,placement){placement==='begin'?target.children.unshift(p):target.children.push(p);}
  p.move=(target,placement)=>{p.parent.children.splice(p.parent.children.indexOf(p),1);p.parent=target;insert(target,placement);};p.zOrder=()=>p.move(p.parent,'begin');
  p.duplicate=(target,placement)=>{
   const out=item(typename,target,placement);for(const k of ['name','position','box','pathPoints','contents','textRange','closed','clipped','clipping','embedded','hidden'])out[k]=structuredClone(p[k]);
   for(const t of p.tags)Object.assign(out.tags.add(),{name:t.name,value:t.value});for(const child of p.children)child.duplicate(out,'end');return out;
  };
  if(parent)insert(parent,where);return p;
 }
 docs.add=()=>{
  const d=item('Document');d.name='synthetic.ai';d.documentColorSpace='RGB';d.selection=[];d.layers.add();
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
 const stubs={'panel/data/moldes-hombre.jsxinc':modelSource,'panel/models.jsxinc':'var SFModels={fromDocument:function(){return null;}};'};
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
test('quitar vínculo en el pedido generado desvincula el PNG guardado sin borrar el ráster ni cambiar la salida',()=>{
 const f=fixture();f.ok('importLogo');f.ok('reviewOrder');f.ok('generateOrder');
 const output=f.app.activeDocument,items=output.pageItems,stored=items.find(p=>p.typename==='RasterItem'&&p.tags.length);
 const master=stored.parent,layer=master.parent,storedBounds=stored.visibleBounds;
 assert.notEqual(output,f.source);assert.equal(layer.visible,false);assert.equal(layer.printable,false);
 const outputArt=()=>f.outputLabels().map(g=>g.pageItems.map(p=>[p.typename,p.contents,p.visibleBounds]));
 const printed=outputArt(),boards=output.artboards.map(a=>Array.from(a.artboardRect));
 const sizes=()=>f.outputLabels().map(g=>g.textFrames[0].contents);
 assert.deepEqual(sizes(),['08','12']);
 const state=f.ok('status').state,sourceItems=f.source.pageItems,sourceLogo=sourceItems.find(p=>p.typename==='RasterItem'&&p!==f.logo);
 const result=f.ok('clear',role);
 assert.deepEqual(result,{ok:true,state:{...state,bindings:{...state.bindings,[role]:{count:0}},garmentLabel:{kind:'missing',message:'Sin logo vinculado: no se imprimirá etiqueta integrada'}},message:'Vínculo retirado. El diseño se conserva.'});
 assert.equal(f.app.activeDocument,output);assert.deepEqual(sizes(),['08','12']);
 assert.deepEqual(outputArt(),printed);assert.deepEqual(output.artboards.map(a=>Array.from(a.artboardRect)),boards);
 assert.equal(output.pageItems.includes(stored),true,'el maestro debe retener el ráster incrustado');
 assert.deepEqual(output.pageItems,items);assert.equal(stored.parent,master);assert.equal(master.parent,layer);
 assert.equal(layer.visible,false);assert.equal(layer.printable,false);assert.equal(stored.embedded,true);assert.deepEqual(stored.visibleBounds,storedBounds);
 assert.equal(stored.tags.some(t=>t.name===binding),false);
 assert.deepEqual(f.source.pageItems,sourceItems);assert.equal(sourceLogo.tags.getByName(binding).value,role);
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
 // Replace only the synthetic registry loader; the preview still builds and clips its actual contour.
 f.context.$.evalFile=(()=>{const original=f.context.$.evalFile;return file=>{
  original(file);if(!file.name.startsWith('moldes-'))return;
  vm.runInContext(`var nodes=SFSizeRegistry.sizes[0].pieces[0].nodes;nodes[2].left=[400,-390];nodes[3].right=[210,-500];`,f.context);
 };})();
 f.ok('preview','08');const label=f.outputLabels()[0],mask=label.parent.pathItems.find(p=>p.clipping).geometricBounds,bg=label.pathItems[0].geometricBounds;
 assert.ok(mask[2]-bg[2]>5*pt||bg[3]-mask[3]>5*pt);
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
