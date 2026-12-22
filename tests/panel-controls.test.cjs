const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const vm=require('node:vm');
function panel(throwBridge=false,storage=null,licensing={}){
 const nodes=[],ids={},requests=[],timers=new Map,interests=[];let serial=0;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.disabled=false;this.value='';this.checked=false;this.events={};this.textContent='';this.style={};nodes.push(this);}
  set id(v){this._id=v;ids[v]=this;}get id(){return this._id;}
  appendChild(n){this.children.push(n);}removeChild(n){this.children.splice(this.children.indexOf(n),1);}get firstChild(){return this.children[0]||null;}
  addEventListener(name,fn){this.events[name]=fn;}
  setAttribute(name,value){this[name]=value;}
  getAttribute(name){return this[name];}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  getElementsByTagName(tag){return this.children.filter(n=>n.tagName===tag);}
  getBoundingClientRect(){return this.bounds||{top:0,bottom:100,height:100};}
  select(){this.selected=true;}
 }
 const html=fs.readFileSync('panel/index.html','utf8');for(const match of html.matchAll(/<(\w+)[^>]*\bid="([^"]+)"[^>]*>/g)){const n=new Element(match[1]);n.id=match[2];const value=match[0].match(/value="([^"]*)"/);if(value)n.value=value[1];}
 ids.orderTable.appendChild(new Element('tbody'));ids.mode.value='material';ids.size.value='S,M,L';
 for(const match of html.matchAll(/<button id="(help-[^"]+)" class="help-button"[^>]*aria-controls="([^"]+)" aria-expanded="false"[^>]*>[^<]+<\/button>\s*<div id="\2" class="help-copy" hidden>/g)){
  const button=ids[match[1]],tip=ids[match[2]],anchor=new Element('div');
  button.className='help-button';button.setAttribute('aria-controls',tip.id);button.setAttribute('aria-expanded','false');
  tip.hidden=true;button.parentNode=anchor;anchor.appendChild(button);anchor.appendChild(tip);
 }
 const events={},document={getElementById:id=>ids[id],createElement:tag=>new Element(tag),addEventListener:(name,fn)=>{events[name]=fn;},
  querySelectorAll:selector=>nodes.filter(n=>selector==='.help-button'?n.className==='help-button':selector.split(',').includes(n.tagName))};
 const bridge={getSystemPath:()=> 'file:///C:/extension',registerKeyEventsInterest:s=>interests.push(s),evalScript:(code,cb)=>{if(throwBridge)throw new Error('Bridge caído');requests.push({code,cb});}};
 const context=vm.createContext({document,window:{__adobe_cep__:bridge,localStorage:storage,SFOrderDraft:require('../panel/order-draft'),SFPreferences:require('../panel/preferences'),SFPaths:require('../panel/paths'),SFMeasurements:require('../panel/measurements'),...licensing},setTimeout:fn=>{const id=++serial;timers.set(id,fn);return id;},clearTimeout:id=>timers.delete(id)});
 vm.runInContext(fs.readFileSync('panel/app.js','utf8'),context);
 return {ids,requests,interests,events,document,expire(){const pending=[...timers.values()];timers.clear();for(const fn of pending)fn();},reply(data){requests.at(-1).cb(typeof data==='string'?data:JSON.stringify(data));}};
}

