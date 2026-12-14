const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const binding='SUBLIFLOW_BINDING_V1';
const rejected='Selecciona un grupo completo o un rectángulo cerrado como pieza completa.';
const rectangle=[[0,0],[80,0],[80,40],[0,40]];
const tag=(item,name,value)=>Object.assign(item.tags.add(),{name,value});

function fixture(){
 const files=new Map(),app={documents:[],redraw(){},open(file){const d=files.get(file.fsName);d.activate();return d;}};
 const panelDir={parent:'.',toString:()=> 'panel'};
 function File(path){path=path.replace(/^\.\//,'');this.fsName=path;this.name=path.split('/').pop();this.parent=panelDir;this.exists=files.has(path)||Object.hasOwn(stubs,path)||fs.existsSync(path);}
 File.saveDialog=()=>new File('plantilla.ai');
 function collection(add,list){Object.defineProperty(list,'add',{value:add});return list;}
 function descendants(p){return (p.children||[]).flatMap(child=>[child,...descendants(child)]);}
 function parentItems(p){Object.defineProperties(p,{
  pageItems:{get:()=>descendants(p).filter(x=>x.typename!=='Layer')},
  groupItems:{get:()=>collection(()=>item('GroupItem',p),p.pageItems.filter(x=>x.typename==='GroupItem'))},
  textFrames:{get:()=>collection(()=>item('TextFrame',p),p.pageItems.filter(x=>x.typename==='TextFrame'))}
 });}
 function item(typename,parent,props={},placement='end'){
  const values=collection(()=>{const t={remove(){values.splice(values.indexOf(t),1);}};values.push(t);return t;},[]);
  values.getByName=name=>{const t=values.find(x=>x.name===name);if(!t)throw Error('Tag not found');return t;};
  const p={typename,name:typename,children:[],parent,tags:values,contents:'TEXTO',kind:'point',
   geometricBounds:[0,40,80,0],visibleBounds:[0,40,80,0],textRange:{characterAttributes:{}},...props,
   move(target,where){
    if(!['GroupItem','Layer'].includes(target.typename))throw Error('Target cannot contain page items');
    p.parent.children.splice(p.parent.children.indexOf(p),1);p.parent=target;
    where==='begin'?target.children.unshift(p):target.children.push(p);
   },
   duplicate(target,where){
    const props=Object.fromEntries(['name','contents','kind','pathPoints','closed','guides','clipping','geometricBounds','visibleBounds'].map(k=>[k,p[k]]));
    const copy=item(typename,target,structuredClone(props),where);
    for(const t of values)tag(copy,t.name,t.value);
    for(const child of p.children)child.duplicate(copy,'end');
    return copy;
   }
  };
  parentItems(p);
  placement==='begin'?parent.children.unshift(p):parent.children.push(p);return p;
 }
 function document(name){
  const doc={name,typename:'Document',documentColorSpace:'CMYK',children:[],selection:[],artboards:[{artboardRect:[0,300,500,0]}],
   activate(){app.activeDocument=doc;},close(){app.documents.splice(app.documents.indexOf(doc),1);},saveAs(file){files.set(file.fsName,doc);}};
  parentItems(doc);doc.layers={add:()=>item('Layer',doc)};app.documents.push(doc);doc.activate();return doc;
 }
 app.documents.add=()=>document('copia.ai');
 const source=document('maestro.ai'),layer=source.layers.add();
 function bound(role,typename='GroupItem',parent=layer){const p=item(typename,parent);tag(p,binding,role);return p;}
 const originals=Object.fromEntries(['front','back','sleeveLeft','sleeveRight','strip'].map(role=>[role,bound(role)]));
 function path(anchors=rectangle,props={},parent=layer){
  // Illustrator PathPoints is an indexed collection; each PathPoint has three [x,y] pairs.
  const points=Object.assign({length:anchors.length},anchors.map(a=>({anchor:[...a],leftDirection:[...a],rightDirection:[...a]})));
  return item('PathItem',parent,{closed:true,guides:false,clipping:false,pathPoints:points,...props});
 }
 const context=vm.createContext({app,File,IllustratorSaveOptions:function(){},TextType:{POINTTEXT:'point'},
  ElementPlacement:{PLACEATEND:'end',PLACEATBEGINNING:'begin'},SaveOptions:{DONOTSAVECHANGES:'discard'}});
 const stubs={
  'src/data/moldes-hombre.jsxinc':"var SFSizeRegistry={sizes:[{size:'M',pieces:[]}]};",
  'panel/models.jsxinc':'var SFModels={fromDocument:function(){return null;}};',
  'panel/preflight.jsxinc':'var SFPreflight={inspect:function(){return {errors:[],warnings:[],signature:"fixture"};}};',
  'panel/batch.jsxinc':`var SFBatch={render:function(source,registry,plan,matches){
    var output=app.documents.add(),layer=output.layers.add();
    matches(source,'name')[0].duplicate(layer,ElementPlacement.PLACEATEND);
    return {document:output,report:{uniforms:1,pieces:[],pageCount:1}};
   }};`,
  'src/core/order.js':'var SFOrder={plan:function(text,registry,config){return {uniforms:1,pieces:[],layout:{config:config,pageCount:1}};}};'
 };
 context.$={fileName:'panel/host.jsx',global:context,evalFile(file){
  const path=file.fsName;vm.runInContext(stubs[path]||fs.readFileSync(path,'utf8'),context,{filename:path});
 }};
 vm.runInContext(fs.readFileSync('panel/host.jsx','utf8'),context,{filename:'panel/host.jsx'});
 const dispatch=(action,role='',settings)=>JSON.parse(context.SFPanel.dispatch(action,role,null,settings));
 const items=(doc,role)=>doc.pageItems.filter(x=>x.tags.some(t=>t.name===binding&&t.value===role));
 return {source,app,files,layer,originals,bound,item,path,items,dispatch,
  assign(role,...selection){source.selection=selection;return dispatch('assign',role);},
  fields(nameParent=layer){return [bound('name','TextFrame',nameParent),bound('number','TextFrame')];}
 };
}

for(const role of ['front','back','sleeveLeft','sleeveRight','pantsLeft','pantsRight']){
 test(`asigna y valida un rectángulo completo para ${role}`,()=>{
  const f=fixture();f.fields();
  const shape=f.path(role==='front'?rectangle:[[10,20],[70,65],[46,97],[-14,52]]);
  const result=f.assign(role,shape);
  assert.equal(result.ok,true,result.message);
  assert.equal(result.message,'Selección asignada. Guarda tu AI o una copia de plantilla para conservar el vínculo.');
  assert.equal(result.state.bindings[role].count,1);
  assert.deepEqual(f.items(f.source,role),[shape]);
  assert.equal(shape.parent,f.layer);
  if(role.startsWith('pants'))f.bound(role==='pantsLeft'?'pantsRight':'pantsLeft');
  const validated=f.dispatch('validate');assert.equal(validated.ok,true,validated.message);
  assert.deepEqual(validated.validation,{errors:[],warnings:[]});
 });
}

test('acepta lados rectos con controles colineales y anclas en orden inverso',()=>{
 const f=fixture();f.fields();const p=f.path(rectangle.slice().reverse());
 p.pathPoints[0].rightDirection=[20,40];p.pathPoints[1].leftDirection=[60,40];
 const result=f.assign('front',p);assert.equal(result.ok,true,result.message);
 assert.equal(f.dispatch('validate').ok,true);
});

const nonRectangles={
 abierto:f=>f.path(rectangle,{closed:false}),
 guía:f=>f.path(rectangle,{guides:true}),
 máscara:f=>f.path(rectangle,{clipping:true}),
 'parte de un trazado compuesto':f=>f.path(rectangle,{},f.item('CompoundPathItem',f.layer)),
 curva:f=>{const p=f.path();p.pathPoints[1].leftDirection=[60,11];return p;},
 'curva con anclas rectangulares y control fuera del lado':f=>{const p=f.path();p.pathPoints[0].rightDirection=[-20,0];return p;},
 triángulo:f=>f.path(rectangle.slice(0,3)),
 trapecio:f=>f.path([[0,0],[80,0],[70,40],[10,40]]),
 'paralelogramo inclinado':f=>f.path([[0,0],[80,0],[95,40],[15,40]]),
 cruzado:f=>f.path([rectangle[0],rectangle[2],rectangle[1],rectangle[3]]),
 degenerado:f=>f.path([[0,0],[80,0],[80,0],[0,0]])
};
for(const [description,make] of Object.entries(nonRectangles)){
 test(`rechaza ${description} al asignar y al revisar, sin reemplazar un vínculo`,()=>{
  const f=fixture();f.fields();const invalid=make(f);
  const result=f.assign('front',invalid);
  assert.equal(result.ok,false);assert.equal(result.message,rejected);
  assert.equal(result.state.bindings.front.count,1);assert.deepEqual(f.items(f.source,'front'),[f.originals.front]);
  f.dispatch('clear','front');tag(invalid,binding,'front');
  const validated=f.dispatch('validate');assert.equal(validated.ok,false);
  assert.equal(validated.message,'front debe ser un grupo o un rectángulo cerrado.');
  assert.deepEqual(validated.validation,{errors:[validated.message],warnings:[]});
 });
}

test('conserva la excepción de tira, los grupos y los campos de texto',()=>{
 const f=fixture();const [name,number]=f.fields(f.originals.back);
 for(const p of [f.path(rectangle,{closed:false}),f.item('CompoundPathItem',f.layer)]){
  assert.equal(f.assign('strip',p).ok,true);assert.equal(f.dispatch('validate').ok,true);
 }
 const group=f.item('GroupItem',f.layer);assert.equal(f.assign('front',group).ok,true);
 assert.equal(f.assign('name',f.originals.back).ok,true);assert.equal(f.assign('number',number).ok,true);
 assert.equal(f.assign('name',f.path()).ok,false);assert.deepEqual(f.items(f.source,'name'),[name]);
 assert.equal(f.assign('front',group,f.path()).ok,false);assert.deepEqual(f.items(f.source,'front'),[group]);
 assert.equal(f.dispatch('validate').ok,true);
});

test('rechaza asignar un texto como tira sin reemplazar los vínculos',()=>{
 const f=fixture();f.fields();const text=f.item('TextFrame',f.layer);
 const before=f.dispatch('status').state;
 const result=f.assign('strip',text);
 assert.deepEqual(result,{ok:false,state:before,message:'Selecciona un grupo completo de una sola pieza.',errorLine:null,errorFile:null});
 assert.deepEqual(f.dispatch('status').state,before);
 assert.deepEqual(f.items(f.source,'strip'),[f.originals.strip]);
});

test('rechaza validar una tira no permitida sin modificar los vínculos',()=>{
 const f=fixture();f.fields();f.dispatch('clear','strip');
 const invalid=f.bound('strip','TextFrame'),before=f.dispatch('status').state;
 const result=f.dispatch('validate'),message='strip debe ser un grupo.';
 assert.deepEqual(result,{ok:false,state:before,message,validation:{errors:[message],warnings:[]}});
 assert.deepEqual(f.dispatch('status').state,before);
 assert.deepEqual(f.items(f.source,'strip'),[invalid]);
});

function backFields(f,doc,parentFor,backType){
 const [back]=f.items(doc,'back');assert.equal(f.items(doc,'back').length,1);
 assert.equal(back.typename,backType);
 for(const [role,contents] of [['name','PÉREZ'],['number','07']]){
  const fields=f.items(doc,role);assert.equal(fields.length,1);
  const [p]=fields;assert.equal(p.typename,'TextFrame');assert.equal(p.contents,contents);
  assert.equal(p.tags.filter(t=>t.name===binding).length,1);
  assert.equal(p.parent,parentFor(back));
 }
 if(backType==='PathItem')assert.deepEqual(backStack(f,doc),['number','name','back']);
 return back;
}
function backStack(f,doc){
 const [back]=f.items(doc,'back');
 const pieces=Object.fromEntries(['back','name','number'].map(role=>[role,f.items(doc,role)[0]]));
 return back.parent.children.map(p=>Object.keys(pieces).find(role=>pieces[role]===p)).filter(Boolean);
}
const settings={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'material',labelsEnabled:false,labelFontPt:12,
 orderText:'nombre,numero,talla,cantidad\nPÉREZ,07,M,1',orderName:'fixture.csv'};
for(const backType of ['PathItem','GroupItem']){
 function setup(){
  const f=fixture(),group=backType==='GroupItem',back=group?f.originals.back:f.path();
  const nameParent=group?back:f.item('GroupItem',f.layer);
  const [name,number]=f.fields(nameParent);name.contents='PÉREZ';number.contents='07';
  if(!group)number.move(nameParent,'end');
  if(!group){f.dispatch('clear','back');tag(back,binding,'back');}
  return {f,back,parentFor:group?back=>back:back=>back.parent};
 }
 test(`Guardar copia conserva campos sin duplicar cuando espalda es ${backType}`,()=>{
  const {f,back,parentFor}=setup(),result=f.dispatch('save');
  assert.equal(result.ok,true,result.message);assert.equal(result.message,'Copia de plantilla guardada: plantilla.ai');
  const saved=f.files.get('plantilla.ai');assert.notEqual(saved,f.source);
  assert.equal(backFields(f,saved,parentFor,backType).parent.name,'back');
  assert.equal(f.dispatch('validate').ok,true);
  assert.equal(f.items(f.source,'number')[0].parent,backType==='GroupItem'?f.layer:f.items(f.source,'name')[0].parent);
  assert.equal(back.parent,f.layer);
 });
 test(`Retomar pedido recupera los campos del maestro con espalda ${backType}`,()=>{
  const {f,parentFor}=setup(),review=f.dispatch('reviewOrder','',settings);
  assert.equal(review.ok,true,review.message);
  const generated=f.dispatch('generateOrder','',settings);assert.equal(generated.ok,true,generated.message);
  assert.equal(generated.report.recoverable,true);
  const saved=f.app.activeDocument,root=saved.groupItems[0];
  assert.equal(root.parent.visible,false);assert.equal(root.parent.printable,false);
  // The generated artwork has a second name tag; only the hidden master may be restored.
  assert.equal(f.items(saved,'name').length,2);
  const stored=backFields(f,root,parentFor,backType);assert.equal(stored.parent,root);
  f.files.set('pedido.ai',saved);
  const restored=f.dispatch('restoreJob','pedido.ai');assert.equal(restored.ok,true,restored.message);
  assert.equal(restored.order.editableRows[0].numero,'07');
  assert.equal(restored.state.bindings.name.count,1);assert.equal(restored.state.bindings.number.count,1);
  assert.notEqual(f.app.activeDocument,saved);
  assert.equal(backFields(f,f.app.activeDocument,parentFor,backType).parent.name,'back');
  assert.equal(f.dispatch('validate').ok,true);
 });
}

function mixedBack(){
 const f=fixture(),parent=f.item('GroupItem',f.layer),name=f.bound('name','TextFrame',parent);
 const unrelated=f.item('GroupItem',parent,{name:'Arte no vinculado'}),nested=f.path(rectangle,{},unrelated);
 const back=f.path(rectangle,{},parent),number=f.bound('number','TextFrame',parent);
 name.contents='PÉREZ';number.contents='07';
 const assigned=f.assign('back',back);assert.equal(assigned.ok,true,assigned.message);
 const sourceChildren=[name,unrelated,back,number];
 assert.deepEqual(parent.children,sourceChildren);
 return {f,parent,sourceChildren,unrelated,nested};
}

test('Guardar copia conserva una pila mixta de textos y rectángulo sin aplanar arte ajeno',()=>{
 const {f,parent,sourceChildren,unrelated,nested}=mixedBack();
 const result=f.dispatch('save');assert.equal(result.ok,true,result.message);
 const saved=f.files.get('plantilla.ai'),[back]=f.items(saved,'back');
 assert.equal(back.parent.name,'back');
 assert.deepEqual(backStack(f,saved),['name','back','number']);
 assert.equal(back.parent.children.length,3);
 assert.deepEqual(parent.children,sourceChildren);
 assert.deepEqual(unrelated.children,[nested]);
});

test('el maestro oculto y el pedido recuperado conservan la pila mixta del rectángulo',()=>{
 const {f,parent,sourceChildren,unrelated,nested}=mixedBack();
 const review=f.dispatch('reviewOrder','',settings);assert.equal(review.ok,true,review.message);
 const generated=f.dispatch('generateOrder','',settings);assert.equal(generated.ok,true,generated.message);
 assert.equal(generated.report.recoverable,true);
 const saved=f.app.activeDocument,root=saved.groupItems[0];
 const hiddenStack=backStack(f,root);
 assert.equal(root.parent.visible,false);
 assert.equal(root.pageItems.some(p=>p.name===unrelated.name),false);
 f.files.set('pedido.ai',saved);
 const restored=f.dispatch('restoreJob','pedido.ai');assert.equal(restored.ok,true,restored.message);
 const recovered=f.app.activeDocument;
 assert.equal(f.items(recovered,'back')[0].parent.children.length,3);
 assert.equal(restored.state.bindings.name.count,1);assert.equal(restored.state.bindings.number.count,1);
 assert.deepEqual({hidden:hiddenStack,recovered:backStack(f,recovered)},
  {hidden:['name','back','number'],recovered:['name','back','number']});
 assert.deepEqual(parent.children,sourceChildren);
 assert.deepEqual(unrelated.children,[nested]);
});
