const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function fixture(){
 const doc={typename:'Document',name:'nuevo.ai',groupItems:[],pageItems:[],selection:[]},layer={typename:'Layer',parent:doc,pageItems:[]},roots={};
 function item(typename,parent=layer,role){const values=[];values.add=function(){const tag={name:'',value:'',remove(){values.splice(values.indexOf(tag),1);}};values.push(tag);return tag;};values.getByName=function(name){const v=values.find(t=>t.name===name);if(!v)throw Error('tag');return v;};const p={typename,parent,pageItems:[],name:typename,kind:'point',contents:'TEXTO',geometricBounds:[10,90,80,70],tags:values};doc.pageItems.push(p);if(parent.pageItems)parent.pageItems.push(p);if(role){const t=p.tags.add();t.name='SUBLIFLOW_BINDING_V1';t.value=role;}return p;}
 for(const role of ['front','back','sleeveLeft','sleeveRight','strip'])roots[role]=item('GroupItem',layer,role);
 function File(){this.parent={};this.exists=true;}const c=vm.createContext({app:{documents:[doc],activeDocument:doc,redraw(){}},File,$:{fileName:'host.jsx',evalFile(){vm.runInContext(fs.readFileSync('panel/jobs.jsxinc','utf8'),c);}},TextType:{POINTTEXT:'point'}});vm.runInContext(fs.readFileSync('panel/host.jsx','utf8'),c);
 return {doc,layer,roots,item,assign(role,selection){doc.selection=selection;return JSON.parse(c.SFPanel.dispatch('assign',role));},protect(selection){doc.selection=selection;return JSON.parse(c.SFPanel.dispatch('protect',''));},adapt(action,selection){doc.selection=selection;return JSON.parse(c.SFPanel.dispatch(action,''));},validate(){return JSON.parse(c.SFPanel.dispatch('validate',''));}};
}
test('vincula textos independientes sin moverlos al grupo de espalda',()=>{
 const f=fixture(),name=f.item('TextFrame'),number=f.item('TextFrame');assert.equal(f.assign('name',[name]).ok,true);assert.equal(f.assign('number',[number]).ok,true);assert.equal(name.parent,f.layer);assert.equal(number.parent,f.layer);assert.equal(f.validate().ok,true);
 assert.equal(f.protect([name]).ok,true);assert.equal(name.tags.getByName('SUBLIFLOW_ADAPTATION_V1').value,'fixed');assert.equal(name.parent,f.layer);
});
test('acepta letras en edición, cursor y grupos con un solo texto editable',()=>{
 const f=fixture(),name=f.item('TextFrame'),group=f.item('GroupItem'),number=f.item('TextFrame',group);f.item('PathItem',group);
 assert.equal(f.assign('name',{typename:'TextRange',parent:name,length:3}).ok,true);assert.equal(f.assign('name',{typename:'InsertionPoint',parent:{typename:'TextRange',parent:name}}).ok,true);
 assert.equal(f.assign('number',[group]).ok,true);assert.equal(number.tags.getByName('SUBLIFLOW_BINDING_V1').value,'number');assert.equal(number.parent,group);
 assert.equal(f.protect([group]).ok,true);assert.equal(number.tags.getByName('SUBLIFLOW_ADAPTATION_V1').value,'fixed');
});
test('selecciones ambiguas o dentro de otra pieza no sustituyen vínculos correctos',()=>{
 const f=fixture(),original=f.item('TextFrame');f.assign('name',[original]);const group=f.item('GroupItem');f.item('TextFrame',group);f.item('TextFrame',group);
 assert.equal(f.assign('name',[group]).ok,false);assert.equal(original.tags.getByName('SUBLIFLOW_BINDING_V1').value,'name');
 assert.equal(f.assign('number',[f.item('TextFrame',f.roots.front)]).ok,false);assert.equal(f.assign('number',[f.item('PathItem')]).ok,false);assert.equal(f.assign('number',[]).ok,false);
});

test('quita solo las reglas de los objetos seleccionados y conserva sus vínculos',()=>{
 const f=fixture(),logo=f.item('GroupItem',f.roots.front),other=f.item('PathItem',f.roots.front),name=f.item('TextFrame');
 assert.equal(f.assign('name',[name]).ok,true);
 assert.equal(f.protect([logo,name]).ok,true);
 assert.equal(f.adapt('unprotect',[other]).ok,true);
 const result=f.adapt('clearAdaptation',[logo,name]);
 assert.equal(result.ok,true);
 assert.equal(result.state.fixedCount,0);
 assert.equal(result.state.scaledCount,1);
 assert.equal(name.tags.getByName('SUBLIFLOW_BINDING_V1').value,'name');
 assert.equal(logo.parent,f.roots.front);
 assert.equal(f.adapt('clearAdaptation',[]).ok,false);
});

test('quita todas las reglas de la plantilla sin requerir una selección',()=>{
 const f=fixture(),logo=f.item('GroupItem',f.roots.front),other=f.item('PathItem',f.roots.front);
 assert.equal(f.protect([logo]).ok,true);
 assert.equal(f.adapt('unprotect',[other]).ok,true);
 const result=f.adapt('clearAllAdaptation',[]);
 assert.equal(result.ok,true);
 assert.equal(result.state.fixedCount,0);
 assert.equal(result.state.scaledCount,0);
 assert.equal(f.roots.front.tags.getByName('SUBLIFLOW_BINDING_V1').value,'front');
 assert.equal(f.adapt('clearAllAdaptation',[]).ok,true);
});
