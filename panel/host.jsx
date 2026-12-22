/* Puente ES3 para Illustrator CC 2017. Los vínculos se guardan en tags de objetos. */
var SFPanel=(function(){
 var panelHome=new File($.fileName).parent,templateSource=null,generatedOutput=null;
 var csvMemory=null,reviewMemory=null,modelDraft=null,modelDraftId=null,modelDraftFingerprint=null;
 var bindingDocument=null,bindingIndex=null,bindingItems=null;
 var pngKey='SUBLIFLOW_IMPORTED_PNG_V1',pngLayer='SUBLIFLOW - LOGO PNG - NO IMPRIMIR';
 var key='SUBLIFLOW_BINDING_V1',roles=['front','back','sleeveLeft','sleeveRight','strip','pantsLeft','pantsRight','name','number','garmentLogo','garmentSize','pantsNumber'];
 function encode(v){
  if(v===null)return 'null';if(typeof v==='string')return '"'+v.replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\x00-\x1f]/g,function(c){return '\\u'+('000'+c.charCodeAt(0).toString(16)).slice(-4);})+'"';
  if(typeof v==='number'||typeof v==='boolean')return String(v);
  var a=[],i,k;if(v instanceof Array){for(i=0;i<v.length;i++)a.push(encode(v[i]));return '['+a.join(',')+']';}
  for(k in v)if(v.hasOwnProperty(k))a.push(encode(k)+':'+encode(v[k]));return '{'+a.join(',')+'}';
 }
 function tagValue(item,name){try{var tags=item.tags,length=tags.length;for(var ti=0;ti<length;ti++)if(tags[ti].name===name)return tags[ti].value;}catch(e){}return '';}
 function roleOf(item){return tagValue(item,key);}
 function remove(item){try{item.tags.getByName(key).remove();}catch(e){}}
 function doc(){if(!app.documents.length)throw new Error('Abre el diseño maestro en Illustrator.');return app.activeDocument;}
 function validRole(role){for(var i=0;i<roles.length;i++)if(roles[i]===role)return;throw new Error('Tipo de vínculo no permitido.');}
 function resetBindings(){bindingDocument=null;bindingIndex=null;bindingItems=null;}
 function prepareBindings(d){if(bindingDocument===d&&bindingIndex)return;var index={},items=[],collection=d.pageItems,length=collection.length;for(var ri=0;ri<roles.length;ri++)index[roles[ri]]=[];for(var pi=0;pi<length;pi++){var item=collection[pi],role=roleOf(item);items.push(item);if(index.hasOwnProperty(role))index[role].push(item);}bindingDocument=d;bindingIndex=index;bindingItems=items;}
 function matches(d,role){prepareBindings(d);return bindingIndex.hasOwnProperty(role)?bindingIndex[role]:[];}
 function inside(item,parent){while(item&&item!==parent&&item.typename!=='Document')item=item.parent;return item===parent;}
 function selectedText(selection){
  var item=selection;if(!item)throw new Error('Selecciona el nombre o el número de espalda en Illustrator.');
  if(!item.typename){if(item.length!==1)throw new Error('Selecciona un solo texto para vincular este campo.');item=item[0];}
  for(var depth=0;item&&depth<16;depth++){
   if(item.typename==='TextFrame')return item;
   if(item.typename==='GroupItem'){var found=[];function collect(group){for(var ti=0;ti<group.pageItems.length;ti++){var child=group.pageItems[ti];if(child.parent!==group)continue;if(child.typename==='TextFrame')found.push(child);else if(child.typename==='GroupItem')collect(child);}}collect(item);if(found.length===1)return found[0];throw new Error(found.length?'El grupo contiene varios textos. Selecciona únicamente el nombre o el número de espalda.':'No hay texto editable en esa selección. Si son trazados o una imagen, crea un texto editable con la herramienta T.');}
   if(item.typename==='Story'){if(item.textFrames.length===1)return item.textFrames[0];throw new Error('Selecciona el objeto de texto completo; hay varios cuadros de texto enlazados.');}
   if(item.typename!=='TextRange'&&item.typename!=='InsertionPoint')break;item=item.parent;
  }
  throw new Error('Selecciona texto editable, sus letras en edición o un grupo que contenga un solo texto. Los trazados y las imágenes no son textos editables.');
 }
 function isRectangle(item){
  if(item.typename!=='PathItem'||!item.closed||item.guides||item.clipping||(item.parent&&item.parent.typename==='CompoundPathItem'))return false;
  var points=item.pathPoints,edges=[],tol=0.0001,angleTol=0.00001;
  if(points.length!==4)return false;
  // Test the actual segments, not the bounding box (which also describes rotated and curved shapes).
  function onSide(handle,start,x,y,length){
   var dx=handle[0]-start[0],dy=handle[1]-start[1],along=dx*x+dy*y;
   return Math.abs(dx*y-dy*x)<=tol&&along>=-tol&&along<=length+tol;
  }
  for(var i=0;i<4;i++){
   var p=points[i],q=points[(i+1)%4],a=p.anchor,b=q.anchor;
   var x=b[0]-a[0],y=b[1]-a[1],length=Math.sqrt(x*x+y*y);
   if(!isFinite(length)||length<=tol)return false;
   x/=length;y/=length;
   if(!onSide(p.rightDirection,a,x,y,length)||!onSide(q.leftDirection,a,x,y,length))return false;
   edges.push([x,y]);
  }
  var turn=0;
  for(i=0;i<4;i++){
   var u=edges[i],v=edges[(i+1)%4],cross=u[0]*v[1]-u[1]*v[0];
   if(Math.abs(u[0]*v[0]+u[1]*v[1])>angleTol||(i&&cross*turn<=0))return false;
   turn=cross;
  }
  return true;
 }
 function acceptsBinding(role,item){
  if(role==='name'||role==='number'||role==='garmentSize'||role==='pantsNumber')return item.typename==='TextFrame';
  return item.typename==='GroupItem'||(role==='strip'&&(item.typename==='PathItem'||item.typename==='CompoundPathItem'))||isRectangle(item);
 }
 function loadGarmentLabel(){
  var missing='Falta el componente de la etiqueta integrada. Actualiza la extensión.';
  var file=new File(panelHome+'/garment-label.jsxinc');if(!file.exists)throw new Error(missing);
  // An earlier dispatch must not mask a file that no longer registers the module.
  $.global.SFGarmentLabel=null;
  try{$.evalFile(file);}catch(e){throw new Error(missing);}
  var label=$.global.SFGarmentLabel;
  if(!label||typeof label.draw!=='function')throw new Error(missing);
  return label;
 }
 var labelDesignFrame='SUBLIFLOW_LABEL_DESIGN_V1',labelEditor=null,labelEditorSequence=0;
 var labelEditorSession=(new Date()).getTime().toString(36)+'-'+Math.random().toString(36).slice(2);
 function loadLabelDesign(){
  var missing='Falta el componente del diseño de etiqueta. Actualiza la extensión.';
  var file=new File(panelHome+'/label-design.jsxinc');if(!file.exists)throw new Error(missing);
  $.global.SFLabelDesign=null;
  try{$.evalFile(file);}catch(e){throw new Error(missing);}
  if(!$.global.SFLabelDesign)throw new Error(missing);
  return $.global.SFLabelDesign;
 }
 function labelDesignRecord(d){
  var frame=null,frames=d&&d.textFrames;
  for(var i=0;frames&&i<frames.length;i++)if(frames[i].name===labelDesignFrame){
   if(frame)throw new Error('Los datos del diseño de etiqueta están dañados o duplicados.');
   frame=frames[i];
  }
  return frame;
 }
 function readLabelDesign(d){
  var frame=labelDesignRecord(d);return frame?loadLabelDesign().read(frame):null;
 }
 function copyLabelDesign(d,design){
  if(design)loadLabelDesign().write(d,labelDesignFrame,design,null);
 }
 function labelDesignAction(action,settings){
  var d=null;try{if(app.documents.length)d=app.activeDocument;}catch(ignored){}
  var editable=!!d&&!loadJobs().isGenerated(d);
  // The handle lives only in this host session and is bound to a live Document, not its name or file.
  if(labelEditor&&(!editable||labelEditor.document!==d))labelEditor=null;
  if(action==='applyLabelDesign'){
   var message=!editable?'Abre la plantilla de origen o recupera el pedido y pulsa Actualizar antes de editar el diseño de etiqueta.':
    !labelEditor||!settings||settings.labelDesignTarget!==labelEditor.target?
     'La plantilla activa ya no coincide con el editor de etiqueta. Selecciona la plantilla que quieras editar y pulsa Actualizar antes de aplicar.':'';
   if(message)return {ok:false,labelDesignEditable:false,labelDesignTarget:null,message:message};
  }
  var designLib=loadLabelDesign(),frame=labelDesignRecord(d),current=frame?designLib.read(frame):designLib.legacy();
  if(action==='labelDesignStatus'){
   var fonts=designLib.fonts();
   if(editable&&!labelEditor)labelEditor={document:d,target:labelEditorSession+'-'+(++labelEditorSequence).toString(36)};
   return {ok:true,labelDesign:current,labelDesignEditable:editable,labelDesignTarget:labelEditor?labelEditor.target:null,labelFonts:fonts};
  }
  var next=designLib.validate(settings.labelDesign),changed=designLib.packed(current)!==designLib.packed(next);
  if(changed){
   if(next.layout!=='legacy')designLib.installed(next.font);
   designLib.write(d,labelDesignFrame,next,frame);
   reviewMemory=null;
  }
  return {ok:true,labelDesign:next,labelDesignEditable:true,labelDesignTarget:labelEditor.target,changed:changed};
 }
 function logoArtworkProblem(logo){
  if(!logo.parent||logo.parent.typename!=='Layer'||logo.clipping||logo.guides)return 'Selecciona un logo independiente en una capa, no dentro de una pieza ni como máscara.';
  function check(p){
   var type=p.typename,i,message,children;
   if(p.hidden||p.guides)return 'Retira los objetos ocultos y las guías del logo.';
   if(type==='PlacedItem'||(type==='RasterItem'&&!p.embedded))return 'Incrusta las imágenes del logo antes de vincularlo.';
   if(type==='GroupItem'||type==='CompoundPathItem'){
    children=type==='GroupItem'?p.pageItems:p.pathItems;
    for(i=0;i<children.length;i++)if(children[i].parent===p){message=check(children[i]);if(message)return message;}
   }else if(type!=='PathItem'&&type!=='RasterItem')return 'Usa trazados, imágenes incrustadas o un grupo de ambos. Convierte los textos del logo a contornos.';
   return '';
  }
  return check(logo)||(visibleLogo(logo.visibleBounds)?'':'El logo no tiene dimensiones visibles.');
 }
 function visibleLogo(b){return isFinite(b[2]-b[0])&&isFinite(b[1]-b[3])&&b[2]>b[0]&&b[1]>b[3];}
 function garmentLogoProblem(d,item){
  for(var i=0;i<roles.length;i++)if(roles[i]!=='garmentLogo'){
   var other=matches(d,roles[i]);for(var j=0;j<other.length;j++)if(inside(item,other[j])||inside(other[j],item))return 'Vincula un logo independiente, separado de las piezas, el nombre y el número de espalda.';
  }
  return logoArtworkProblem(item);
 }
 function optionalTextProblem(d,role,item){
  if(item.typename!=='TextFrame'||item.kind!==TextType.POINTTEXT||!item.contents.replace(/\s/g,'')||/[\r\n]/.test(item.contents))
   return 'Selecciona un texto de punto editable de una sola línea.';
  if(role==='pantsNumber'){
   var left=matches(d,'pantsLeft'),right=matches(d,'pantsRight');
   var piece=left.length===1&&inside(item,left[0])?left[0]:right.length===1&&inside(item,right[0])?right[0]:null;
   if(piece)return '';
   return 'Selecciona el texto dentro de un grupo ya asignado al pantalón izquierdo o derecho.';
  }
  var artwork=roles.slice(0,7).concat('garmentLogo');
  for(var i=0;i<artwork.length;i++){
   var bound=matches(d,artwork[i]);
   for(var j=0;j<bound.length;j++)if(inside(item,bound[j]))return 'Selecciona el texto de talla separado de las piezas y del objeto vinculado como logo.';
  }
  return '';
 }
 function garmentLabelState(d){
  var logos=d?matches(d,'garmentLogo'):[];
  if(!logos.length)return {kind:'missing',message:'Sin logo vinculado: no se imprimirá etiqueta integrada'};
  if(logos.length>1)return {kind:'duplicate',message:'Vínculo de logo duplicado. Reasigna un solo logo.'};
  var problem;try{problem=garmentLogoProblem(d,logos[0]);}catch(e){problem='Reasigna un logo válido.';}
  return problem?{kind:'invalid',message:'Logo vinculado no válido. '+problem}:{kind:'bound',message:'Logo vinculado: se imprimirá la etiqueta integrada en el frente'};
 }
 function adaptationPolicy(item){return tagValue(item,'SUBLIFLOW_ADAPTATION_V1');}
 function adaptationTarget(d,selection,item){
  if(item.typename==='TextRange'||item.typename==='InsertionPoint')item=selectedText(item);
  else if(!roleOf(item))try{
   var field=selectedText(selection),role=roleOf(field);
   if(role==='name'||role==='number'||(role==='pantsNumber'&&item.typename!=='GroupItem'))item=field;
  }catch(ignored){}
  var container=null;
  for(var i=0;i<7;i++){
   var bound=matches(d,roles[i]);
   if(bound.length===1&&item!==bound[0]&&inside(item,bound[0]))container=bound[0];
  }
  if(!container&&(roleOf(item)==='name'||roleOf(item)==='number')){
   var back=matches(d,'back');if(back.length===1)container=back[0];
  }
  if(!container)throw new Error('Selecciona objetos completos dentro de una pieza vinculada o textos ya vinculados. La pieza completa no admite esta regla.');
  if(item.clipping)throw new Error('Selecciona el escudo, logo o texto. El contorno de recorte no admite esta regla.');
  var fields=['name','number'];
  for(i=0;i<fields.length;i++){
   var text=matches(d,fields[i]);
   if(text.length===1&&text[0]!==item&&inside(text[0],item))
    throw new Error('Aplica la regla al nombre o número de espalda directamente.');
  }
  for(var parent=item.parent;parent&&parent!==container&&parent.typename!=='Document';parent=parent.parent)
   if(adaptationPolicy(parent))throw new Error('El grupo contenedor ya tiene una regla de tamaño. Aplica el cambio al grupo.');
  for(i=0;i<bindingItems.length;i++){
   var child=bindingItems[i];
   if(child!==item&&adaptationPolicy(child)&&inside(child,item))throw new Error('Hay un objeto con una regla de tamaño dentro del grupo. Selecciona ese objeto.');
  }
  return item;
 }
 function setAdaptation(d,policy){
  var selection=d.selection,targets=[],i,j;
  if(selection&&selection.typename)selection=[selection];
  if(!selection||!selection.length)throw new Error('Selecciona uno o más escudos, logos o textos en la plantilla.');
  for(i=0;i<selection.length;i++){
   var item=adaptationTarget(d,[selection[i]],selection[i]);
   for(j=0;j<targets.length;j++)
    if(inside(item,targets[j])||inside(targets[j],item))throw new Error('Selecciona el grupo o sus objetos por separado.');
   targets.push(item);
  }
  var updated=[];
  try{
   for(i=0;i<targets.length;i++){
    var current=targets[i],previous=adaptationPolicy(current);
    if(previous===policy)continue;
    if(previous)current.tags.getByName('SUBLIFLOW_ADAPTATION_V1').value=policy;
    else writeTag(current,'SUBLIFLOW_ADAPTATION_V1',policy);
    updated.push([current,previous]);
   }
  }catch(e){
   for(j=updated.length-1;j>=0;j--){
    var tag=updated[j][0].tags.getByName('SUBLIFLOW_ADAPTATION_V1');
    if(updated[j][1])tag.value=updated[j][1];else tag.remove();
   }
   throw e;
  }
  return targets.length;
 }
 function clearAdaptation(d,all){
  var items=all?d.pageItems:d.selection;
  if(!all&&items&&items.typename)items=[items];
  if(!all&&(!items||!items.length))throw new Error('Selecciona en Illustrator los objetos a los que quieres quitarles la regla de tamaño.');
  var removed=[],tagName='SUBLIFLOW_ADAPTATION_V1';
  try{
   for(var i=0;i<items.length;i++){
    var item=items[i];
    if(item.typename==='TextRange'||item.typename==='InsertionPoint')item=selectedText(item);
    var previous=adaptationPolicy(item);
    if(previous!=='fixed'&&previous!=='scale')continue;
    item.tags.getByName(tagName).remove();
    removed.push([item,previous]);
   }
  }catch(e){
   for(var j=removed.length-1;j>=0;j--)writeTag(removed[j][0],tagName,removed[j][1]);
   throw e;
  }
  return removed.length;
 }
 function snapshot(){
  if(!app.documents.length)return {document:null,bindings:{},garmentLabel:garmentLabelState(null)};
  var d=doc(),bindings={};for(var i=0;i<roles.length;i++){
   var items=matches(d,roles[i]),b={count:items.length};
   if(items.length===1){var p=items[0],r=p.geometricBounds;b.label=p.name||((p.typename==='TextFrame'?p.contents:p.typename==='PathItem'&&roles[i]!=='strip'?'Trazado sin nombre':'Grupo sin nombre').slice(0,50));b.widthMm=Math.round((r[2]-r[0])*25.4/72*10)/10;b.heightMm=Math.round((r[1]-r[3])*25.4/72*10)/10;}
   bindings[roles[i]]=b;
  }var fixed=0,scaled=0;
  for(i=0;i<bindingItems.length;i++){var policy=adaptationPolicy(bindingItems[i]);if(policy==='fixed')fixed++;else if(policy==='scale')scaled++;}
  return {document:d.name,bindings:bindings,fixedCount:fixed,scaledCount:scaled,garmentLabel:garmentLabelState(d)};
 }
 function validate(d){
  var errors=[],warnings=[],bindings={};
  for(var i=0;i<roles.length;i++){
   var r=roles[i],a=matches(d,r);bindings[r]=a;
   if(a.length>1)errors.push('Hay más de un objeto asignado a '+r+'.');
   if(r==='garmentLogo'){
    if(a.length===1){loadGarmentLabel();var problem=garmentLogoProblem(d,a[0]);if(problem)errors.push(problem);}
    continue;
   }
   if(r==='garmentSize'||r==='pantsNumber'){
    if(a.length===1){var textProblem=optionalTextProblem(d,r,a[0]);if(textProblem)errors.push(textProblem);}
    continue;
   }
   if(!a.length){if(r==='front'||r==='back'||r==='name'||r==='number')errors.push('Falta asignar '+r+'.');else if(r!=='pantsLeft'&&r!=='pantsRight')warnings.push('Sin asignar: '+r+'.');}
   if(a.length===1&&!acceptsBinding(r,a[0]))errors.push(r+(r==='name'||r==='number'?' debe ser un texto editable.':r==='strip'?' debe ser un grupo.':' debe ser un grupo o un rectángulo cerrado.'));
  }
  for(i=0;i<2;i++){var field=bindings[i===0?'name':'number'];if(field.length===1)for(var si=0;si<7;si++)if(roles[si]!=='back'&&bindings[roles[si]].length===1&&inside(field[0],bindings[roles[si]][0]))errors.push('El campo '+(i===0?'nombre':'número de espalda')+' está dentro de otra pieza: '+roles[si]+'.');}
  var sections=roles.slice(0,7);
  for(i=0;i<sections.length;i++)for(var j=i+1;j<sections.length;j++)if(bindings[sections[i]].length===1&&bindings[sections[j]].length===1){var x=bindings[sections[i]][0],y=bindings[sections[j]][0];if(inside(x,y)||inside(y,x))errors.push('Las secciones '+sections[i]+' y '+sections[j]+' no pueden contenerse entre sí.');}
  if((bindings.pantsLeft.length===1)!==(bindings.pantsRight.length===1))errors.push('Asigna ambos diseños de pantalón, izquierdo y derecho, o quita los dos vínculos.');
  return {errors:errors,warnings:warnings};
 }
 function assign(d,role){
  validRole(role);var s=d.selection,field=role==='name'||role==='number',optionalText=role==='garmentSize'||role==='pantsNumber';if(!field&&!optionalText&&(!s||s.length!==1))throw new Error('Selecciona un solo objeto completo en Illustrator. Usa la flecha negra o el panel Capas.');
  var item=field||optionalText?selectedText(s):s[0];
  if(optionalText){
   var issue=optionalTextProblem(d,role,item);if(issue)throw new Error(issue);
   var previousRole=roleOf(item);if(previousRole&&previousRole!==role)throw new Error('Este texto ya tiene otro vínculo. Selecciona otro texto o quita su vínculo.');
   var previous=matches(d,role);
   if(!previousRole)writeTag(item,key,role);
   for(var pi=0;pi<previous.length;pi++)if(previous[pi]!==item)remove(previous[pi]);
   resetBindings();app.redraw();return;
  }
  if(role!=='garmentLogo'&&!acceptsBinding(role,item))throw new Error(field?'Selecciona el objeto de texto completo, no las letras en edición.':role==='strip'?'Selecciona un grupo completo de una sola pieza.':'Selecciona un grupo completo o un rectángulo cerrado como pieza completa.');
  var used=roleOf(item);if(used&&used!==role)throw new Error('Este objeto ya está asignado a '+used+'. Selecciona otro objeto o quita su vínculo.');
  if(role==='garmentLogo'){
   loadGarmentLabel();var problem=garmentLogoProblem(d,item);if(problem)throw new Error(problem);
  }else{
   var logos=matches(d,'garmentLogo');for(var li=0;li<logos.length;li++)if(inside(item,logos[li])||inside(logos[li],item))throw new Error('El logo de la etiqueta integrada debe quedar separado de los otros vínculos.');
  }
  if(field){var back=matches(d,'back');if(back.length!==1)throw new Error('Asigna primero el diseño de la espalda. El texto puede estar dentro o fuera de su grupo.');for(var section=0;section<7;section++)if(roles[section]!=='back'){var bound=matches(d,roles[section]);if(bound.length===1&&inside(item,bound[0]))throw new Error('El texto está dentro de otra pieza ('+roles[section]+'). Selecciona el texto de la espalda o un texto independiente.');}}
  if(role==='garmentLogo')setGarmentBinding(d,item);else{
   var old=matches(d,role);for(var i=0;i<old.length;i++)remove(old[i]);
   writeTag(item,key,role);resetBindings();
  }
  app.redraw();
 }
 function writeTag(item,name,value){
  var tag=item.tags.add();try{tag.name=name;tag.value=value;}catch(e){tag.remove();throw e;}
 }
 function imported(item){return tagValue(item,pngKey)==='1';}
 function ownedPng(item){return item.typename==='RasterItem'&&imported(item)&&roleOf(item)==='garmentLogo';}
 function setGarmentBinding(d,item){
  var role='garmentLogo',old=matches(d,role),added=item&&roleOf(item)!==role,detached=[];
  if(added)writeTag(item,key,role);
  try{
   for(var i=0;i<old.length;i++)if(old[i]!==item){
    var owned=ownedPng(old[i]);
    old[i].tags.getByName(key).remove();detached.push({item:old[i],owned:owned});
   }
   for(i=0;i<detached.length;i++)if(detached[i].owned){
    var entry=detached[i],layer=entry.item.parent;entry.item.remove();entry.item=null;
    // Layer attributes are only a cleanup guard, never proof of ownership of the raster.
    try{if(layer.typename==='Layer'&&layer.name===pngLayer&&!layer.printable&&!layer.pageItems.length&&!layer.layers.length)layer.remove();}catch(ignored){}
   }
  }catch(e){
   if(added)remove(item);
   for(var j=0;j<detached.length;j++)if(detached[j].item)writeTag(detached[j].item,key,role);
   throw e;
  }finally{resetBindings();}
 }
 function parkImportedLogo(d,item,layer,companion){
  if(!imported(item))return false;
  if(layer){layer.name=pngLayer;layer.printable=false;}
  var right=-Infinity,top=d.artboards[0].artboardRect[1],b=item.visibleBounds;
  for(var i=0;i<d.artboards.length;i++)right=Math.max(right,d.artboards[i].artboardRect[2]);
  var left=b[0],upper=b[1];
  if(companion){var textBounds=companion.visibleBounds;left=Math.min(left,textBounds[0]);upper=Math.max(upper,textBounds[1]);}
  var dx=right+30-left,dy=top-upper;
  item.translate(dx,dy);
  if(companion){
   var locked=companion.locked;companion.locked=false;
   try{companion.translate(dx,dy);}finally{companion.locked=locked;}
  }
  if(!(item.visibleBounds[0]>right))throw new Error('No hay espacio fuera de las mesas para guardar el logo PNG.');
  return true;
 }
 function pngFile(file){
  if(!file.exists||!/\.png$/i.test(file.name)||/^(?:\\\\|\/\/)/.test(file.fsName))return false;
  file.encoding='BINARY';if(!file.open('r'))return false;
  try{
   var header=file.read(24);
   return header.length===24&&header.slice(0,16)==='\x89PNG\r\n\x1a\n\x00\x00\x00\x0dIHDR'&&
    header.slice(16,20)!=='\x00\x00\x00\x00'&&header.slice(20)!=='\x00\x00\x00\x00';
  }finally{file.close();}
 }
 function importLogo(d){
  loadGarmentLabel();
  var previous=matches(d,'garmentLogo'),owned=0;
  for(var i=0;i<previous.length;i++)if(ownedPng(previous[i])&&++owned>1)throw new Error('Quita el vínculo duplicado antes de cargar otro PNG.');
  var file=File.openDialog('Selecciona un PNG local para la etiqueta integrada','*.png');
  if(!file)return false;
  var valid=false;try{valid=pngFile(file);}catch(ignored){}
  if(!valid)throw new Error('Selecciona un archivo PNG válido.');
  var previousLayer=d.activeLayer,selection=d.selection,layer=null;
  function restoreContext(){d.selection=selection;d.activeLayer=previousLayer;}
  try{
   layer=d.layers.add();layer.name=pngLayer;layer.printable=false;d.activeLayer=layer;
   var placed=layer.placedItems.add();placed.file=file;placed.embed();app.redraw();
   // embed() consumes the placed handle; a fresh isolated layer identifies its actual output.
   var items=layer.pageItems,logo=items.length===1?items[0]:null;
   if(!logo||logo.typename!=='RasterItem'||!logo.embedded||garmentLogoProblem(d,logo))throw new Error();
   logo.name='Logo PNG incrustado';writeTag(logo,pngKey,'1');parkImportedLogo(d,logo,layer);
   restoreContext();
   setGarmentBinding(d,logo);
  }catch(e){
   try{if(layer)layer.remove();}finally{restoreContext();}
   throw new Error('No se pudo incrustar el PNG. El logo anterior se conserva.');
  }
  return true;
 }
 function copyRectangularBack(back,fields,layer,target){
  var siblings=[back],copies=[null];
  function copy(item,placement){
   if(layer===target)return item.duplicate(layer,placement);
   var duplicate=item.duplicate(layer,ElementPlacement.PLACEATEND);duplicate.move(target,placement);return duplicate;
  }
  for(var i=0;i<fields.length;i++)if(fields[i].length===1){
   var field=fields[i][0];
   if(field.parent===back.parent)siblings.push(field);
   else copies.push(copy(field,ElementPlacement.PLACEATBEGINNING));
  }
  if(siblings.length===1)copies[0]=copy(back,ElementPlacement.PLACEATEND);
  else{
   // Read the native stack, copying only the rectangle and its bound siblings, not other artwork.
   var stack=back.parent.pageItems,remaining=siblings.length;
   for(var j=0;j<stack.length&&remaining;j++)for(i=0;i<siblings.length;i++)if(stack[j]===siblings[i]){
    var siblingCopy=copy(siblings[i],ElementPlacement.PLACEATEND);
    if(i===0)copies[0]=siblingCopy;else copies.push(siblingCopy);
    remaining--;break;
   }
  }
  return copies;
 }
 function save(d){
  var check=validate(d);if(check.errors.length)throw new Error(check.errors.join('\n'));
  var logos=matches(d,'garmentLogo'),design=readLabelDesign(d);
  var file=File.saveDialog('Guardar una copia de la plantilla','*.ai');if(!file)return 'Guardado cancelado.';
  if(!/\.ai$/i.test(file.name))file=new File(file.fsName+'.ai');
  if(file.exists)throw new Error('Ese archivo ya existe. Elige otro nombre para conservarlo.');
  var output=null;
  try{
   var ab=d.artboards[0].artboardRect;output=app.documents.add(d.documentColorSpace,ab[2]-ab[0],ab[1]-ab[3]);
   var copyRoles=roles.slice(0,7).concat('garmentLogo','garmentSize'),importedCopy=null,importedLayer=null,sizeCopy=null;
   for(var i=0;i<copyRoles.length;i++){
    var role=copyRoles[i],a=matches(d,role);if(a.length!==1)continue;
    var layer=output.layers.add();layer.name=role;
    if(role==='back'&&a[0].typename==='PathItem'){
     copyRectangularBack(a[0],[matches(d,'name'),matches(d,'number')],layer,layer);continue;
    }
    var piece=a[0].duplicate(layer,ElementPlacement.PLACEATEND);
    if(role==='garmentLogo'&&imported(a[0])){importedCopy=piece;importedLayer=layer;}
    if(role==='garmentSize')sizeCopy=piece;
    if(role==='back')for(var fi=0;fi<2;fi++){
     var field=matches(d,fi===0?'name':'number');
     if(field.length!==1||inside(field[0],a[0]))continue;
     var copy=field[0].duplicate(layer,ElementPlacement.PLACEATEND);copy.move(piece,ElementPlacement.PLACEATBEGINNING);
    }
   }
   // Encuadrar por límites visibles del arte, manteniendo tamaño y posiciones.
   var b=null;for(i=0;i<output.pageItems.length;i++){var p=output.pageItems[i];if(p.parent.typename==='Layer'&&p!==importedCopy&&(!importedCopy||p!==sizeCopy)){var r=p.visibleBounds;if(!b)b=[r[0],r[1],r[2],r[3]];else{b[0]=Math.min(b[0],r[0]);b[1]=Math.max(b[1],r[1]);b[2]=Math.max(b[2],r[2]);b[3]=Math.min(b[3],r[3]);}}}
   if(b)output.artboards[0].artboardRect=[b[0]-30,b[1]+30,b[2]+30,b[3]-30];
   if(importedCopy)parkImportedLogo(output,importedCopy,importedLayer,sizeCopy);
   var result=validate(output);if(result.errors.length||matches(output,'garmentLogo').length!==logos.length||matches(output,'garmentSize').length!==matches(d,'garmentSize').length||matches(output,'pantsNumber').length!==matches(d,'pantsNumber').length)throw new Error('No se conservaron todos los vínculos al copiar. '+result.errors.join(' '));
   var modelLib=libraries(),custom=modelLib.models.fromDocument(d);if(custom)modelLib.models.writeDocument(output,custom,encode);
   copyLabelDesign(output,design);
   var opts=new IllustratorSaveOptions();opts.pdfCompatible=true;output.saveAs(file,opts);
   output.activate();return 'Copia de plantilla guardada: '+file.fsName;
  }catch(e){if(output){output.activate();output.close(SaveOptions.DONOTSAVECHANGES);}d.activate();throw e;}
 }
 function loadCore(name){
  var f=new File(panelHome+'/data/'+name+'.js');if(!f.exists)f=new File(panelHome.parent+'/src/core/'+name+'.js');if(!f.exists)throw new Error('Falta componente: '+f.fsName);$.evalFile(f);
 }
 function loadJobs(){
  var jf=new File(panelHome+'/jobs.jsxinc');if(!jf.exists)throw new Error('Falta el componente de recuperación de pedidos.');$.evalFile(jf);return SFJobs;
 }
 function libraries(){
  var core=['compat','csv','layout','artboards','order','preview-layout','model','job'];
  for(var i=0;i<core.length;i++)loadCore(core[i]);
  var registry=new File(panelHome+'/data/moldes-hombre.jsxinc');if(!registry.exists)registry=new File(panelHome.parent+'/src/data/moldes-hombre.jsxinc');if(!registry.exists)throw new Error('Falta el registro de moldes.');$.evalFile(registry);
  var pf=new File(panelHome+'/preview.jsxinc'),bf=new File(panelHome+'/batch.jsxinc'),vf=new File(panelHome+'/preflight.jsxinc');if(!pf.exists||!bf.exists||!vf.exists)throw new Error('Faltan componentes de generación. Actualiza la extensión.');$.evalFile(pf);$.evalFile(bf);$.evalFile(vf);
  var jobs=loadJobs();
  var mf=new File(panelHome+'/models.jsxinc');if(!mf.exists)throw new Error('Falta el componente de modelos.');$.evalFile(mf);
  var custom=app.documents.length?SFModels.fromDocument(doc()):null,preview=SFPreview;
  // Batch uses this same entry point and must not depend on validation having loaded the label.
  function renderPreview(source,registry,boards,sizes,getBindings,options){
   options.loadGarmentLabel=loadGarmentLabel;
   options.customLabel=function(usesArtwork){
    var design=readLabelDesign(source);
    return design&&design.layout!=='legacy'?{design:design,font:usesArtwork?null:loadLabelDesign().installed(design.font)}:null;
   };
   return preview.render(source,registry,boards,sizes,getBindings,options);
  }
  return {registry:custom||SFSizeRegistry,preview:{render:renderPreview},batch:SFBatch,preflight:SFPreflight,jobs:jobs,models:SFModels};
 }
 var bundledModelId='bundled-shirt-shorts';
 function bundledModelFile(){return new File(panelHome+'/assets/models/ejemplo-camiseta-pantaloneta.json');}
 function loadLibraryModel(models,id){return id===bundledModelId?models.read(bundledModelFile()):models.load(id);}
 function listLibraryModels(models){
  var list=models.list(),file=bundledModelFile();
  if(!file.exists)return list;
  var example=models.read(file),result=[{id:bundledModelId,name:example.name,sizes:example.sizes.length}];
  for(var i=0;i<list.length;i++)if(list[i].id!=='ejemplo-camiseta-pantaloneta.json'||list[i].name!==example.name)result.push(list[i]);
  return result;
 }
 function checkPants(d,registry){
  var has=false;if(registry.sizes.length)for(var i=0;i<registry.sizes[0].pieces.length;i++)if(registry.sizes[0].pieces[i].key==='PANTALON_IZQ')has=true;
  var left=matches(d,'pantsLeft').length,right=matches(d,'pantsRight').length;
  if(has&&(left!==1||right!==1))throw new Error('El modelo incluye pantalones. Asigna los diseños de pantalón izquierdo y derecho en Plantilla.');
  if(!has&&(left||right))throw new Error('Hay diseños de pantalón asignados, pero el modelo no incluye sus moldes. Registra ambos contornos por talla o quita sus vínculos.');
 }
 function orderPlan(d,settings,lib){
  checkPants(d,lib.registry);
  if(settings&&settings.orderText!==undefined){
   if(typeof settings.orderText!=='string'||settings.orderText.length>50000)throw new Error('La lista supera el tamaño admitido.');
   var entrySizes=[];for(var es=0;es<lib.registry.sizes.length;es++)entrySizes.push(lib.registry.sizes[es].size);
   csvMemory={text:settings.orderText,order:$.global.SFCsv.readOrder(settings.orderText,entrySizes),file:typeof settings.orderName==='string'?settings.orderName.slice(0,200):'Pedido manual'};
  }
  if(!csvMemory)throw new Error('Añade jugadores o carga una lista CSV.');
  if(!csvMemory.order.valid)throw new Error('Corrige la lista:\n'+$.global.SFCompat.map(csvMemory.order.errors,function(e){return 'Fila '+e.row+': '+e.message;}).join('\n'));
  if(csvMemory.text.length>50000)throw new Error('Esta versión admite listas de hasta 50 000 caracteres para conservar el pedido en el AI.');
  var check=validate(d);if(check.errors.length)throw new Error(check.errors.join('\n'));
  if(matches(d,'sleeveLeft').length!==1||matches(d,'sleeveRight').length!==1)throw new Error('Asigna las dos mangas antes de generar el uniforme.');
  var fields=[matches(d,'name')[0],matches(d,'number')[0]];for(var fi=0;fi<fields.length;fi++)if(fields[fi].kind!==TextType.POINTTEXT)throw new Error('El nombre y el número de espalda deben ser textos de punto.');
  if(!settings)throw new Error('Configura el área de salida.');
  var config={widthMm:settings.widthMm,heightMm:settings.heightMm,marginMm:settings.marginMm,gapMm:settings.gapMm,mode:settings.mode,labelsEnabled:settings.labelsEnabled,labelFontPt:settings.labelFontPt,replacement:settings.replacement||null,allowRotation:false,maxPages:20};
  var registry={schemaVersion:1,sizes:[]},includeStrip=matches(d,'strip').length===1;
  if(lib.registry.name&&includeStrip){for(var ci=0;ci<lib.registry.sizes.length;ci++){var hasStrip=false;for(var cj=0;cj<lib.registry.sizes[ci].pieces.length;cj++)if(lib.registry.sizes[ci].pieces[cj].key==='TIRA')hasStrip=true;if(!hasStrip)throw new Error('El modelo no incluye tira. Quita el vínculo del diseño de tira o registra su molde en todas las tallas.');}}
  for(var i=0;i<lib.registry.sizes.length;i++){var s=lib.registry.sizes[i],pieces=[];for(var j=0;j<s.pieces.length;j++)if(includeStrip||s.pieces[j].key!=='TIRA')pieces.push(s.pieces[j]);registry.sizes.push({size:s.size,pieces:pieces});}
  config.splitBatches=true;
  return $.global.SFOrder.plan(csvMemory.text,registry,config);
 }
 var dtfState={},dtfRoot=panelHome,dtfSequence=0;
 function dtfAction(action,settings){
  var docRef=doc(),now=Math.floor(new Date().getTime()/1000);
  if(action==='dtfPrepare'){
   if(docRef!==dtfState.source||!dtfState.items)throw new Error('Vuelve a capturar la selección DTF.');
   if(!dtfState.challenge||dtfState.challengeExpires<=now||(settings&&settings.previous===dtfState.challenge)){
    dtfState.challenge='dtf_'+new Date().getTime().toString(36)+'_'+(++dtfSequence).toString(36)+'_'+
     Math.floor(Math.random()*0x100000000).toString(36)+'_'+Math.floor(Math.random()*0x100000000).toString(36);
    dtfState.challengeExpires=now+600;
   }
   return {ok:true,challenge:dtfState.challenge};
  }
  if(action==='dtfArrange'){
   if(!settings)settings={};
   var challenge=dtfState.source===docRef&&dtfState.challengeExpires>now?dtfState.challenge:'';
   var token=settings.authorization,allowed=false;
   if(typeof token==='string'&&token.length<=8192){
    $.evalFile(new File(dtfRoot+'/license-config.js'));
    var verifier=new ExternalObject('lib:'+new File(dtfRoot+'/vendor/dtf-verifier.dll').fsName);
    var keys=SFLicenseConfig.pinnedKeys;
    try{
     for(var kid in keys)if(Object.prototype.hasOwnProperty.call(keys,kid)&&
      verifier.authorize(token,kid,keys[kid],challenge)===true){allowed=true;break;}
    }finally{verifier.unload();}
   }
   if(!allowed)throw new Error('Illustrator requiere una autorización válida para generar la mesa DTF. Vuelve a distribuir desde el panel.');
   dtfState.challenge=null;
  }
  if(action!=='dtfExport')$.evalFile(new File(panelHome+'/preview.jsxinc'));
  if(action!=='dtfCapture'){
   loadCore('compat');loadCore('layout');
   $.evalFile(new File(panelHome+'/dtf-core.js'));
  }
  var previousDtf=$.global.SFDtf;
  try{
   $.evalFile(new File(panelHome+'/dtf.jsxinc'));
   if(action==='dtfCapture'){dtfState.challenge=null;return SFDtf.capture(docRef,dtfState);}
   if(action==='dtfArrange')return SFDtf.arrange(docRef,dtfState,settings);
   return SFDtf.exportPng(docRef,dtfState);
  }finally{$.global.SFDtf=previousDtf;}
 }
 function dispatch(action,role,extensionRoot,settings){
  try{
   resetBindings();
   if(action==='dtfCapture'||action==='dtfPrepare'||action==='dtfArrange'||action==='dtfExport'){
    var previousHome=panelHome;
    try{panelHome=dtfRoot;return encode(dtfAction(action,settings));}
    finally{panelHome=previousHome;}
   }
   if(extensionRoot){var resolved=new Folder(extensionRoot);if(!resolved.exists||!new File(resolved.fsName+'/host.jsx').exists||!new File(resolved.fsName+'/CSXS/manifest.xml').exists)throw new Error('La carpeta de la extensión no es válida: '+extensionRoot);panelHome=resolved;}
   var message='',d;
   if(action==='status')return encode({ok:true,state:snapshot()});
   if(action==='labelDesignStatus'||action==='applyLabelDesign')return encode(labelDesignAction(action,settings));
   if(action==='orderStatus'){
    var ol=libraries(),os=[];for(var oi=0;oi<ol.registry.sizes.length;oi++)os.push(ol.registry.sizes[oi].size);
    d=app.documents.length?doc():null;var logos=d?matches(d,'garmentLogo'):[];
    var label=logos.length===1&&ol.jobs.isRecoveryLogo(d,logos[0])?
     {kind:'generated',message:'Documento de pedido generado: el logo guardado es para recuperar la plantilla. Revisa el arte de salida.'}:garmentLabelState(d);
    return encode({ok:true,orderSizes:os,garmentLabel:label});
   }
   if(action==='modelStatus'||action==='newModel'||action==='editModel'||action==='cancelModelEdit'||action==='removeModelPiece'||action==='removeModelSize'||action==='captureModel'||action==='saveModel'||action==='useModel'||action==='defaultModel'||action==='importModel'||action==='exportModel'){
    var ml=libraries(),md=doc();
    if(action==='newModel'){if(!settings||!settings.modelName||!settings.modelName.replace(/\s/g,''))throw new Error('Escribe un nombre para el modelo.');modelDraft={schemaVersion:1,name:settings.modelName.slice(0,80),sizes:[]};modelDraftId=null;modelDraftFingerprint=null;message='Modelo nuevo. Asigna los contornos de cada talla.';}
    if(action==='editModel'){
     var editing=role?loadLibraryModel(ml.models,role):ml.models.fromDocument(md);if(!editing)throw new Error('Selecciona un modelo de la biblioteca para editarlo, o aplica primero un modelo propio al documento.');
     if(role===bundledModelId)role='';
     modelDraft=editing;modelDraftId=role||null;modelDraftFingerprint=role?$.global.SFJob.fingerprint(encode(editing)):null;
     message=role?'Modelo cargado para editar. Puedes registrar, sustituir o quitar contornos y tallas. El original no cambia hasta guardar.':'Modelo activo cargado para editar. Al guardar se creará una entrada nueva en la biblioteca; las plantillas anteriores conservan su copia.';
    }
    if(action==='cancelModelEdit'){modelDraft=null;modelDraftId=null;modelDraftFingerprint=null;message='Edición descartada. No se guardaron los cambios pendientes.';}
    if(action==='removeModelPiece'||action==='removeModelSize'){
     if(!modelDraft)throw new Error('Carga un modelo para editarlo o inicia uno nuevo.');
     var removalSize=String(settings&&settings.modelSize||'').replace(/^\s+|\s+$/g,'').toUpperCase(),removed=false;
     for(var rsi=0;rsi<modelDraft.sizes.length;rsi++)if(modelDraft.sizes[rsi].size===removalSize){
      if(action==='removeModelSize'){modelDraft.sizes.splice(rsi,1);removed=true;}
      else for(var rpi=0;rpi<modelDraft.sizes[rsi].pieces.length;rpi++)if(modelDraft.sizes[rsi].pieces[rpi].key===settings.modelKey){modelDraft.sizes[rsi].pieces.splice(rpi,1);removed=true;break;}
      break;
     }
     if(!removed)throw new Error(action==='removeModelSize'?'Esa talla no está en el modelo en edición.':'Esa pieza no está registrada en la talla indicada.');
     message=action==='removeModelSize'?'Talla retirada del borrador. Guarda para aplicar el cambio.':'Pieza retirada del borrador. Completa las piezas obligatorias y guarda para aplicar el cambio.';
    }
    if(action==='captureModel'){
     if(!modelDraft)throw new Error('Crea primero un modelo nuevo.');var mk=settings.modelKey,allowed=$.global.SFModel.keys,valid=false;for(var mi=0;mi<allowed.length;mi++)if(allowed[mi]===mk)valid=true;if(!valid)throw new Error('Pieza desconocida.');
     var ms=String(settings.modelSize||'').replace(/^\s+|\s+$/g,'').toUpperCase(),rot=Number(settings.modelRotation);if(rot!==0&&rot!==90&&rot!==180&&rot!==270)throw new Error('Orientación inválida.');
     var captured=ml.models.capture(md,mk,ms,rot),target=null;for(mi=0;mi<modelDraft.sizes.length;mi++)if(modelDraft.sizes[mi].size===ms)target=modelDraft.sizes[mi];if(!target){if(modelDraft.sizes.length>=30)throw new Error('Máximo 30 tallas por modelo.');target={size:ms,pieces:[]};modelDraft.sizes.push(target);}var replaced=false;for(mi=0;mi<target.pieces.length;mi++)if(target.pieces[mi].key===mk){target.pieces[mi]=captured;replaced=true;}if(!replaced)target.pieces.push(captured);message='Contorno registrado: '+ms+' / '+mk+'. No se modificó el original.';
    }
    var savedModelId=null;
    if(action==='saveModel'){
     if(!modelDraft)throw new Error('No hay un modelo en preparación.');
     if(settings&&settings.modelName!==undefined){if(!settings.modelName.replace(/\s/g,''))throw new Error('Escribe un nombre para el modelo.');modelDraft.name=settings.modelName.slice(0,80);}
     var clean=$.global.SFModel.validate(modelDraft),wasUpdate=!!modelDraftId;
     if(modelDraftId)ml.models.update(modelDraftId,clean,encode,modelDraftFingerprint);else modelDraftId=ml.models.store(clean,encode);
     modelDraftFingerprint=$.global.SFJob.fingerprint(encode(clean));savedModelId=modelDraftId;
     try{ml.models.writeDocument(md,clean,encode);}catch(applyError){throw new Error('El modelo se guardó en la biblioteca, pero no se pudo aplicar al AI: '+applyError.message+'. El borrador se conserva para reintentar.');}
     modelDraft=null;modelDraftId=null;modelDraftFingerprint=null;csvMemory=null;reviewMemory=null;
     message=(wasUpdate?'Modelo actualizado':'Modelo guardado')+' en la biblioteca y aplicado al documento. Guarda tu AI y revisa las tallas del pedido. Otras plantillas y pedidos conservan su copia anterior.';
    }
    if(action==='useModel'||action==='importModel'){var model;if(action==='importModel'){var input=File.openDialog('Importar modelo SublimRebirth','*.json');if(!input)return encode({ok:false,message:'Importación cancelada.'});model=ml.models.read(input);ml.models.store(model,encode);}else model=loadLibraryModel(ml.models,role);ml.models.writeDocument(md,model,encode);csvMemory=null;reviewMemory=null;message='Modelo aplicado. Guarda tu plantilla y revisa las tallas de la lista.';}
    if(action==='defaultModel'){var frames=md.textFrames;for(var fi=frames.length-1;fi>=0;fi--)if(frames[fi].name==='SUBLIFLOW_MODEL_V1'){frames[fi].layer.locked=false;frames[fi].layer.visible=true;frames[fi].remove();}csvMemory=null;reviewMemory=null;message='Modelo de ejemplo activado. Revisa las tallas de la lista.';}
    var current=ml.models.fromDocument(md);
    if(action==='exportModel'){if(!current)throw new Error('Aplica primero un modelo propio.');var dest=File.saveDialog('Exportar modelo SublimRebirth','*.json');if(!dest)return encode({ok:false,message:'Exportación cancelada.'});if(!/\.json$/i.test(dest.name))dest=new File(dest.fsName+'.json');if(dest.exists)throw new Error('Elige un nombre nuevo para conservar el archivo existente.');ml.models.write(dest,current,encode);message='Modelo exportado.';}
    var active=current||ml.registry,modelSizes=[];for(var ai=0;ai<active.sizes.length;ai++)modelSizes.push(active.sizes[ai].size);
    return encode({ok:true,modelChanged:action==='saveModel'||action==='useModel'||action==='defaultModel'||action==='importModel',savedModelId:savedModelId,models:listLibraryModels(ml.models),activeModel:{name:current?current.name:'Ejemplo · Hombre cuello redondo',sizes:modelSizes},modelDraft:modelDraft,modelDraftUpdating:!!modelDraftId,draftLoaded:action==='newModel'||action==='editModel',message:message||'Biblioteca actualizada.'});
   }
   if(action==='open'){var f=File.openDialog('Abrir plantilla Illustrator','*.ai');if(f){app.open(f);reviewMemory=null;}return encode({ok:true,state:snapshot()});}
   if(action==='restoreJob'){
    var lib=libraries(),file=role?new File(role):File.openDialog('Retomar un pedido SublimRebirth guardado en AI','*.ai');if(!file)return encode({ok:false,message:'Recuperación cancelada.'});
    if(!file.exists)throw new Error('El archivo del pedido no existe.');
    var saved=app.open(file),recoveredDesign=readLabelDesign(saved);lib=libraries();prepareBindings(saved);var restored=lib.jobs.restore(saved,matches,lib.registry,encode,copyRectangularBack,imported,parkImportedLogo);
    try{
     copyLabelDesign(restored.document,recoveredDesign);
     lib=libraries();var check=validate(restored.document);
     if(check.errors.length)throw new Error(check.errors.join('\n'));
     var available=[];for(var si=0;si<lib.registry.sizes.length;si++)available.push(lib.registry.sizes[si].size);
     var parsed=$.global.SFCsv.readOrder(restored.job.csvText,available);if(!parsed.valid)throw new Error('La lista guardada contiene datos inválidos.');
     var previousCsv=csvMemory;try{csvMemory={text:restored.job.csvText,order:parsed,file:restored.job.csvName};orderPlan(restored.document,restored.job.settings,lib);}finally{csvMemory=previousCsv;}
    }catch(e){restored.document.close(SaveOptions.DONOTSAVECHANGES);saved.activate();throw e;}
    csvMemory={text:restored.job.csvText,order:parsed,file:restored.job.csvName};reviewMemory=null;templateSource=restored.document;generatedOutput=null;
    parsed.editableRows=$.global.SFCsv.tableRows(restored.job.csvText);return encode({ok:true,state:snapshot(),order:parsed,orderSizes:available,csvName:restored.job.csvName,settings:restored.job.settings,message:(restored.job.batch?'Lote '+(restored.job.batch.index+1)+' de '+restored.job.batch.count+' en el archivo abierto. Verifica por separado los demás archivos. ':'')+'Pedido recuperado. Se abrió una copia del maestro y se restauraron la lista y los ajustes. Revisa antes de generar. El AI original se conserva.'});
   }
   if(action==='loadCsv'){
    var lib=libraries();csvMemory=null;reviewMemory=null;var file=role?new File(role):File.openDialog('Selecciona la lista de jugadores','*.csv');if(!file)return encode({ok:false,message:'Carga de CSV cancelada.'});
    file.encoding='UTF-8';if(!file.open('r'))throw new Error('No se pudo abrir el CSV.');var text;try{text=file.read();}finally{file.close();}
    var available=[];for(var si=0;si<lib.registry.sizes.length;si++)available.push(lib.registry.sizes[si].size);
    var parsed=$.global.SFCsv.readOrder(text,available);parsed.editableRows=$.global.SFCsv.tableRows(text);if(parsed.editableRows===null)throw new Error('No se pudo importar la tabla. Revisa la cabecera nombre,numero,talla,cantidad, el separador coma, las comillas y el límite de 100 filas. La lista del panel se conserva.');csvMemory={text:text,order:parsed,file:file.name};
    return encode({ok:parsed.valid,order:parsed,orderSizes:available,csvName:file.name,message:parsed.valid?'Lista cargada. Puedes editar los datos en la tabla.':'Corrige los datos señalados directamente en la tabla.'});
   }
   d=doc();
   if(action==='protect'||action==='unprotect'||action==='clearAdaptation'||action==='clearAllAdaptation'){
    if(loadJobs().isGenerated(d))throw new Error('Vuelve a la plantilla para cambiar cómo escalan los objetos. Después revisa y genera otra vez.');
    if(action==='clearAdaptation'||action==='clearAllAdaptation'){
     var allRules=action==='clearAllAdaptation',removed=clearAdaptation(d,allRules);
     if(removed)reviewMemory=null;
     var message=removed?(removed===1?'Se quitó 1 regla de tamaño.':'Se quitaron '+removed+' reglas de tamaño.')+' Guarda la plantilla para conservar el cambio.':
      (allRules?'La plantilla no tiene reglas de tamaño.':'Los objetos seleccionados no tienen una regla de tamaño propia.');
     return encode({ok:true,state:snapshot(),message:message});
    }
    var policy=action==='protect'?'fixed':'scale',registered=setAdaptation(d,policy);
    reviewMemory=null;
    var count=registered+(registered===1?' objeto registrado':' objetos registrados');
    return encode({ok:true,state:snapshot(),message:count+(policy==='fixed'?' para conservar tamaño.':' para escalar con la talla y mantener la posición relativa en la pieza.')+' Guarda la plantilla para conservar el cambio.'});
   }
   if(action==='reviewOrder'||action==='generateOrder'){
    if(action==='reviewOrder'){reviewMemory=null;}
    var lib=libraries(),plan=orderPlan(d,settings,lib),inspection=lib.preflight.inspect(d,matches);
    if(inspection.errors.length){reviewMemory=null;return encode({ok:false,garmentLabel:garmentLabelState(d),preflight:{errors:inspection.errors,warnings:inspection.warnings},message:'Corrige los problemas de la revisión antes de producir.'});}
    var design=readLabelDesign(d),custom=design&&design.layout!=='legacy'?design:null;
    if(custom&&matches(d,'garmentLogo').length===1&&!matches(d,'garmentSize').length)for(var pi=0;pi<plan.pieces.length;pi++)if(plan.pieces[pi].key==='FRENTE'){
     loadLabelDesign().installed(custom.font);break;
    }
    var signature=encode({config:plan.layout.config,labelDesign:custom,mode:plan.layout.distributionMode,source:inspection.signature,registry:$.global.SFJob.fingerprint(encode(lib.registry)),order:csvMemory.text});
    if(action==='reviewOrder'){
     var reviewedBatches=plan.batches||[plan],batchSummary=[];
     for(var bi=0;bi<reviewedBatches.length;bi++){
      var candidate=reviewedBatches[bi];
      batchSummary.push({uniforms:candidate.uniforms||candidate.order.uniforms,pieces:candidate.pieces.length,pages:candidate.layout.pageCount});
     }
     reviewMemory=null;templateSource=d;
     reviewMemory={source:d,signature:signature};return encode({ok:true,reviewed:true,garmentLabel:garmentLabelState(d),preflight:{errors:[],warnings:inspection.warnings},order:plan.order,summary:{uniforms:plan.uniforms||plan.order.uniforms,pieces:plan.pieces.length,pages:plan.layout.pageCount,method:plan.layout.distributionMode,replacement:plan.layout.config.replacement,batches:batchSummary},message:batchSummary.length>1?'Pedido dividido en '+batchSummary.length+' lotes. Confirma y genera un lote por archivo.':'Datos, recursos y distribución revisados. Confirma para generar.'});
    }
    if(!reviewMemory||reviewMemory.source!==d||reviewMemory.signature!==signature)throw new Error('Pulsa Revisar pedido con esta plantilla y configuración antes de generar.');
    var available=plan.batches||[plan],batchIndex=0;
    if(available.length>1){
     if(!settings||typeof settings.batchIndex!=='number'||Math.floor(settings.batchIndex)!==settings.batchIndex||settings.batchIndex<0||settings.batchIndex>=available.length)throw new Error('Selecciona un lote válido del pedido revisado.');
     batchIndex=settings.batchIndex;
    }
    plan=available[batchIndex];
    reviewMemory=null;templateSource=d;
    var result=lib.batch.render(d,lib.registry,plan,matches,$.global.SFPreviewLayout,{previewRenderer:lib.preview});
    try{lib.jobs.attach(result.document,d,{format:'SUBLIFLOW_JOB',schemaVersion:(matches(d,'garmentSize').length||matches(d,'pantsNumber').length)?3:2,batch:{index:batchIndex,count:available.length},registry:'hombre-cuello-redondo-v1',registryData:lib.registry.name?lib.registry:null,registryFingerprint:$.global.SFJob.fingerprint(encode(lib.registry)),csvText:csvMemory.text,csvName:csvMemory.file,settings:plan.layout.config},matches,encode,copyRectangularBack,parkImportedLogo);copyLabelDesign(result.document,design);result.report.recoverable=true;}catch(e){result.document.activate();result.document.close(SaveOptions.DONOTSAVECHANGES);d.activate();throw e;}
    generatedOutput={source:d,document:result.document,index:batchIndex,count:available.length};
    return encode({ok:true,generated:true,report:result.report,batchIndex:batchIndex,batchCount:available.length,message:(available.length>1?'Lote '+(batchIndex+1)+' de '+available.length+': ':plan.layout.config.replacement?'Reposición generada: ':'Pedido generado: ')+result.report.uniforms+' uniformes, '+result.report.pieces.length+' piezas y '+result.report.pageCount+(available.length>1?' mesas. Guarda el archivo desde Illustrator.':' mesas en un solo documento. Revisa la salida y guárdala desde Archivo > Guardar como en Illustrator.')});
   }
   if(action==='return'){
    if(!templateSource)throw new Error('Todavía no se ha creado una vista previa.');
    var output=generatedOutput&&generatedOutput.source===templateSource?generatedOutput:null;
    var saveConfirmed=false;
    if(output)try{saveConfirmed=output.document.saved&&output.document.fullName.exists;}catch(ignored){}
    templateSource.activate();generatedOutput=null;
    var message='Plantilla de origen activa.';
    if(output)message='Lote '+(output.index+1)+' de '+output.count+(saveConfirmed?' guardado en Illustrator. ':' generado, guardado sin confirmar. Comprueba el archivo antes de continuar. ')+message;
    return encode({ok:true,state:snapshot(),saveConfirmed:output?saveConfirmed:null,message:message});
   }
   if(action==='preview'){
    
    var check=validate(d);if(check.errors.length)throw new Error(check.errors.join('\n'));
    var previewLib=libraries();checkPants(d,previewLib.registry);var inspection=previewLib.preflight.inspect(d,matches);if(inspection.errors.length)throw new Error(inspection.errors.join('\n'));
    var previewSizes=new Array();if(role==='all'){for(var si=0;si<previewLib.registry.sizes.length;si++)previewSizes.push(previewLib.registry.sizes[si].size);}else previewSizes=String(role).split(',');templateSource=d;generatedOutput=null;
    var preview=previewLib.preview.render(d,previewLib.registry,$.global.SFArtboards,previewSizes,matches,{layoutPlanner:$.global.SFPreviewLayout});
    return encode({ok:true,previewReport:preview.report,message:'Vista previa creada: '+preview.report.pieces.length+' piezas en '+previewSizes.length+' mesas.\nGuarda el documento nuevo si deseas conservarlo.\nRevisa el recorte, la cobertura, logos y textos.\nUsa Volver a plantilla para continuar.'});
   }
   if((action==='importLogo'||((action==='assign'||action==='clear')&&(role==='garmentLogo'||role==='garmentSize'||role==='pantsNumber')))&&loadJobs().isGenerated(d))
    throw new Error('Vuelve a la plantilla de origen o recupera el pedido antes de cambiar '+(role==='garmentSize'||role==='pantsNumber'?'el vínculo de texto.':'el logo.'));
   if(action==='assign'){reviewMemory=null;assign(d,role);message='Selección asignada. Guarda tu AI o una copia de plantilla para conservar el vínculo.';}
   else if(action==='importLogo'){
    if(role&&role!=='garmentLogo')throw new Error('Tipo de vínculo no permitido.');
    if(!importLogo(d))return encode({ok:false,state:snapshot(),message:'Carga de PNG cancelada.'});
    reviewMemory=null;message='PNG incrustado y vinculado. Guarda tu plantilla para conservarlo.';
   }
   else if(action==='clear'){reviewMemory=null;validRole(role);if(role==='garmentLogo')setGarmentBinding(d,null);else{var old=matches(d,role);for(var i=0;i<old.length;i++)remove(old[i]);resetBindings();}message='Vínculo retirado. El diseño se conserva.';}
   else if(action==='select'){validRole(role);var a=matches(d,role);if(a.length!==1)throw new Error('Asigna de nuevo esta sección; falta el objeto o el vínculo está duplicado.');d.selection=null;a[0].selected=true;app.redraw();message='Objeto seleccionado en Illustrator.';}
   else if(action==='validate'){var check=validate(d);return encode({ok:!check.errors.length,state:snapshot(),validation:check,message:check.errors.length?check.errors.join('\n'):'Plantilla vinculada correctamente.\n'+check.warnings.join('\n')+'\nYa puedes crear una vista previa por talla.'});}
   else if(action==='save')message=save(d);
   else throw new Error('Acción no permitida.');
   return encode({ok:true,state:snapshot(),message:message});
  }catch(e){var errorState=null;try{errorState=snapshot();}catch(ignored){}return encode({ok:false,state:errorState,message:e.message,errorLine:e.line||null,errorFile:e.fileName||null});}finally{resetBindings();}
 }
 return {dispatch:dispatch,validate:validate};
})();
