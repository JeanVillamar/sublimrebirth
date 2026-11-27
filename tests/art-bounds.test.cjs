const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});vm.runInContext(fs.readFileSync('panel/preview.jsxinc','utf8'),context);
function bounds(item){return Array.from(context.SFPreview.artBounds(item));}
function path(b,extra={}){return {typename:'PathItem',geometricBounds:b,...extra};}
function group(children,clipped=false){const g={typename:'GroupItem',clipped,pageItems:children,geometricBounds:[-1000,1000,1000,-1000]};for(const p of children)p.parent=g;return g;}
test('máscara visible define tamaño y centro aunque el estampado oculto sea mucho mayor',()=>{const g=group([path([0,45,93,0],{clipping:true}),path([-100,150,200,-100])],true);assert.deepEqual(bounds(g),[0,45,93,0]);});
test('grupos anidados usan sus recortes y omiten objetos ocultos y guías',()=>{const sleeve=group([path([10,50,100,5],{clipping:true}),path([-200,1000,300,-900])],true),outer=group([sleeve,path([0,60,5,0]),path([-500,600,800,-600],{hidden:true}),path([-999,999,999,-999],{guides:true})]);assert.deepEqual(bounds(outer),[0,60,100,0]);});
test('máscara compuesta conserva sus límites; un recorte no identificado produce un error explícito',()=>{const compound={typename:'CompoundPathItem',geometricBounds:[0,40,80,0],pathItems:[{clipping:true}]};assert.deepEqual(bounds(group([compound,path([-100,100,200,-100])],true)),[0,40,80,0]);assert.throws(()=>bounds(group([path([0,40,80,0])],true)),/máscara/);});
