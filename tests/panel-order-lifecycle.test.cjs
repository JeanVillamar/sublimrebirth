const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function host(){
 const calls={render:0,save:0,dialog:0},app={documents:[]};let customModel=null;
 const source={typename:'Document',name:'plantilla.ai',pageItems:[],activate(){app.activeDocument=this;}};app.documents.push(source);app.activeDocument=source;
 const roots={};for(const role of ['front','back','sleeveLeft','sleeveRight','strip','name','number']){
  const item={typename:role==='name'||role==='number'?'TextFrame':'GroupItem',parent:source,name:role,kind:'point',geometricBounds:[0,100,100,0],tags:{length:1,0:{name:'SUBLIFLOW_BINDING_V1',value:role},getByName(key){if(key==='SUBLIFLOW_BINDING_V1')return {value:role};throw Error('tag');}}};roots[role]=item;source.pageItems.push(item);
 }roots.name.parent=roots.back;roots.number.parent=roots.back;
 function Folder(path){this.fsName=String(path);this.exists=true;}
 function File(path){this.fsName=String(path);this.name=this.fsName.split('/').at(-1);this.parent=new Folder('/extension');this.exists=/\.(jsx|js|jsxinc|xml)$/.test(this.name);this.open=()=>true;this.close=()=>{};this.read=()=> 'nombre,numero,talla,cantidad\nAna,07,M,1';}
 File.saveDialog=()=>{calls.dialog++;return new File('/out/pedido.ai');};
 const order={valid:true,rows:[],errors:[],warnings:[],uniforms:1};
 const output={typename:'Document',name:'pedido.ai',pageItems:[],activate(){app.activeDocument=this;},saveAs(){calls.save++;}};
 const globals={SFJob:require('../src/core/job'),SFPreviewLayout:{},SFCompat:require('../src/core/compat'),SFCsv:require('../src/core/csv'),SFOrder:{plan:(text,r,c)=>{calls.csv=text;return {order,pieces:[{}],layout:{config:c,distributionMode:c.mode,pageCount:1}};}}};
 const context=vm.createContext({app,File,Folder,TextType:{POINTTEXT:'point'},IllustratorSaveOptions:function(){},$:{fileName:'/extension/host.jsx',global:globals,evalFile(){}},SFModels:{fromDocument:()=>customModel},SFSizeRegistry:{sizes:[{size:'M',pieces:[]}]},SFPreview:{render(source,registry,boards,sizes){calls.previewSizes=Array.from(sizes);calls.previewRegistry=registry;return {report:{pieces:[]}};}},SFJobs:{attach(output,source,data,matches){assert.equal(matches(source,'name').length,1);}},SFPreflight:{inspect:()=>({errors:[],warnings:[],signature:'master'})},SFBatch:{render(source,registry,plan,matches){calls.render++;app.documents.push(output);output.activate();assert.equal(matches(source,'back').length,1);return {document:output,report:{uniforms:1,pieces:[{}],pageCount:1}};}}});
 vm.runInContext(fs.readFileSync('panel/host.jsx','utf8'),context);
 const settings={widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'material'};
 return {calls,app,source,output,setModel(m){customModel=m;},forbidInactiveReads(){const items=source.pageItems;calls.sourceReads=0;Object.defineProperty(source,'pageItems',{get(){calls.sourceReads++;if(app.activeDocument!==source)throw Error('No se debe recorrer el maestro inactivo');return items;}});},run(action,role,extra){return JSON.parse(context.SFPanel.dispatch(action,action==='loadCsv'?'/list.csv':role||'',null,{...settings,...extra}));}};
}
test('revisar no renderiza; generar renderiza una sola vez y deja el resultado abierto',()=>{
 const h=host();assert.equal(h.run('loadCsv').ok,true);
 assert.equal(h.run('reviewOrder').reviewed,true);assert.equal(h.calls.render,0);assert.equal(h.app.documents.length,1);
 assert.equal(h.run('generateOrder').generated,true);assert.equal(h.calls.render,1);assert.equal(h.calls.save,0);assert.equal(h.app.activeDocument,h.output);
});
test('vínculos se leen una vez por operación y se reutilizan al quedar el maestro inactivo',()=>{
 const h=host();h.forbidInactiveReads();assert.equal(h.run('loadCsv').ok,true);assert.equal(h.run('reviewOrder').ok,true);assert.equal(h.run('generateOrder').ok,true);assert.equal(h.calls.sourceReads,2);
});

test('vista previa compara solo las tallas del modelo activo sin conservar tallas de la ejecución anterior',()=>{const h=host();assert.equal(h.run('preview','S,M,L').ok,true);assert.deepEqual(h.calls.previewSizes,['S','M','L']);h.setModel({schemaVersion:1,name:'Juvenil',sizes:[{size:'12',pieces:[]}]});assert.equal(h.run('preview','all').ok,true);assert.deepEqual(h.calls.previewSizes,['12']);assert.equal(h.calls.previewRegistry.name,'Juvenil');});

test('pedido manual no necesita archivo; modificar jugadores después de revisar impide generar',()=>{const h=host(),first='nombre,numero,talla,cantidad\nPEREZ,07,M,1';assert.equal(h.run('reviewOrder','',{orderText:first,orderName:'Pedido manual'}).reviewed,true);assert.equal(h.calls.csv,first);assert.equal(h.run('generateOrder','',{orderText:first.replace('07','09'),orderName:'Pedido manual'}).ok,false);assert.equal(h.calls.render,0);assert.equal(h.run('reviewOrder','',{orderText:first.replace(',1',',0')}).ok,false);});
