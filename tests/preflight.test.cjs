const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
function fixture(){
 const context=vm.createContext({TextType:{AREATEXT:'area'},app:{textFonts:{getByName(name){if(name==='Missing')throw Error('Missing');return {name};}}}});
 vm.runInContext(fs.readFileSync('panel/preflight.jsxinc','utf8'),context);
 const doc={typename:'Document',pageItems:[]},roots={};
 function item(type,parent,extra={}){const n=Object.assign({typename:type,parent,geometricBounds:[0,100,100,0],tags:{getByName(){throw Error('No tag');}},name:type,hidden:false,locked:false},extra);doc.pageItems.push(n);return n;}
 for(const role of ['front','back','sleeveLeft','sleeveRight'])roots[role]=item('GroupItem',doc);
 return {doc,roots,item,inspect:()=>context.SFPreflight.inspect(doc,(_,role)=>roots[role]?[roots[role]]:[])};
}
test('preflight limita recursos a piezas vinculadas y registra cambios del maestro',()=>{
 const f=fixture();f.item('PlacedItem',f.doc,{file:{exists:false,fsName:'irrelevante.png'}});
 assert.equal(f.inspect().errors.length,0);const before=f.inspect().signature;
 f.item('TextFrame',f.roots.back,{contents:'NOMBRE',textRanges:[{characterAttributes:{textFont:{name:'Arial'},size:30}}]});
 assert.notEqual(f.inspect().signature,before);
});

test('revisión incluye recursos de ambos pantalones y sus cambios en la firma',()=>{const f=fixture(),before=f.inspect().signature;f.roots.pantsLeft=f.item('GroupItem',f.doc);f.roots.pantsRight=f.item('GroupItem',f.doc);f.item('PlacedItem',f.roots.pantsRight,{file:{exists:false,fsName:'logo-pantalon.png'}});assert.match(f.inspect().errors.join('\n'),/logo-pantalon/);assert.notEqual(f.inspect().signature,before);});
test('preflight detecta vínculo roto, fuente inaccesible, ocultos y texto de área desbordado',()=>{
 const f=fixture();f.item('PlacedItem',f.roots.front,{file:{exists:false,fsName:'logo.png'}});
 f.item('PathItem',f.roots.front,{hidden:true});
 f.item('TextFrame',f.roots.back,{contents:'Texto completo',kind:'area',lines:[{contents:'Texto'}],textRanges:[{characterAttributes:{textFont:{name:'Missing'},size:30}}]});
 const errors=f.inspect().errors.join('\n');assert.match(errors,/logo.png/);assert.match(errors,/fuente/);assert.match(errors,/oculto/);assert.match(errors,/desbordado/);
});
test('preflight rechaza protección anidada y piezas obligatorias ausentes',()=>{
 const f=fixture(),tag={getByName(){return {value:'fixed'};}};
 const group=f.item('GroupItem',f.roots.front,{tags:tag});f.item('PathItem',group,{tags:tag});delete f.roots.sleeveLeft;
 const errors=f.inspect().errors.join('\n');assert.match(errors,/contenedor/);assert.match(errors,/sleeveLeft/);
});
test('inspección incluye textos vinculados que están fuera de las piezas',()=>{
 const f=fixture();f.roots.name=f.item('TextFrame',f.doc,{contents:'NOMBRE',textRanges:[{characterAttributes:{textFont:{name:'Missing'},size:30}}]});const report=f.inspect();assert.match(report.errors.join('\n'),/fuente/);const before=report.signature;f.roots.name.contents='OTRO NOMBRE';assert.notEqual(f.inspect().signature,before);
});