test('revisión muestra la capacidad y genera únicamente el lote seleccionado',()=>{
 const p=panel();p.reply({ok:true});
 const batches=[{uniforms:14,pieces:98,pages:12},{uniforms:14,pieces:98,pages:12},{uniforms:2,pieces:14,pages:2}];
 p.ids.reviewOrder.onclick();
 p.reply({ok:true,reviewed:true,summary:{...batches[0],batches}});
 assert.match(p.ids.orderSummary.textContent,/Caben 14 uniformes/);
 assert.equal(p.ids.batchControls.hidden,false);
 assert.equal(p.ids.orderBatch.children.length,3);
 p.ids.orderBatch.value='1';
 p.ids.confirmOrder.checked=true;p.ids.confirmOrder.onchange();
 p.ids.generateOrder.onclick();
 assert.match(p.requests.at(-1).code,/"batchIndex":1/);
 p.reply({ok:true,generated:true,batchIndex:1,batchCount:3});
 assert.equal(p.ids.confirmOrder.checked,false);
 assert.equal(p.ids.orderBatch.value,'1');
 assert.equal(p.ids.returnFromOrder.hidden,false);
 p.ids.returnFromOrder.onclick();
 assert.match(p.requests.at(-1).code,/dispatch\("return"/);
 p.reply({ok:true});
 assert.equal(p.ids.returnFromOrder.hidden,true);
 p.ids.reviewOrder.onclick();
 assert.equal(p.ids.batchControls.hidden,true);
 p.reply({ok:false,message:'Falta vincular el frente.'});
 assert.equal(p.ids.batchControls.hidden,true);
 assert.equal(p.ids.orderSummary.textContent,'');
 p.ids.reviewOrder.onclick();
 p.reply({ok:true,reviewed:true,summary:{...batches[0],batches}});
 assert.equal(p.ids.orderBatch.value,'1');
 assert.equal(p.ids.generateOrder.disabled,true);
});

test('los seis módulos ofrecen ayuda contextual vinculada y conservan avisos y controles fuera de la ayuda',()=>{
 const html=fs.readFileSync('panel/index.html','utf8'),topics={
  models:{model:/biblioteca.*Aplicar modelo/i},
  template:{design:/grupo completo.*rectángulo cerrado/,text:/texto editable/},
  label:{logo:/PNG local.*Illustrator.*Asignar selección/,labelDesign:/plantilla/},
  preview:{preview:/cobertura.*orientación/},
  order:{csv:/UTF-8.*nombre,numero,talla,cantidad/,distribution:/coma o punto.*Por tipo de pieza/,labels:/independientes de la etiqueta integrada.*capa separada/},
  license:{license:/correo de compra.*Activar licencia/}
 };
 const p=panel();
 for(const [mod,helps] of Object.entries(topics)){
  const part=html.split('id="module-'+mod+'"')[1].split(/id="module-|<\/main>/)[0];
  for(const [topic,copy] of Object.entries(helps)){
   const control=part.match(new RegExp('<button id="help-'+topic+'" class="help-button" type="button" aria-label="Ayuda: [^"]+" aria-describedby="hint-'+topic+'" aria-controls="hint-'+topic+'" aria-expanded="false">[?]<\\/button>'));
   assert.ok(control,mod+'/'+topic);
   const tip=part.match(new RegExp('<div id="hint-'+topic+'" class="help-copy" hidden>([^<]+)<\\/div>'));
   assert.ok(tip,mod+'/'+topic);assert.match(tip[1],copy);
   assert.equal(p.ids['hint-'+topic].hidden,true);
  }
 }
 const hintsRemoved=html.replace(/<div id="hint-[^"]+" class="help-copy" hidden>[^<]+<\/div>/g,'');
 for(const id of ['activeModel','captureModel','garmentLabel','importLogo','validate','preview','csvName','csvErrors','orderWarnings','orderGarmentLabel','preflight','confirmOrder','generateOrder','licenseRequired','freeTemplateActions','licKeyHint','licMessage','licActivationTransport','licConnectionResult']){
  assert.ok(hintsRemoved.includes('id="'+id+'"'),id);
 }
 assert.match(hintsRemoved,/Hasta 30 uniformes por pedido/);
 const css=fs.readFileSync('panel/style.css','utf8');
 assert.match(css,/\.help-button:focus\s*\{[^}]*outline:/);
});

test('la ayuda ocupa espacio en el contenido desplazable, nunca sobre los avisos o controles',()=>{
 const html=fs.readFileSync('panel/index.html','utf8');
 const shell=html.match(/<\/header>\s*<nav class="modules"[^>]*>.*?<\/nav>\s*<main id="panel-content">([\s\S]*?)<\/main>/);
 assert.ok(shell,'el encabezado y las pestañas quedan fuera del área desplazable');
 assert.equal([...shell[1].matchAll(/class="help-copy"/g)].length,[...html.matchAll(/class="help-copy"/g)].length);
 const css=[...html.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)]
  .map(([,sheet])=>fs.readFileSync('panel/'+sheet,'utf8')).join('\n').replace(/\/\*[\s\S]*?\*\//g,'');
 assert.match(css,/header,\.modules\s*\{[^}]*flex:\s*none/);
 assert.match(css,/\bmain\s*\{[^}]*overflow-y:\s*(?:scroll|auto)/);
 const copyRules=[...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(([,selector])=>/\.help-copy\b/.test(selector));
 assert.ok(copyRules.some(([, ,declarations])=>/(?:word-wrap|overflow-wrap):\s*break-word/.test(declarations)),'el texto largo se ajusta al ancho');
 for(const [rule,selector,declarations] of copyRules){
  assert.doesNotMatch(declarations,/\b(?:position:\s*(?:absolute|fixed|sticky)\b|float:\s*(?:left|right)\b)/,selector.trim()+' saca la ayuda del flujo: '+rule.trim());
 }
});

test('ayuda: hover legible y transitorio, foco, Escape y activación nativa por teclado o toque',()=>{
 const p=panel(),button=p.ids['help-logo'],tip=p.ids['hint-logo'];
 function visible(expected){
  assert.equal(tip.hidden,!expected);assert.equal(button.getAttribute('aria-expanded'),String(expected));
 }
 function focus(){p.document.activeElement=button;button.events.focus();}
 function blur(){p.document.activeElement=null;button.events.blur();}
 function click(target=button){if(target===button)button.events.click();p.events.click({target});}
 function escape(){let prevented=false;p.events.keydown({keyCode:27,preventDefault(){prevented=true;}});return prevented;}
 visible(false);assert.equal(button.disabled,false); // available during Illustrator work
 button.events.mouseenter();visible(true);button.parentNode.events.mouseleave();visible(false);
 button.events.mouseenter();visible(true);assert.equal(escape(),false);visible(false);
 button.parentNode.events.mouseleave();
 button.events.mouseenter();visible(true);click(p.ids.document);visible(false);
 button.parentNode.events.mouseleave();
 focus();visible(true);blur();visible(false);
 focus();visible(true);assert.equal(escape(),true);visible(false);
 blur();focus();click();visible(true); // native button click fired by Enter/Space
 click();visible(false); // toggling does not reopen just because focus remains
 blur();click();visible(true); // touch can produce click without focus
 button.parentNode.events.mouseleave();visible(true);
 click(tip);visible(true);
 assert.equal(p.requests.length,1);assert.deepEqual(p.interests,[]);
 p.reply({ok:true});p.ids['nav-order'].onclick();visible(false);
 p.reply({ok:true});p.ids['nav-template'].onclick();visible(false);
});

test('la ayuda fijada solo cambia por activación explícita, Escape o cambio de módulo',()=>{
 const p=panel(),logo=p.ids['help-logo'],text=p.ids['help-text'];
 function visible(expected,step){
  for(const button of [logo,text]){
   assert.equal(p.ids[button.getAttribute('aria-controls')].hidden,button!==expected,step+': '+button.id+' hidden');
   assert.equal(button.getAttribute('aria-expanded'),String(button===expected),step+': '+button.id+' aria-expanded');
  }
 }
 function click(target){if(target===logo||target===text)target.events.click();p.events.click({target});}
 function focus(button){p.document.activeElement=button;button.events.focus();}
 function blur(button){p.document.activeElement=null;button.events.blur();}
 click(logo);visible(logo,'fijar con toque');
 text.events.mouseenter();visible(logo,'pasar sobre otro botón no cambia la ayuda fijada');
 text.parentNode.events.mouseleave();visible(logo,'retirar el puntero');
 focus(logo);blur(logo);visible(logo,'salir del foco del botón fijado');
 focus(text);visible(logo,'enfocar otro botón no cambia la ayuda fijada');
 click(p.ids.document);visible(logo,'pulsar fuera no cierra la ayuda fijada');
 p.reply({ok:true});p.ids['nav-template'].onclick();click(p.ids['nav-template']);visible(logo,'la pestaña activa no cambia el módulo');
 click(text);visible(text,'activar otro botón mueve la ayuda fijada');
 let prevented=false;p.events.keydown({key:'Escape',preventDefault(){prevented=true;}});
 assert.equal(prevented,true);visible(null,'Escape cierra la ayuda fijada');
 blur(text);focus(logo);visible(logo,'el foco vuelve a mostrar ayuda transitoria');
 click(logo);p.ids['nav-order'].onclick();visible(null,'el cambio de módulo cierra la ayuda fijada');
});

test('PNG local: el estado se ve en Etiqueta y Pedidos, solo importar con éxito invalida la aprobación',()=>{
 const p=panel(),missing='Sin logo vinculado: no se imprimirá etiqueta integrada',bound='Logo vinculado: se imprimirá la etiqueta integrada en el frente';
 p.reply({ok:true,state:{bindings:{},garmentLabel:{kind:'missing',message:missing}}});
 assert.equal(p.ids['state-garmentLogo'].textContent,missing);
 assert.match(fs.readFileSync('panel/index.html','utf8'),/<button id="importLogo"[^>]*>Cargar PNG…<\/button>/);
 p.ids['nav-order'].onclick();p.reply({ok:true,garmentLabel:{kind:'missing',message:missing}});
 assert.equal(p.ids.orderGarmentLabel.textContent,missing);
 p.ids.reviewOrder.onclick();p.reply({ok:true,reviewed:true,garmentLabel:{kind:'missing',message:missing},summary:{uniforms:1,pieces:4,pages:1}});
 p.ids.confirmOrder.checked=true;p.ids.confirmOrder.onchange();assert.equal(p.ids.generateOrder.disabled,false);
 p.ids['nav-label'].onclick();labelStatus(p);
 for(const message of ['Carga de PNG cancelada.','No se pudo incrustar el PNG. El logo anterior se conserva.']){
  p.ids.importLogo.onclick();assert.match(p.requests.at(-1).code,/dispatch\("importLogo","garmentLogo",/);
  p.reply({ok:false,message});assert.equal(p.ids.generateOrder.disabled,false);assert.equal(p.ids.confirmOrder.checked,true);
 }
 p.ids.importLogo.onclick();p.reply({ok:true,state:{bindings:{},garmentLabel:{kind:'bound',message:bound}}});
 assert.equal(p.ids['state-garmentLogo'].textContent,bound);assert.equal(p.ids.generateOrder.disabled,true);assert.equal(p.ids.confirmOrder.checked,false);
 for(const kind of ['invalid','duplicate']){
  const garmentLabel={kind,message:'Logo '+kind};p.ids.reviewOrder.onclick();p.reply({ok:false,state:{bindings:{},garmentLabel}});
  assert.equal(p.ids['state-garmentLogo'].textContent,garmentLabel.message);assert.equal(p.ids.orderGarmentLabel.textContent,garmentLabel.message);
 }
});
test('el estado del documento generado se muestra sin estilo de advertencia',()=>{
 const p=panel();p.reply({ok:true});p.ids['nav-order'].onclick();
 const message='Documento de pedido generado: el logo guardado es para recuperar la plantilla. Revisa el arte de salida.';
 p.reply({ok:true,garmentLabel:{kind:'generated',message}});
 assert.equal(p.ids.orderGarmentLabel.textContent,message);
 assert.equal(p.ids['state-garmentLogo'].textContent,message);
 assert.equal(p.ids['state-garmentLogo'].className,'state');
});
test('Cargar PNG usa el mismo bloqueo de licencia que asignar; las acciones gratuitas no lo invocan',()=>{
 const allowed=[],lic=require('../panel/license');const p=panel(false,null,{SFLicense:lic,SFLicenseConfig:{},SFLicenseUI:{create(){return {
  allow(action){allowed.push(action);return lic.isActionAllowed(action,{state:'not_activated'});},blocked(){return 'Bloqueado';}
 };}}});
 p.reply({ok:true});const n=p.requests.length;p.ids.importLogo.onclick();assert.equal(p.requests.length,n);assert.equal(allowed.at(-1),'importLogo');
 p.ids['free-validate'].onclick();assert.match(p.requests.at(-1).code,/dispatch\("validate"/);
});

const legacyLabel={layout:'legacy',background:'solid',backgroundColor:'#FFFFFF',textColor:'#000000',font:'Arial-BoldMT'};
const nativeFonts=[{name:'Arial-BoldMT',family:'Arial',style:'Bold'},{name:'Work-Regular',family:'Work Sans',style:'Regular'},{name:'Work-Bold',family:'Work Sans',style:'Bold'}];
function labelStatus(p,extra={}){
 assert.match(p.requests.at(-1).code,/^SFPanel\.dispatch\("labelDesignStatus","",[^,]+,null\)$/);
 p.reply({ok:true,labelDesign:legacyLabel,labelDesignEditable:true,labelDesignTarget:'editor-A',labelFonts:nativeFonts,...extra});
}
test('Etiqueta mueve los controles de logo, conserva seis nombres y muestra las dos muestras esquemáticas',()=>{
 const html=fs.readFileSync('panel/index.html','utf8');
 const tabs=html.match(/<nav[^>]+aria-label="Módulos">([^\n]+)<\/nav>/)[1];
 assert.deepEqual([...tabs.matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map(m=>m[1]),['Moldes','Plantilla','Etiqueta','Vista previa','Pedidos','DTF','Licencia']);
 const part=html.split('id="module-label"')[1].split('id="module-preview"')[0];
 for(const id of ['garmentLabel','importLogo']){
  assert.equal(html.split('id="'+id+'"').length,2);
  assert.ok(part.includes('id="'+id+'"'));
 }
 assert.match(part,/Esquemas/);assert.match(part,/>TALLA S</);assert.match(part,/>S</);
 const css=fs.readFileSync('panel/style.css','utf8');
 assert.match(css,/@media\(max-width:380px\)\{\.modules\{flex-wrap:wrap\}\.modules button\{flex:0 0 33\.333%/);
 const p=panel();p.reply({ok:true});p.ids['nav-label'].onclick();labelStatus(p);
 assert.equal(p.ids.applyLabelDesign.disabled,true);
 assert.match(p.ids.labelDesignStatus.textContent,/original/);
 p.ids.labelLivePreview.onclick();assert.equal(p.ids['module-preview'].hidden,false);
 assert.match(p.requests.at(-1).code,/dispatch\("modelStatus"/);
});
test('el borrador usa familias y estilos nativos, colores HEX y modo transparente; solo aplica de forma explícita',()=>{
 const p=panel();p.reply({ok:true});p.ids['nav-label'].onclick();labelStatus(p);
 const ids=p.ids,n=p.requests.length;
 assert.deepEqual(ids.labelFontFamily.children.map(o=>o.value),['','Arial','Work Sans']);
 ids.labelFontFamily.value='Work Sans';ids.labelFontFamily.events.change();
 assert.deepEqual(ids.labelFontStyle.children.map(o=>o.value),['','Work-Regular','Work-Bold']);
 ids.labelFontStyle.value='Work-Bold';ids.labelFontStyle.events.change();
 ids.labelLayout.value='talla';ids.labelLayout.events.change();
 ids.labelBackground.value='transparent';ids.labelBackground.events.change();
 assert.equal(ids.labelBackgroundColor.disabled,true);
 ids.labelTextColor.value='#1';ids.labelTextColor.events.input();
 assert.equal(ids.applyLabelDesign.disabled,true);
 assert.match(ids.labelDesignStatus.textContent,/HEX/);
 ids.labelTextColor.value='#123abc';ids.labelTextColor.events.input();
 assert.equal(ids.applyLabelDesign.disabled,false);assert.equal(p.requests.length,n);
 assert.equal(ids.labelSampleTalla.style.backgroundColor,'transparent');
 assert.equal(ids.labelSampleSize.style.color,'#123ABC');
 ids.applyLabelDesign.onclick();
 assert.equal(p.requests.at(-1).code,'SFPanel.dispatch("applyLabelDesign","","C:/extension",{"labelDesign":{"layout":"talla","background":"transparent","backgroundColor":"#FFFFFF","textColor":"#123ABC","font":"Work-Bold"},"labelDesignTarget":"editor-A"})');
});
test('la paleta y los controles RGB cambian los dos colores sin escribir HEX',()=>{
 const p=panel(),ids=p.ids;p.reply({ok:true});ids['nav-label'].onclick();labelStatus(p);
 ids.labelLayout.value='size';ids.labelLayout.events.change();
 const background=ids['labelBackgroundColor-preset-4'],text=ids['labelTextColor-preset-1'];
 const green=ids['labelBackgroundColor-channel-1'],red=ids['labelTextColor-channel-0'];
 assert.ok(background&&text&&green&&red);
 const before=p.requests.length;background.onclick();text.onclick();
 assert.equal(background.getAttribute('aria-pressed'),'true');
 green.value='169';green.events.input();red.value='32';red.events.input();
 assert.equal(ids.labelSampleSize.style.backgroundColor,'#F3A917');
 assert.equal(ids.labelSampleTalla.style.color,'#20FFFF');
 assert.equal(ids['labelBackgroundColor-sample'].style.backgroundColor,'#F3A917');
 assert.equal(p.requests.length,before);
 ids.labelBackground.value='transparent';ids.labelBackground.events.change();
 assert.equal(background.disabled,true);assert.equal(green.disabled,true);assert.equal(red.disabled,false);
 ids.labelBackground.value='solid';ids.labelBackground.events.change();
 ids.applyLabelDesign.onclick();
 assert.equal(p.requests.at(-1).code,'SFPanel.dispatch("applyLabelDesign","","C:/extension",{"labelDesign":{"layout":"size","background":"solid","backgroundColor":"#F3A917","textColor":"#20FFFF","font":"Arial-BoldMT"},"labelDesignTarget":"editor-A"})');
 assert.equal(background.disabled,true);assert.equal(red.disabled,true);
});
test('el selector visual queda debajo de las muestras y el pedido usa Número de espalda',()=>{
 const html=fs.readFileSync('panel/index.html','utf8');
 assert.match(html,/<th>Número de espalda<\/th>/);
 assert.ok(html.indexOf('id="labelSampleSize"')<html.indexOf('id="labelBackgroundColor-plane"'));
 const p=panel(),ids=p.ids;p.reply({ok:true});ids['nav-label'].onclick();labelStatus(p);
 const plane=ids['labelBackgroundColor-plane'],hue=ids['labelBackgroundColor-hue'];
 plane.bounds={left:10,top:20,width:100,height:100};
 hue.value='120';hue.events.input();plane.events.mousedown({button:0,clientX:110,clientY:20});
 assert.equal(ids.labelSampleSize.style.backgroundColor,'#00FF00');
 plane.events.mousemove({buttons:1,clientX:60,clientY:70});
 assert.equal(ids.labelBackgroundColor.value,'#408040');
 assert.equal(ids.labelSampleTalla.style.backgroundColor,'#408040');
 ids.labelBackground.value='transparent';ids.labelBackground.events.change();
 assert.equal(hue.disabled,true);
 plane.events.mousedown({button:0,clientX:110,clientY:20});
 assert.equal(ids.labelBackgroundColor.value,'#408040');
});
test('reentrar a Etiqueta descarta la respuesta de la visita anterior y consulta otra vez',()=>{
 const p=panel(),ids=p.ids;p.reply({ok:true});
 ids['nav-label'].onclick();
 ids['nav-template'].onclick();
 ids['nav-label'].onclick();
 labelStatus(p,{labelDesignTarget:'editor-A'});
 assert.equal(p.requests.length,3);
 assert.equal(ids.applyLabelDesign.disabled,true);
 labelStatus(p,{labelDesign:{...legacyLabel,layout:'size'},labelDesignTarget:'editor-B'});
 ids.applyLabelDesign.onclick();
 assert.match(p.requests.at(-1).code,/"labelDesignTarget":"editor-B"/);
});
test('fuente ausente y documento no editable enseñan cómo continuar sin aplicar',()=>{
 const p=panel();p.reply({ok:true});p.ids['nav-label'].onclick();
 labelStatus(p,{labelDesign:{...legacyLabel,layout:'size',font:'Missing-PS'}});
 assert.match(p.ids.labelDesignStatus.textContent,/Missing-PS.*instala.*elige/i);
 assert.equal(p.ids.applyLabelDesign.disabled,true);
 p.ids['nav-label'].onclick();labelStatus(p,{labelDesignEditable:false,labelFonts:[]});
 assert.match(p.ids.labelDesignStatus.textContent,/plantilla maestra/);
 assert.equal(p.ids.labelLayout.disabled,true);assert.equal(p.ids.applyLabelDesign.disabled,true);
});
for(const outcome of ['reject','noop','changed','transport'])test('aplicar etiqueta: aprobación y respuesta pendiente al navegar · '+outcome,()=>{
 const p=panel();p.reply({ok:true});p.ids['nav-order'].onclick();p.reply({ok:true});
 p.ids.reviewOrder.onclick();p.reply({ok:true,reviewed:true,summary:{uniforms:1,pieces:1,pages:1}});
 const ids=p.ids;ids.confirmOrder.checked=true;ids.confirmOrder.onchange();
 ids['nav-label'].onclick();labelStatus(p);
 ids.labelLayout.value='size';ids.labelLayout.events.change();
 assert.equal(ids.generateOrder.disabled,false);
 ids.applyLabelDesign.onclick();assert.equal(ids.generateOrder.disabled,true);
 assert.equal(p.requests.at(-1).code,'SFPanel.dispatch("applyLabelDesign","","C:/extension",{"labelDesign":{"layout":"size","background":"solid","backgroundColor":"#FFFFFF","textColor":"#000000","font":"Arial-BoldMT"},"labelDesignTarget":"editor-A"})');
 const n=p.requests.length;
 ids['nav-order'].onclick();
 assert.equal(p.requests.length,n);
 const design={...legacyLabel,layout:'size'};
 if(outcome==='transport'){p.expire();assert.equal(ids.applyLabelDesign.disabled,true);assert.equal(p.requests.length,n);p.reply('sin respuesta JSON');}
 else if(outcome==='reject')p.reply({ok:false,changed:true,message:'Illustrator rechazó los ajustes.'});
 else p.reply({ok:true,labelDesign:design,labelDesignEditable:true,labelDesignTarget:'editor-A',changed:outcome==='changed'});
 assert.equal(ids['module-order'].hidden,false);
 assert.equal(ids.confirmOrder.checked,outcome!=='changed'&&outcome!=='transport');
 assert.equal(ids.generateOrder.disabled,outcome==='changed'||outcome==='transport');
 assert.equal(p.requests.length,n);
 assert.equal(ids.feedback.hidden,false);
 assert.match(ids.feedback.textContent,{reject:/Illustrator rechazó/,noop:/se realizaron cambios/,changed:/aplicado/,transport:/Illustrator/}[outcome]);
});
test('un destino rechazado conserva el borrador bloqueado hasta Actualizar; la plantilla nueva carga su propio diseño',()=>{
 const p=panel(),ids=p.ids;p.reply({ok:true});ids['nav-label'].onclick();labelStatus(p);
 ids.labelLayout.value='talla';ids.labelLayout.events.change();
 ids.labelTextColor.value='#123ABC';ids.labelTextColor.events.input();
 ids.applyLabelDesign.onclick();
 assert.equal(p.requests.at(-1).code,'SFPanel.dispatch("applyLabelDesign","","C:/extension",{"labelDesign":{"layout":"talla","background":"solid","backgroundColor":"#FFFFFF","textColor":"#123ABC","font":"Arial-BoldMT"},"labelDesignTarget":"editor-A"})');
 const message='La plantilla activa ya no coincide con el editor de etiqueta. Selecciona la plantilla que quieras editar y pulsa Actualizar antes de aplicar.';
 p.reply({ok:false,labelDesignEditable:false,labelDesignTarget:null,message});
 assert.equal(ids.labelDesignMessage.textContent,'Error\n'+message);
 assert.equal(ids.labelLayout.value,'talla');assert.equal(ids.labelTextColor.value,'#123ABC');
 assert.equal(ids.applyLabelDesign.disabled,true);assert.equal(ids.refresh.disabled,false);
 const n=p.requests.length;ids.applyLabelDesign.onclick();assert.equal(p.requests.length,n);
 ids.refresh.onclick();assert.equal(p.requests.at(-1).code,'SFPanel.dispatch("status","","C:/extension",null)');
 p.reply({ok:true});labelStatus(p,{labelDesign:{...legacyLabel,layout:'size'},labelDesignTarget:'editor-B'});
 assert.equal(p.requests.length,n+2);assert.equal(ids.labelLayout.value,'size');assert.equal(ids.labelTextColor.value,'#000000');
 ids.applyLabelDesign.onclick();
 assert.equal(p.requests.at(-1).code,'SFPanel.dispatch("applyLabelDesign","","C:/extension",{"labelDesign":{"layout":"size","background":"solid","backgroundColor":"#FFFFFF","textColor":"#000000","font":"Arial-BoldMT"},"labelDesignTarget":"editor-B"})');
});
test('el editor no aplica con una respuesta de estado sin destino',()=>{
 const p=panel(),ids=p.ids;p.reply({ok:true});ids['nav-label'].onclick();
 labelStatus(p,{labelDesign:{...legacyLabel,layout:'size'},labelDesignTarget:undefined});
 assert.equal(ids.applyLabelDesign.disabled,true);assert.match(ids.labelDesignStatus.textContent,/Actualizar/);
 const n=p.requests.length;ids.applyLabelDesign.onclick();assert.equal(p.requests.length,n);
});
test('entrar en Etiqueta durante otra acción espera su resultado antes de consultar el diseño',()=>{
 const p=panel();const first=p.requests[0];p.ids['nav-label'].onclick();assert.equal(p.requests.length,1);
 first.cb(JSON.stringify({ok:true,state:{document:'Maestro.ai'}}));
 assert.equal(p.ids.document.textContent,'Maestro.ai');
 assert.equal(p.requests.length,2);labelStatus(p);assert.equal(p.ids.labelLayout.disabled,false);
});

test('jugadores manuales y CSV comparten tabla; editar conserva 07 e invalida la aprobación',()=>{
 const p=panel();p.reply({ok:true});p.ids['nav-order'].onclick();p.reply({ok:true,orderSizes:['12','14']});p.ids.addPlayer.onclick();
 assert.deepEqual(p.ids['player-talla-0'].children.map(n=>n.value),['','12','14']);
 for(const [key,value] of Object.entries({nombre:'PÉREZ',numero:'07',talla:'12',cantidad:'1'})){const cell=p.ids['player-'+key+'-0'];cell.value=value;cell.events[key==='talla'?'change':'input']();}
 p.ids.reviewOrder.onclick();assert.match(p.requests.at(-1).code,/PÉREZ/);assert.match(p.requests.at(-1).code,/07/);assert.match(p.requests.at(-1).code,/orderText/);p.reply({ok:true,reviewed:true,summary:{uniforms:1,pieces:4,pages:1}});p.ids.confirmOrder.checked=true;p.ids.confirmOrder.onchange();assert.equal(p.ids.generateOrder.disabled,false);
 p.ids['player-numero-0'].value='09';p.ids['player-numero-0'].events.input();assert.equal(p.ids.generateOrder.disabled,true);assert.equal(p.ids.confirmOrder.checked,false);
 p.ids['remove-player-0'].onclick();assert.equal(p.ids.orderTable.children[0].children.length,0);
 p.ids.loadCsv.onclick();p.reply({ok:false,orderSizes:['12'],csvName:'jugadores.csv',order:{rows:[],editableRows:[{nombre:'LOPEZ',numero:'07',talla:'NO',cantidad:'0'}],errors:[{row:2,message:'Talla sin registrar'}],warnings:[]}});assert.equal(p.ids['player-numero-0'].value,'07');assert.equal(p.ids['player-cantidad-0'].value,'0');assert.match(p.ids['player-talla-0'].children.at(-1).textContent,/sin molde/);
});

test('al cambiar de módulo, el contenido vuelve arriba',()=>{
 const p=panel();p.reply({ok:true});const content=p.ids['panel-content'];
 content.scrollTop=180;p.ids['nav-order'].onclick();
 assert.equal(p.ids['module-order'].hidden,false);assert.equal(content.scrollTop,0);
 p.reply({ok:true});content.scrollTop=90;p.ids['nav-template'].onclick();
 assert.equal(p.ids['module-template'].hidden,false);assert.equal(content.scrollTop,0);
});

test('al pulsar el módulo activo se conserva el desplazamiento y se actualiza su estado',()=>{
 const p=panel();p.reply({ok:true});p.ids['nav-order'].onclick();p.reply({ok:true});
 const content=p.ids['panel-content'];content.scrollTop=110;const previous=p.requests.length;
 p.ids['nav-order'].onclick();assert.equal(p.ids['module-order'].hidden,false);assert.equal(content.scrollTop,110);
 assert.equal(p.requests.length,previous+1);assert.match(p.requests.at(-1).code,/orderStatus/);
});

test('cancelar o fallar una importación conserva los jugadores escritos',()=>{const p=panel();p.reply({ok:true});p.ids.addPlayer.onclick();p.reply({ok:true,orderSizes:['M']});p.ids['player-nombre-0'].value='PEREZ';p.ids['player-nombre-0'].events.input();p.ids.loadCsv.onclick();p.reply({ok:false,message:'Carga cancelada'});assert.equal(p.ids['player-nombre-0'].value,'PEREZ');p.ids.loadCsv.onclick();p.reply({ok:false,message:'CSV mal formado'});assert.equal(p.ids['player-nombre-0'].value,'PEREZ');});

test('módulo de moldes muestra biblioteca y tallas propias; aplicar invalida pedido y captura recibe talla y orientación',()=>{
 const p=panel();p.reply({ok:true});p.ids['nav-models'].onclick();assert.match(p.requests.at(-1).code,/modelStatus/);assert.equal(p.ids['module-models'].hidden,false);
 p.reply({ok:true,models:[{id:'modelo-1.json',name:'Juvenil',sizes:2}],activeModel:{name:'Juvenil',sizes:['10','12']},modelDraft:null});assert.match(p.ids.activeModel.textContent,/Juvenil/);assert.deepEqual(p.ids.size.children.map(c=>c.value),['all','10','12']);
 p.ids.modelSize.value='12';p.ids.modelKey.value='MANGA_DER';p.ids.modelRotation.value='270';p.ids.captureModel.onclick();assert.match(p.requests.at(-1).code,/MANGA_DER/);assert.match(p.requests.at(-1).code,/270/);p.reply({ok:true});
 p.ids.modelLibrary.value='modelo-1.json';p.ids.useModel.onclick();assert.match(p.requests.at(-1).code,/modelo-1.json/);p.reply({ok:true,modelChanged:true,activeModel:{name:'Juvenil',sizes:['10','12']}});assert.match(p.ids.csvErrors.textContent,/Modelo cambiado/);assert.equal(p.ids.generateOrder.disabled,true);
});
test('medidas editables aunque el arranque no reciba respuesta; recuperación e ignorar respuesta tardía',()=>{
 const p=panel();for(const id of ['widthMm','heightMm','marginMm','gapMm','mode'])assert.equal(p.ids[id].disabled,false);
 assert.equal(p.ids.refresh.disabled,true);const stale=p.requests[0].cb;p.expire();assert.equal(p.ids.refresh.disabled,false);
 p.ids.widthMm.value='1600';p.ids.widthMm.events.input();stale(JSON.stringify({ok:true,state:{document:'Respuesta vieja',bindings:{}}}));assert.notEqual(p.ids.document.textContent,'Respuesta vieja');
 p.ids.refresh.onclick();p.reply({ok:true,state:{document:'Recuperado.ai',bindings:{}}});assert.equal(p.ids.document.textContent,'Recuperado.ai');assert.equal(p.ids.widthMm.value,'1600');
});
test('excepción síncrona y respuesta inválida no dejan el panel bloqueado',()=>{
 const broken=panel(true);assert.equal(broken.ids.refresh.disabled,false);assert.equal(broken.ids.widthMm.disabled,false);
 const p=panel();p.reply('EvalScript error.');assert.equal(p.ids.refresh.disabled,false);assert.equal(p.ids.gapMm.disabled,false);
});
test('editar durante una revisión invalida la respuesta; teclado se captura solo al editar',()=>{
 const p=panel();p.reply({ok:true});p.ids.reviewOrder.onclick();assert.equal(p.ids.marginMm.disabled,false);
 p.ids.marginMm.value='8,5';p.ids.marginMm.events.input();p.reply({ok:true,reviewed:true,summary:{uniforms:1,pieces:5,pages:1},message:'Revisado'});
 p.ids.confirmOrder.checked=true;p.ids.confirmOrder.onchange();assert.equal(p.ids.generateOrder.disabled,true);assert.match(p.ids.feedback.textContent,/Cambiaste/);
 p.ids.marginMm.events.focus();assert.equal(p.ids.marginMm.selected,true);assert.ok(JSON.parse(p.interests.at(-1)).some(k=>k.keyCode===56));p.ids.marginMm.events.blur();assert.equal(p.interests.at(-1),'');
});
test('una generación larga no permite duplicar la operación y mantiene las medidas editables',()=>{
 const p=panel();p.reply({ok:true});p.ids.reviewOrder.onclick();p.reply({ok:true,reviewed:true,summary:{uniforms:1,pieces:5,pages:1}});
 p.ids.confirmOrder.checked=true;p.ids.confirmOrder.onchange();p.ids.generateOrder.onclick();assert.equal(p.ids.generateOrder.textContent,'Generando uniformes…');assert.equal(p.ids.preflight.className,'notice info');p.expire();assert.equal(p.ids.generateOrder.disabled,true);assert.equal(p.ids.widthMm.disabled,false);
 p.reply({ok:true,generated:true,message:'Generado'});assert.equal(p.ids.reviewOrder.disabled,false);assert.equal(p.ids.preflight.className,'notice success');assert.equal(p.ids.generateOrder.textContent,'Generar uniformes con diseño');
});
test('revisión sin respuesta recupera controles y muestra problemas concretos al reintentar',()=>{
 const p=panel();p.reply({ok:true});p.ids.reviewOrder.onclick();p.expire();assert.equal(p.ids.reviewOrder.disabled,false);assert.equal(p.ids.generateOrder.disabled,true);assert.equal(p.ids['nav-order'].disabled,false);p.ids.reviewOrder.onclick();
 p.ids['nav-order'].onclick();assert.equal(p.ids['module-order'].hidden,false);assert.equal(p.ids['module-template'].hidden,true);
 p.reply({ok:false,preflight:{errors:['No se encuentra logo.png'],warnings:['Revisa las fuentes']},message:'Corrige los problemas'});
 assert.match(p.ids.preflight.textContent,/logo.png/);assert.equal(p.ids.generateOrder.disabled,true);assert.equal(p.ids.reviewOrder.disabled,false);
});
test('cambiar etiquetas invalida la revisión y envía la configuración seleccionada',()=>{
 const p=panel();p.reply({ok:true});p.ids.reviewOrder.onclick();p.reply({ok:true,reviewed:true,summary:{uniforms:1,pieces:5,pages:1}});
 p.ids.labelsEnabled.checked=true;p.ids.labelFontPt.value='12';p.ids.labelsEnabled.events.change();
 p.ids.confirmOrder.checked=true;p.ids.confirmOrder.onchange();assert.equal(p.ids.generateOrder.disabled,true);
 p.ids.reviewOrder.onclick();assert.match(p.requests.at(-1).code,/"labelsEnabled":true/);assert.match(p.requests.at(-1).code,/"labelFontPt":12/);
});
test('recupera ajustes al abrir sin recuperar aprobación ni jugadores y permite restablecer',()=>{
 const values=new Map,storage={getItem:k=>values.has(k)?values.get(k):null,setItem:(k,v)=>values.set(k,v)};
 const first=panel(false,storage);first.reply({ok:true});first.ids.widthMm.value='1350,5';first.ids.heightMm.value='1600';first.ids.mode.value='section';first.ids.labelsEnabled.checked=true;first.ids.labelFontPt.value='12';first.ids.widthMm.events.input();
 const second=panel(false,storage);second.reply({ok:true});assert.equal(second.ids.widthMm.value,'1350.5');assert.equal(second.ids.heightMm.value,'1600');assert.equal(second.ids.mode.value,'section');assert.equal(second.ids.labelsEnabled.checked,true);assert.equal(second.ids.labelFontPt.value,'12');assert.equal(second.ids.generateOrder.disabled,true);assert.equal(second.ids.confirmOrder.checked,false);assert.equal(second.ids.orderTable.children[0].children.length,0);
 second.ids.resetSettings.onclick();assert.equal(second.ids.widthMm.value,'1200');assert.equal(second.ids.mode.value,'material');assert.equal(second.ids.labelsEnabled.checked,false);const third=panel(false,storage);assert.equal(third.ids.widthMm.value,'1200');
});
test('medida incompleta no sustituye preferencias válidas ni bloquea el panel',()=>{
 const values=new Map,storage={getItem:k=>values.has(k)?values.get(k):null,setItem:(k,v)=>values.set(k,v)};
 const p=panel(false,storage);p.reply({ok:true});p.ids.widthMm.value='1600';p.ids.widthMm.events.input();p.ids.widthMm.value='';p.ids.widthMm.events.input();assert.match(p.ids.preferencesStatus.textContent,/Completa/);assert.equal(p.ids.widthMm.disabled,false);assert.equal(panel(false,storage).ids.widthMm.value,'1600');
});
test('validación distingue correcto, advertencia y error con título y clase explícitos',()=>{
 const p=panel();p.reply({ok:true});
 p.ids.validate.onclick();p.reply({ok:true,validation:{errors:[],warnings:[]},message:'Plantilla correcta'});assert.equal(p.ids.feedback.className,'notice success');assert.match(p.ids.feedback.textContent,/Correcto\nPlantilla correcta/);
 p.ids.validate.onclick();p.reply({ok:true,validation:{errors:[],warnings:['Falta tira opcional']},message:'Revisa la tira'});assert.equal(p.ids.feedback.className,'notice warning');assert.match(p.ids.feedback.textContent,/Atención/);
 p.ids.validate.onclick();p.reply({ok:false,message:'Falta espalda'});assert.equal(p.ids.feedback.className,'notice error');assert.match(p.ids.feedback.textContent,/Error\nFalta espalda/);
});
test('CSV y revisión muestran avisos destacados y eliminan avisos antiguos al corregir',()=>{
 const p=panel();p.reply({ok:true});p.ids.loadCsv.onclick();p.reply({ok:false,order:{rows:[],errors:[{row:2,message:'Talla inválida'}],warnings:[{row:3,message:'Jugador repetido'}]},message:'Corrige el CSV'});
 assert.equal(p.ids.csvErrors.className,'notice error');assert.match(p.ids.csvErrors.textContent,/Revisa la lista/);assert.equal(p.ids.orderWarnings.className,'notice warning');
 p.ids.loadCsv.onclick();p.reply({ok:true,order:{rows:[],errors:[],warnings:[]},message:'CSV leído'});assert.equal(p.ids.csvErrors.textContent,'');assert.equal(p.ids.orderWarnings.textContent,'');
 p.ids.reviewOrder.onclick();p.reply({ok:true,reviewed:true,preflight:{errors:[],warnings:['Revisa las costuras']},summary:{uniforms:1,pieces:5,pages:1},message:'Revisión completada'});assert.equal(p.ids.preflight.className,'notice warning');assert.equal(p.ids.feedback.className,'notice warning');
});
test('retomar restaura lista, ajustes y reposición sin aprobar; revisar conserva la selección',()=>{
 const p=panel();p.reply({ok:true});p.ids.restoreJob.onclick();const rows=[{row:4,nombre:'ANA MARÍA',numero:'23',talla:'S',cantidad:2}],order={rows,errors:[],warnings:[]};
 p.reply({ok:true,order,orderSizes:['S'],settings:{widthMm:1400,heightMm:1600,marginMm:10,gapMm:5,mode:'section',labelsEnabled:true,labelFontPt:12,replacement:{row:4,unit:2,role:'back'}},message:'Recuperado'});
 assert.equal(p.ids.widthMm.value,'1400');assert.equal(p.ids.replaceEnabled.checked,true);assert.equal(p.ids.replaceUnit.value,'2:2');assert.equal(p.ids.replaceRole.value,'back');assert.equal(p.ids.confirmOrder.checked,false);assert.equal(p.ids.generateOrder.disabled,true);
 p.ids.reviewOrder.onclick();assert.match(p.requests.at(-1).code,/"replacement":\{"row":2,"unit":2,"role":"back"\}/);p.reply({ok:true,reviewed:true,order,summary:{uniforms:1,pieces:1,pages:1}});assert.equal(p.ids.replaceUnit.value,'2:2');
});
test('reposición exige elegir un uniforme y cargar otro CSV desactiva la reposición',()=>{
 const p=panel();p.reply({ok:true});p.ids.replaceEnabled.checked=true;p.ids.replaceRole.value='back';p.ids.replaceUnit.value='';const count=p.requests.length;p.ids.reviewOrder.onclick();assert.equal(p.requests.length,count);assert.match(p.ids.feedback.textContent,/Elige un uniforme/);
 p.ids.loadCsv.onclick();assert.equal(p.ids.replaceEnabled.checked,false);assert.equal(p.ids.replaceUnit.value,'');
});
test('asignar muestra el resultado junto al campo aunque el aviso general quede fuera de vista',()=>{
 const p=panel();p.reply({ok:true});p.ids['message-name'].textContent='';
 // Los botones se construyen dinámicamente en la fila.
 const row=p.ids.fields.children[0],button=row.children[0].children[1];button.onclick();p.reply({ok:false,message:'Selecciona un texto editable'});assert.match(p.ids['message-name'].textContent,/Selecciona un texto editable/);assert.equal(p.ids['message-name'].className,'notice error');
 button.onclick();p.reply({ok:true,state:{document:'nuevo.ai',bindings:{name:{count:1,label:'NOMBRE',widthMm:100,heightMm:30}}},message:'Selección asignada'});assert.match(p.ids['message-name'].textContent,/Vinculado correctamente/);assert.equal(p.ids['message-name'].className,'notice success');
});

test('pantalones tienen vínculos independientes y tallas numéricas con cero inicial aparecen en Pedidos',()=>{
 const p=panel();p.reply({ok:true});assert.equal(p.ids.sections.children.length,4);assert.equal(p.ids.optionalSections.children.length,3);
 p.ids.optionalSections.children[1].children[0].children[1].onclick();assert.match(p.requests.at(-1).code,/"assign","pantsLeft"/);p.reply({ok:true});
 p.ids.optionalSections.children[2].children[0].children[1].onclick();assert.match(p.requests.at(-1).code,/"assign","pantsRight"/);p.reply({ok:true});
 p.ids['nav-order'].onclick();p.reply({ok:true,orderSizes:['08','10']});p.ids.addPlayer.onclick();assert.deepEqual(p.ids['player-talla-0'].children.map(c=>c.value),['','08','10']);
});

test('interfaz compacta oculta confirmaciones rutinarias pero conserva errores y advertencias visibles',()=>{
 const p=panel();p.reply({ok:true,message:'Documento actualizado'});assert.equal(p.ids.feedback.hidden,true);
 assert.equal(p.ids['module-template'].hidden,false);
 const assign=p.ids.fields.children[0].children[0].children[1];assign.onclick();p.reply({ok:true,message:'Selección asignada'});assert.equal(p.ids.feedback.hidden,true);assert.equal(p.ids['message-name'].className,'notice success');assert.equal(p.ids['message-name'].textContent,'Correcto\nVinculado correctamente.');
 assign.onclick();p.reply({ok:false,message:'Selecciona un texto editable'});assert.equal(p.ids.feedback.hidden,false);assert.equal(p.ids['message-name'].className,'notice error');
 p.ids.validate.onclick();p.reply({ok:true,validation:{errors:[],warnings:['Revisa las mangas']},message:'Revisa las mangas'});assert.equal(p.ids.feedback.hidden,false);assert.equal(p.ids.feedback.className,'notice warning');
});

test('editar abre el modelo guardado y permite seleccionar, quitar y guardar piezas sin crear otra entrada',()=>{
 const p=panel();p.reply({ok:true});assert.equal(p.ids.saveModel.disabled,true);p.ids.modelLibrary.value='modelo-1.json';p.ids.editModel.onclick();assert.match(p.requests.at(-1).code,/"editModel","modelo-1.json"/);
 const draft={name:'Modelo infantil',sizes:[{size:'08',pieces:[{key:'PANTALON_IZQ',rotation:90,boundsPt:[0,100,200,0]}]}]};p.reply({ok:true,modelDraft:draft,modelDraftUpdating:true,draftLoaded:true});assert.equal(p.ids.modelEditor.open,true);assert.equal(p.ids.modelName.value,draft.name);assert.equal(p.ids.saveModel.textContent,'Guardar cambios y aplicarlos');assert.equal(p.ids.saveModel.disabled,false);
 const block=p.ids.modelDraft.children[0],pieceRow=block.children[1];pieceRow.children[0].onclick();assert.equal(p.ids.modelSize.value,'08');assert.equal(p.ids.modelKey.value,'PANTALON_IZQ');assert.equal(p.ids.modelRotation.value,'90');pieceRow.children[1].onclick();assert.match(p.requests.at(-1).code,/removeModelPiece/);assert.match(p.requests.at(-1).code,/08/);p.reply({ok:true,modelDraft:{name:draft.name,sizes:[{size:'08',pieces:[]}]},modelDraftUpdating:true});
 p.ids.modelName.value='Nombre actualizado';p.ids.saveModel.onclick();assert.match(p.requests.at(-1).code,/Nombre actualizado/);p.reply({ok:true,modelDraft:null,savedModelId:'modelo-1.json',models:[{id:'modelo-1.json',name:'Nombre actualizado',sizes:1}]});assert.equal(p.ids.modelLibrary.value,'modelo-1.json');assert.equal(p.ids.saveModel.disabled,true);
});
test('scaling registration displays pending and result messages beside the controls',()=>{
 const p=panel(),ids=p.ids;p.reply({ok:true});
 ids.unprotect.onclick();
 assert.match(ids.adaptationMessage.textContent,/Registrando/);
 p.reply({ok:true,state:{document:'Example.ai',bindings:{},fixedCount:1,scaledCount:3},message:'3 objetos registrados para escalar con la talla.'});
 assert.match(ids.adaptationMessage.textContent,/3 objetos registrados/);
 assert.match(ids.adaptationState.textContent,/1 con tamaño fijo · 3 registrados para escalar/);
 ids.clearAdaptation.onclick();
 assert.match(p.requests.at(-1).code,/"clearAdaptation"/);
 assert.match(ids.adaptationMessage.textContent,/Quitando reglas/);
 p.reply({ok:true,state:{document:'Example.ai',bindings:{},fixedCount:0,scaledCount:3},message:'Se quitó 1 regla de tamaño.'});
 assert.match(ids.adaptationMessage.textContent,/Se quitó 1 regla/);
 ids.clearAllAdaptation.onclick();
 assert.match(p.requests.at(-1).code,/"clearAllAdaptation"/);
 p.reply({ok:true,state:{document:'Example.ai',bindings:{},fixedCount:0,scaledCount:0},message:'Se quitaron 3 reglas de tamaño.'});
 assert.match(ids.adaptationState.textContent,/0 con tamaño fijo · 0 registrados para escalar/);
});

test('DTF captura, conserva medidas y genera con ajustes en milímetros',()=>{
 const p=panel();p.reply({ok:true});
 p.ids.dtfCapture.onclick();p.reply({ok:true,dtfDesigns:[{id:'a',label:'Escudo',widthMm:40,heightMm:80},{id:'b',label:'Logo',widthMm:30,heightMm:20}]});
 assert.equal(p.ids.dtfRows.children.length,2);
 const row=p.ids.dtfRows.children[0];
 const inputs=row.children.filter(n=>n.tagName==='label').slice(1).map(n=>n.children[0]);
 assert.equal(inputs.length,2);
 inputs[0].value='50';inputs[0].events.input();
 assert.match(row.children.at(-1).textContent,/100/);
 inputs[1].value='3';inputs[1].events.input();
 p.ids.dtfArrange.onclick();
 assert.match(p.requests.at(-1).code,/"id":"a","widthMm":50,"quantity":3/);
 assert.match(p.requests.at(-1).code,/"id":"b","widthMm":30,"quantity":1/);
 p.reply({ok:true,dtfArranged:true,message:'Distribuido'});
 p.ids.dtfExport.onclick();
 assert.match(p.requests.at(-1).code,/dtfExport/);
});

test('DTF keeps stale rows disabled when Illustrator does not confirm the new selection',()=>{
 const p=panel();p.reply({ok:true});
 p.ids.dtfCapture.onclick();
 p.reply({ok:true,dtfDesigns:[{id:'C1-D1',label:'Escudo',widthMm:40,heightMm:80}]});
 assert.equal(p.ids.dtfArrange.disabled,false);

 p.ids.dtfCapture.onclick();
 const unconfirmed=p.requests.at(-1);
 p.expire();
 assert.equal(p.ids.dtfCapture.disabled,false);
 assert.equal(p.ids.dtfArrange.disabled,true);
 assert.equal(p.ids.dtfRows.children.length,0);
 assert.match(p.ids.dtfMessage.textContent,/Vuelve a capturar/);

 p.ids.dtfCapture.onclick();
 p.reply({ok:true,dtfDesigns:[{id:'C3-D1',label:'Logo',widthMm:30,heightMm:20}]});
 unconfirmed.cb(JSON.stringify({ok:true,dtfDesigns:[{id:'C2-D1',label:'Escudo',widthMm:40,heightMm:80}]}));
 p.ids.dtfArrange.onclick();
 assert.match(p.requests.at(-1).code,/"id":"C3-D1"/);
});
