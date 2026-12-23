(function(){
 'use strict';
 var sections=[['front','Frente'],['back','Espalda'],['sleeveLeft','Manga izquierda'],['sleeveRight','Manga derecha'],['strip','Tira · opcional'],['pantsLeft','Pantalón izquierdo · opcional'],['pantsRight','Pantalón derecho · opcional']];
 var garmentLabel=[['garmentLogo','Logo de etiqueta integrada · opcional'],['garmentSize','Texto de talla desde la mesa · opcional']];
 var fields=[['name','Nombre del jugador'],['number','Número de espalda'],['pantsNumber','Número de pantalón · opcional']];
 var busy=false,reviewed=false,revision=0,requestId=0,activeRole=null,activeAction=null;
 var orderRows=[],orderSizes=[],orderName='Pedido manual',pendingAdd=false,hasModelDraft=false;
 var pieceNames={FRENTE:'Frente',ESPALDA:'Espalda',MANGA_IZQ:'Manga izquierda',MANGA_DER:'Manga derecha',TIRA:'Tira',PANTALON_IZQ:'Pantalón izquierdo',PANTALON_DER:'Pantalón derecho'};
 function el(id){return document.getElementById(id);}
 var modules=['models','template','label','preview','order','dtf','license'],licenseLocked=false,activeModule=null,activeHelp=null;
 function closeHelp(){if(activeHelp){activeHelp.hide();activeHelp=null;}}
 function bindHelp(){
  var buttons=document.querySelectorAll('.help-button');
  if(!buttons.length)return;
  Array.prototype.forEach.call(buttons,function(button){
   var anchor=button.parentNode,copy=el(button.getAttribute('aria-controls')),hovered=false;
   var help={button:button,copy:copy,pinned:false,hide:function(){
    help.pinned=false;copy.hidden=true;button.setAttribute('aria-expanded','false');
   }};
   function show(pin){
    if(!pin&&activeHelp&&activeHelp.pinned)return;
    if(activeHelp!==help){
     closeHelp();activeHelp=help;copy.hidden=false;button.setAttribute('aria-expanded','true');
    }
    help.pinned=pin;
   }
   button.addEventListener('mouseenter',function(){hovered=true;show(false);});
   anchor.addEventListener('mouseleave',function(){
    hovered=false;if(activeHelp===help&&!help.pinned&&document.activeElement!==button)closeHelp();
   });
   button.addEventListener('focus',function(){show(false);});
   button.addEventListener('blur',function(){if(activeHelp===help&&!help.pinned&&!hovered)closeHelp();});
   button.addEventListener('click',function(){if(help.pinned)closeHelp();else show(true);});
  });
  document.addEventListener('click',function(e){
   if(activeHelp&&!activeHelp.pinned&&!activeHelp.button.contains(e.target)&&!activeHelp.copy.contains(e.target))closeHelp();
  });
  document.addEventListener('keydown',function(e){
   if(activeHelp&&(e.key==='Escape'||e.keyCode===27)){
    if(document.activeElement===activeHelp.button)e.preventDefault();
    closeHelp();
   }
  },true);
 }
 var dtfDesigns=[],dtfArranged=false,dtfPreviousChallenge=null;
 var labelDesignTarget=null,labelFonts=[],labelMissingFont='',labelLayoutOriginal=false,labelLoading=true,labelStatusQueued=false;
 var labelInputs=['labelLayout','labelBackground','labelBackgroundColor','labelTextColor','labelFontFamily','labelFontStyle'];
 var labelPalettes=[];
 var license=window.SFLicenseUI&&window.SFLicense&&window.SFLicenseConfig?window.SFLicenseUI.create({document:document,window:window,license:window.SFLicense,config:window.SFLicenseConfig,showModule:function(){showModule('license');},onStatus:updateLicenseNavigation}):null;
 function notice(id,message,kind,title){var node=el(id);if(!message){node.textContent='';node.className='';return;}kind=kind||'info';node.className='notice '+kind;node.textContent=(title||{info:'Información',success:'Correcto',warning:'Atención',error:'Error'}[kind])+'\n'+message;}
 function feedback(message,kind,upsell){el('feedbackPlans').hidden=!upsell;kind=typeof kind==='boolean'?(kind?'error':'info'):kind;
  if(adaptationAction(activeAction)){notice('adaptationMessage',message,kind);el('feedback').hidden=activeModule==='template';if(activeModule!=='template')notice('feedback',message,kind);return;}
  if(labelAction(activeAction)){notice('labelDesignMessage',message,kind);el('feedback').hidden=activeModule==='label';if(activeModule!=='label')notice('feedback',message,kind);return;}
  var shortSuccess={useModel:'Modelo aplicado. Guarda tu AI para conservarlo.',saveModel:'Modelo guardado y aplicado.',captureModel:'Contorno registrado.'};if(kind==='success'&&shortSuccess[activeAction])message=shortSuccess[activeAction];notice('feedback',message,kind);
  var inlineVisible=activeRole&&activeModule===(activeRole==='garmentLogo'||activeRole==='garmentSize'?'label':'template');
  el('feedback').hidden=kind==='success'&&(inlineVisible||['status','modelStatus','orderStatus'].indexOf(activeAction)>=0);
  if(activeRole){var inline=kind==='success'&&activeAction==='assign'?'Vinculado correctamente.':kind==='success'&&activeAction==='clear'?'Vínculo retirado.':message;notice('message-'+activeRole,inline,kind);var node=el('message-'+activeRole);if(inlineVisible&&node.getBoundingClientRect&&node.scrollIntoView){var box=node.getBoundingClientRect();if(box.bottom>window.innerHeight||box.top<0)node.scrollIntoView(false);}}}
 function resultKind(result){if(!result.ok)return 'error';var checks=[result.preflight,result.validation,result.order,result.previewReport];for(var i=0;i<checks.length;i++)if(checks[i]&&checks[i].warnings&&checks[i].warnings.length)return 'warning';return 'success';}
 function quantity(n,one,many){return n+' '+(n===1?one:many);}
 function validHex(value){return /^#[0-9A-F]{6}$/i.test(value);}
 function colorByte(value){return ('0'+Math.round(value).toString(16)).slice(-2).toUpperCase();}
 function hsvToHex(hue,saturation,brightness){
  var sector=hue/60,index=Math.floor(sector)%6,fraction=sector%1;
  var low=brightness*(1-saturation),fall=brightness*(1-fraction*saturation),rise=brightness*(1-(1-fraction)*saturation);
  var rgb=[[brightness,rise,low],[fall,brightness,low],[low,brightness,rise],[low,fall,brightness],[rise,low,brightness],[brightness,low,fall]][index];
  return '#'+colorByte(rgb[0]*255)+colorByte(rgb[1]*255)+colorByte(rgb[2]*255);
 }
 function hexToHsv(value,previousHue){
  var r=parseInt(value.substr(1,2),16),g=parseInt(value.substr(3,2),16),b=parseInt(value.substr(5,2),16);
  var max=Math.max(r,g,b),delta=max-Math.min(r,g,b),hue=previousHue;
  if(delta){
   var sector=max===r?(g-b)/delta:max===g?2+(b-r)/delta:4+(r-g)/delta;
   hue=(sector*60+360)%360;
  }
  return {hue:hue,saturation:max?delta/max:0,brightness:max/255};
 }
 function updateLabelDraft(){notice('labelDesignMessage','');labelControls();}
 function renderLabelPalette(id){
  var input=el(id),presets=el(id+'-presets'),channels=el(id+'-channels');
  var palette={input:input,sample:el(id+'-sample'),plane:el(id+'-plane'),marker:el(id+'-marker'),hue:el(id+'-hue'),buttons:[],sliders:[]};
  var colors=[['Negro','#000000'],['Blanco','#FFFFFF'],['Gris','#808080'],['Rojo','#E53935'],['Naranja','#F38017'],['Amarillo','#F9C627'],['Verde','#209759'],['Azul','#275FC0']];
  colors.forEach(function(color,index){
   var button=document.createElement('button');button.id=id+'-preset-'+index;button.type='button';
   button.className='label-color-swatch';button.style.backgroundColor=color[1];
   button.title=color[0]+' '+color[1];button.setAttribute('aria-label',button.title);
   button.onclick=function(){if(!button.disabled){input.value=color[1];updateLabelDraft();}};
   presets.appendChild(button);palette.buttons.push({node:button,value:color[1]});
  });
  [['R','Rojo'],['V','Verde'],['A','Azul']].forEach(function(channel,index){
   var label=document.createElement('label'),slider=document.createElement('input');
   label.textContent=channel[0];slider.id=id+'-channel-'+index;slider.type='range';
   slider.min='0';slider.max='255';slider.step='1';slider.value='0';
   slider.setAttribute('aria-label',channel[1]);label.appendChild(slider);channels.appendChild(label);
   palette.sliders.push(slider);
  });
  function applyChannels(){
   if(input.disabled)return;
   input.value='#'+palette.sliders.map(function(slider){return colorByte(Number(slider.value));}).join('');
   updateLabelDraft();
  }
  function pickPlane(event){
   if(input.disabled)return;
   var bounds=palette.plane.getBoundingClientRect();
   if(!bounds.width||!bounds.height)return;
   var saturation=Math.max(0,Math.min(1,(event.clientX-bounds.left)/bounds.width));
   var brightness=1-Math.max(0,Math.min(1,(event.clientY-bounds.top)/bounds.height));
   input.value=hsvToHex(Number(palette.hue.value),saturation,brightness);
   updateLabelDraft();
  }
  function pickHue(){
   if(input.disabled)return;
   var current=validHex(input.value)?hexToHsv(input.value,0):{saturation:0,brightness:1};
   input.value=hsvToHex(Number(palette.hue.value),current.saturation,current.brightness);
   updateLabelDraft();
  }
  palette.plane.addEventListener('mousedown',function(event){if(event.button===0)pickPlane(event);});
  palette.plane.addEventListener('mousemove',function(event){if(event.buttons===1)pickPlane(event);});
  palette.hue.addEventListener('input',pickHue);palette.hue.addEventListener('change',pickHue);
  palette.sliders.forEach(function(slider){slider.addEventListener('input',applyChannels);slider.addEventListener('change',applyChannels);});
  labelPalettes.push(palette);
 }
 function labelOption(select,value,title){var option=document.createElement('option');option.value=value;option.textContent=title;select.appendChild(option);}
 function labelSelect(id,placeholder){var select=el(id);while(select.firstChild)select.removeChild(select.firstChild);labelOption(select,'',placeholder);return select;}
 function showLabelStyles(name){
  var style=labelSelect('labelFontStyle','Elige un estilo'),family=el('labelFontFamily').value;
  labelFonts.forEach(function(font){if(font.family===family)labelOption(style,font.name,font.style||font.name);});
  style.value=name||'';
 }
 function labelValues(){
  return {layout:el('labelLayout').value,background:el('labelBackground').value,backgroundColor:el('labelBackgroundColor').value.toUpperCase(),textColor:el('labelTextColor').value.toUpperCase(),font:el('labelFontStyle').value};
 }
 function labelIssue(design){
  if(labelLoading)return 'Consultando la plantilla…';
  if(!labelDesignTarget)return 'Abre la plantilla maestra en Illustrator y pulsa Actualizar.';
  if(labelMissingFont&&!design.font)return 'No está disponible '+labelMissingFont+'. Instala la fuente en este equipo y pulsa Actualizar, o elige una fuente instalada.';
  if(!labelFonts.length)return 'Illustrator no encontró fuentes disponibles. Instala una fuente y pulsa Actualizar.';
  if(!design.layout)return labelLayoutOriginal?'Se conserva el diseño original hasta que elijas una distribución y apliques.':'Elige una distribución.';
  if(!validHex(design.backgroundColor)||!validHex(design.textColor))return 'Usa colores HEX de seis dígitos, por ejemplo #FFFFFF.';
  if(!design.font)return 'Elige una familia y un estilo instalados.';
  return '';
 }
 function labelControls(){
  var design=labelValues(),issue=labelIssue(design),locked=busy||licenseLocked||labelLoading||!labelDesignTarget;
  labelInputs.forEach(function(id){el(id).disabled=locked;});
  el('labelBackgroundColor').setAttribute('aria-invalid',String(!validHex(design.backgroundColor)));
  el('labelTextColor').setAttribute('aria-invalid',String(!validHex(design.textColor)));
  el('labelFontFamily').disabled=locked||!labelFonts.length;
  el('labelFontStyle').disabled=locked||!el('labelFontFamily').value;
  el('labelBackgroundColor').disabled=locked||design.background==='transparent';
  labelPalettes.forEach(function(palette){
   var value=palette.input.value.toUpperCase(),valid=validHex(value),disabled=palette.input.disabled;
   if(valid){
    var hsv=hexToHsv(value,Number(palette.hue.value));
    palette.sample.style.backgroundColor=value;
    palette.hue.value=String(Math.round(hsv.hue)%360);
    palette.plane.style.backgroundColor='hsl('+hsv.hue+', 100%, 50%)';
    palette.marker.style.left=(hsv.saturation*100)+'%';
    palette.marker.style.top=((1-hsv.brightness)*100)+'%';
   }
   palette.hue.disabled=disabled;
   palette.plane.className='label-color-plane'+(disabled?' label-color-plane-disabled':'');
   palette.buttons.forEach(function(button){button.node.disabled=disabled;button.node.setAttribute('aria-pressed',String(value===button.value));});
   palette.sliders.forEach(function(slider,index){
    slider.disabled=disabled;
    if(valid)slider.value=String(parseInt(value.substr(1+index*2,2),16));
   });
  });
  el('applyLabelDesign').disabled=locked||!!issue;
  el('labelLivePreview').disabled=licenseLocked;
  el('labelDesignStatus').textContent=issue||'Los cambios del editor solo se guardan al aplicar.';
  ['labelSampleTalla','labelSampleSize'].forEach(function(id,index){
   var sample=el(id);
   sample.style.backgroundColor=design.background==='transparent'?'transparent':validHex(design.backgroundColor)?design.backgroundColor:'#FFFFFF';
   sample.style.color=validHex(design.textColor)?design.textColor:'#000000';
   sample.className='label-sample-content'+(design.layout===(index?'size':'talla')?' label-sample-selected':'');
  });
 }
 function receiveLabelDesign(result){
  labelLoading=false;
  labelDesignTarget=result.labelDesignEditable===true&&typeof result.labelDesignTarget==='string'&&result.labelDesignTarget?result.labelDesignTarget:null;
  if(result.labelFonts)labelFonts=result.labelFonts;
  var design=result.labelDesign||{},family=labelSelect('labelFontFamily','Elige una familia'),seen=[],selectedFamily='';
  labelFonts.forEach(function(font){
   if(seen.indexOf(font.family)<0){seen.push(font.family);labelOption(family,font.family,font.family);}
   if(font.name===design.font)selectedFamily=font.family;
  });
  family.value=selectedFamily;showLabelStyles(selectedFamily?design.font:'');
  labelMissingFont=selectedFamily?'':design.font||'';
  labelLayoutOriginal=design.layout==='legacy';
  el('labelLayout').value=design.layout==='talla'||design.layout==='size'?design.layout:'';
  el('labelBackground').value=design.background==='transparent'?'transparent':'solid';
  el('labelBackgroundColor').value=design.backgroundColor||'#FFFFFF';
  el('labelTextColor').value=design.textColor||'#000000';
 }
 function adaptationAction(action){return action==='protect'||action==='unprotect'||action==='clearAdaptation'||action==='clearAllAdaptation';}
 function labelAction(action){return action==='labelDesignStatus'||action==='applyLabelDesign';}
 function requestLabelStatus(){
  if(activeModule!=='label'||licenseLocked)return;
  labelLoading=true;labelDesignTarget=null;labelStatusQueued=true;
  finishControls();
 }
 function finishControls(){
  controls();
  if(!busy&&labelStatusQueued){
   labelStatusQueued=false;
   if(activeModule==='label'&&!licenseLocked)call('labelDesignStatus');
  }
 }
 function controls(){Array.prototype.forEach.call(document.querySelectorAll('button'),function(b){if(b.className==='help-button'||(b.id&&(b.id.indexOf('nav-')===0||b.id.indexOf('lic')===0)))return;if(b.disabled!==busy)b.disabled=busy;});Array.prototype.forEach.call(document.querySelectorAll('input,select'),function(b){b.disabled=busy&&b.className==='player-field';});el('saveModel').disabled=busy||!hasModelDraft;el('cancelModelEdit').disabled=busy||!hasModelDraft;el('generateOrder').disabled=busy||!reviewed||!el('confirmOrder').checked;el('generateOrder').textContent=busy&&activeAction==='generateOrder'?'Generando uniformes…':'Generar uniformes con diseño';el('reviewOrder').textContent=busy&&activeAction==='reviewOrder'?'Revisando datos…':'Revisar datos y distribución';el('preview').textContent=busy&&activeAction==='preview'?'Creando vista previa…':'Aplicar diseño y previsualizar';labelControls();featureControls();dtfControls();}
 function featureControls(){
  var f=license&&license.features?license.features():{materialSaving:true,customModels:true},mode=el('mode');
  el('modeMaterial').disabled=!f.materialSaving;if(!f.materialSaving&&mode.value==='material')mode.value='fast';
  ['newModel','captureModel','importModel','editModel'].forEach(function(id){if(!f.customModels){el(id).disabled=true;el(id).title='Disponible en los planes Individual y Taller';}else if(el(id).title)el(id).title='';});
  if(!f.customModels)el('saveModel').disabled=true;
 }
 function showModule(name){
  if(licenseLocked)name='license';
  modules.forEach(function(id){el('module-'+id).hidden=id!==name;el('nav-'+id).setAttribute('aria-pressed',id===name?'true':'false');});
  if(activeModule!==name){
   closeHelp();activeModule=name;if(name!=='label')labelStatusQueued=false;
   el('panel-content').scrollTop=0;
  }
 }
 function updateLicenseNavigation(st){
  controls();
  licenseLocked=st.state!=='valid'&&st.state!=='valid_offline';
  el('licenseRequired').hidden=!licenseLocked;
  el('freeTemplateActions').hidden=!licenseLocked;
  el('licenseRequiredMessage').textContent=st.state==='not_activated'?'Este equipo no está activado. Ingresa tu clave y pulsa Activar licencia.':'Revisa el estado de tu licencia para desbloquear las demás pestañas.';
  modules.forEach(function(id){el('nav-'+id).disabled=licenseLocked&&id!=='license';});
  if(licenseLocked)showModule('license');
 }
 function showModels(result){
  if(result.modelChanged){invalidate();el('replaceEnabled').checked=false;notice('csvErrors','Modelo cambiado. Comprueba las tallas de la lista.','warning','Revisa las tallas');}
  if(result.activeModel){receiveSizes(result.activeModel.sizes);el('activeModel').textContent=result.activeModel.name+' · '+result.activeModel.sizes.join(', ');var sizes=el('size'),previous=sizes.value;while(sizes.firstChild)sizes.removeChild(sizes.firstChild);var all=document.createElement('option');all.value='all';all.textContent='Comparar todas las tallas';sizes.appendChild(all);result.activeModel.sizes.forEach(function(size){var option=document.createElement('option');option.value=size;option.textContent=size;sizes.appendChild(option);});sizes.value=result.activeModel.sizes.indexOf(previous)>=0?previous:'all';}
  if(result.models){var library=el('modelLibrary'),chosen=library.value;while(library.firstChild)library.removeChild(library.firstChild);var placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Selecciona un modelo';library.appendChild(placeholder);result.models.forEach(function(model){var option=document.createElement('option');option.value=model.id;option.textContent=model.name+' · '+model.sizes+' tallas';library.appendChild(option);});library.value=result.savedModelId||chosen;}
  if(result.modelDraft!==undefined){
   var draft=result.modelDraft,node=el('modelDraft');hasModelDraft=!!draft;node.textContent=draft?(result.modelDraftUpdating?'Editando modelo guardado: ':'Modelo en preparación: ')+draft.name:'Sin modelo en preparación.';
   el('saveModel').textContent=result.modelDraftUpdating?'Guardar cambios y aplicarlos':'Guardar modelo y aplicarlo';
   if(draft){if(result.draftLoaded){el('modelName').value=draft.name;el('modelEditor').open=true;}
    draft.sizes.forEach(function(size){var block=document.createElement('div');block.className='model-size';var heading=document.createElement('div');heading.className='model-size-heading';var title=document.createElement('strong');title.textContent='Talla '+size.size;heading.appendChild(title);var removeSize=document.createElement('button');removeSize.className='link';removeSize.textContent='Quitar talla';removeSize.onclick=function(){call('removeModelSize','',{modelSize:size.size});};heading.appendChild(removeSize);block.appendChild(heading);
     size.pieces.forEach(function(piece){var row=document.createElement('div');row.className='model-piece-row';var choose=document.createElement('button');choose.className='model-piece';var b=piece.boundsPt,w=(b[2]-b[0])*25.4/72,h=(b[1]-b[3])*25.4/72;if(Math.abs(piece.rotation)%180===90){var tmp=w;w=h;h=tmp;}choose.textContent=(pieceNames[piece.key]||piece.key)+' · '+w.toFixed(1)+' × '+h.toFixed(1)+' mm';choose.title='Seleccionar para actualizar el contorno';choose.onclick=function(){el('modelSize').value=size.size;el('modelKey').value=piece.key;el('modelRotation').value=String(piece.rotation);feedback('Selecciona el nuevo contorno en Illustrator y pulsa Registrar / actualizar contorno.','info');};row.appendChild(choose);var remove=document.createElement('button');remove.className='remove-player';remove.textContent='×';remove.title='Quitar pieza del borrador';remove.setAttribute('aria-label','Quitar '+(pieceNames[piece.key]||piece.key)+' de talla '+size.size);remove.onclick=function(){call('removeModelPiece','',{modelSize:size.size,modelKey:piece.key});};row.appendChild(remove);block.appendChild(row);});node.appendChild(block);
    });
   }
  }
 }
 function invalidate(){revision++;el('batchControls').hidden=true;el('orderBatch').value='0';reviewed=false;el('confirmOrder').checked=false;el('orderSummary').textContent='Revisa de nuevo el pedido después de cambiar la configuración.';notice('preflight','La plantilla o la configuración han cambiado. Revisa el pedido antes de generar.','warning','Revisión pendiente');controls();}
 function showBatchPlan(summary){
  var select=el('orderBatch'),previous=Number(select.value)||0,batches=summary.batches||[];
  while(select.firstChild)select.removeChild(select.firstChild);
  el('batchControls').hidden=batches.length<2;
  if(batches.length<2)return false;
  for(var i=0;i<batches.length;i++){
   var batch=batches[i],option=document.createElement('option');
   option.value=String(i);
   option.textContent='Lote '+(i+1)+' · '+quantity(batch.uniforms,'uniforme','uniformes')+' · '+quantity(batch.pages,'mesa','mesas');
   select.appendChild(option);
  }
  select.value=String(Math.min(previous,batches.length-1));
  var total=0;for(var j=0;j<batches.length;j++)total+=batches[j].uniforms;
  el('orderSummary').textContent='Caben '+quantity(batches[0].uniforms,'uniforme','uniformes')+' del inicio del pedido en el primer archivo. '+total+' uniformes en '+batches.length+' lotes.';
  return true;
 }
 function settings(includeReplacement){var s={mode:el('mode').value,labelsEnabled:el('labelsEnabled').checked,labelFontPt:Number(el('labelFontPt').value),replacement:null};['widthMm','heightMm','marginMm','gapMm'].forEach(function(key){s[key]=window.SFMeasurements.parse(el(key).value);});if(includeReplacement!==false&&el('replaceEnabled').checked){var selected=el('replaceUnit').value.split(':');if(selected.length!==2||!Number(selected[0])||!Number(selected[1]))throw new Error('Elige un uniforme de la lista para la reposición.');s.replacement={row:Number(selected[0]),unit:Number(selected[1]),role:el('replaceRole').value};}return s;}
 function preferenceStorage(){try{return window.localStorage;}catch(e){return null;}}
 function applySettings(config){['widthMm','heightMm','marginMm','gapMm','mode','labelFontPt'].forEach(function(key){el(key).value=String(config[key]);});el('labelsEnabled').checked=config.labelsEnabled;el('replaceEnabled').checked=!!config.replacement;el('replaceUnit').value=config.replacement?config.replacement.row+':'+config.replacement.unit:'';el('replaceRole').value=config.replacement?config.replacement.role:'all';if(config.replacement)el('replacementPanel').open=true;}
 function rememberSettings(){
  var config;try{config=settings(false);}catch(e){el('preferencesStatus').textContent='Completa las medidas para recordar los cambios. Se conserva la configuración anterior.';return;}
  var saved=window.SFPreferences.write(preferenceStorage(),config);
  el('preferencesStatus').textContent=saved.ok?'Ajustes guardados automáticamente en este equipo.':saved.reason==='invalid'?'Revisa las medidas. Se conserva la última configuración válida.':'Los ajustes funcionan en esta sesión, pero no se pudieron guardar en este equipo.';
 }
 function receiveSizes(sizes){if(!sizes)return;if(orderSizes.join('|')!==sizes.join('|')){orderSizes=sizes.slice();if(orderRows.length)invalidate();renderPlayers();}}
 function rebuildUnits(){
  var units=el('replaceUnit'),previous=units.value,keep=false;while(units.firstChild)units.removeChild(units.firstChild);var placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Elige un uniforme de la lista';units.appendChild(placeholder);
  window.SFOrderDraft.identify(orderRows).forEach(function(row){if(!row.nombre||!row.numero||orderSizes.indexOf(row.talla)<0||!/^\d+$/.test(row.cantidad))return;for(var unit=1;unit<=Number(row.cantidad)&&unit<=30;unit++){var option=document.createElement('option');option.value=row.row+':'+unit;option.textContent=row.nombre+' · #'+row.numero+' · '+row.talla+' · unidad '+unit+'/'+row.cantidad;units.appendChild(option);if(option.value===previous)keep=true;}});units.value=keep?previous:'';
 }
 function draftChanged(){invalidate();el('replaceEnabled').checked=false;rebuildUnits();notice('csvErrors','','info');notice('orderWarnings','','info');el('csvName').textContent=orderName==='Pedido manual'?'Pedido manual · '+quantity(orderRows.length,'jugador','jugadores'):orderName+' · lista editable';}
 function rowKeyboard(input){input.addEventListener('focus',function(){keyboardInterest(true);if(input.select)input.select();});input.addEventListener('blur',function(){keyboardInterest(false);});input.addEventListener('keydown',function(e){e.stopPropagation();});input.addEventListener('keyup',function(e){e.stopPropagation();});}
 function renderPlayers(){
  var body=el('orderTable').getElementsByTagName('tbody')[0];while(body.firstChild)body.removeChild(body.firstChild);
  orderRows.forEach(function(row,index){var tr=document.createElement('tr');['nombre','numero','talla','cantidad'].forEach(function(key){var td=document.createElement('td'),input=document.createElement(key==='talla'?'select':'input');input.className='player-field';input.id='player-'+key+'-'+index;input.setAttribute('aria-label',({nombre:'Nombre',numero:'Número de espalda',talla:'Talla',cantidad:'Cantidad'}[key])+' · jugador '+(index+1));
   if(key==='talla'){var placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Talla';input.appendChild(placeholder);var choices=orderSizes.slice();if(row.talla&&choices.indexOf(String(row.talla))<0)choices.push(String(row.talla));choices.forEach(function(size){var option=document.createElement('option');option.value=size;option.textContent=size+(orderSizes.indexOf(size)<0?' · sin molde':'');input.appendChild(option);});}else{input.type='text';input.autocomplete='off';if(key==='cantidad')input.inputMode='numeric';rowKeyboard(input);}
   input.value=String(row[key]===undefined?'':row[key]);input.addEventListener(key==='talla'?'change':'input',function(){row[key]=input.value;draftChanged();});td.appendChild(input);tr.appendChild(td);
  });var td=document.createElement('td'),remove=document.createElement('button');remove.id='remove-player-'+index;remove.className='remove-player';remove.textContent='×';remove.setAttribute('aria-label','Eliminar jugador '+(index+1));remove.title='Eliminar jugador';remove.onclick=function(){if(busy)return;orderRows.splice(index,1);renderPlayers();draftChanged();};td.appendChild(remove);tr.appendChild(td);body.appendChild(tr);});rebuildUnits();controls();
 }
 function addPlayer(){if(orderRows.length>=100){feedback('La tabla admite hasta 100 filas.',true);return;}orderRows.push({nombre:'',numero:'',talla:'',cantidad:'1'});renderPlayers();draftChanged();var input=el('player-nombre-'+(orderRows.length-1));if(input.focus)input.focus();}
 function showOrder(order,fileName){
  if(order.editableRows!==null){orderRows=window.SFOrderDraft.identify(order.editableRows||order.rows);if(fileName){orderName=fileName;el('csvName').textContent=fileName;}renderPlayers();}
  notice('csvErrors',order.errors.map(function(e){return 'Fila '+e.row+': '+e.message;}).join('\n'),'error','Revisa la lista');
  notice('orderWarnings',order.warnings.map(function(e){return 'Fila '+e.row+': '+e.message;}).join('\n'),'warning','Advertencias de la lista');
 }
 function renderRows(container,items){items.forEach(function(item){
  var row=document.createElement('div');row.className='row';
  var top=document.createElement('div');top.className='row-top';
  var title=document.createElement('span');title.className='label';title.textContent=item[1];top.appendChild(title);
  var assign=document.createElement('button');assign.className='assign';assign.textContent='Asignar selección';assign.onclick=function(){call('assign',item[0]);};top.appendChild(assign);row.appendChild(top);
  var state=document.createElement('div');state.id='state-'+item[0];state.className='state';state.textContent='Sin asignar';if(item[0]==='garmentLogo'){state.setAttribute('role','status');state.textContent='Comprobando vínculo del logo…';}row.appendChild(state);
  var tools=document.createElement('div');tools.className='tools';
  [['Mostrar','select'],['Quitar vínculo','clear']].forEach(function(action){var b=document.createElement('button');b.textContent=action[0];b.onclick=function(){call(action[1],item[0]);};tools.appendChild(b);});row.appendChild(tools);el(container).appendChild(row);
  var message=document.createElement('div');message.id='message-'+item[0];message.setAttribute('role','status');row.appendChild(message);
 });}
 function updateGarmentLabel(status){
  if(!status)return;
  var node=el('state-garmentLogo');
  node.className='state'+(status.kind==='generated'?'':status.kind==='bound'?' bound':status.kind==='missing'?' pending':' duplicate');node.textContent=status.message;
  el('orderGarmentLabel').textContent=status.message;
 }
 function update(state){
  el('document').textContent=state.document||'Abre un archivo AI para comenzar';
  el('adaptationState').textContent=(state.fixedCount||0)+' con tamaño fijo · '+(state.scaledCount||0)+' registrados para escalar';
  sections.concat(fields,garmentLabel).forEach(function(item){el('message-'+item[0]).textContent='';el('message-'+item[0]).className='';var b=state.bindings&&state.bindings[item[0]],node=el('state-'+item[0]);node.className='state '+(!b||!b.count?'pending':b.count===1?'bound':'duplicate');node.textContent=!b||!b.count?'Sin asignar':(b.count>1?'Vínculo duplicado. Reasigna.':'Asignado · '+b.widthMm+' × '+b.heightMm+' mm');node.title=b&&b.count===1?b.label||'':'';});
  updateGarmentLabel(state.garmentLabel);
 }
 function call(action,role,modelSelection){
  if(busy)return;if(license&&!license.allow(action)){activeAction=null;activeRole=null;feedback(license.blocked(),'warning');return;}
  var upsell=license&&license.featureBlock?license.featureBlock(action,{mode:el('mode').value}):'';if(upsell){activeAction=null;activeRole=null;feedback(upsell,'warning',true);return;}activeAction=action;activeRole=action==='assign'||action==='clear'||action==='select'||action==='importLogo'?role:null;var bridge=window.__adobe_cep__;
  if(action==='labelDesignStatus')notice('labelDesignMessage','');
  if(!bridge){labelLoading=false;feedback('Abre este panel desde Ventana > Extensiones en Illustrator.',true);controls();return;}
  var extensionRoot;try{extensionRoot=window.SFPaths.localPath(bridge.getSystemPath('extension'));}catch(e){labelLoading=false;feedback('No se pudo localizar la extensión: '+e.message,true);controls();return;}
  var config=null;try{if(action==='dtfArrange'){config=dtfSettings();if(!config)return;}if(action==='applyLabelDesign'){var design=labelValues();if(labelIssue(design))return;config={labelDesign:design,labelDesignTarget:labelDesignTarget};}if(action==='reviewOrder'||action==='generateOrder'){config=settings();config.orderText=window.SFOrderDraft.serialize(orderRows);config.orderName=orderName;if(action==='generateOrder')config.batchIndex=Number(el('orderBatch').value)||0;}if(action==='newModel'||action==='captureModel'||action==='saveModel'||action==='removeModelSize'||action==='removeModelPiece')config={modelName:el('modelName').value,modelSize:el('modelSize').value,modelKey:el('modelKey').value,modelRotation:el('modelRotation').value};if(modelSelection)for(var key in modelSelection)if(modelSelection.hasOwnProperty(key))config[key]=modelSelection[key];}catch(e){feedback(e.message,true);return;}
  if(action==='dtfCapture'){dtfDesigns=[];renderDtf();}
  if(action==='dtfArrange'&&license){
   if(!license.limited()){
    config.authorization=license.dtfLease();
    toHost('');
    return;
   }
   busy=true;controls();notice('dtfMessage','Comprobando el cupo de la mesa DTF…','info');
   var preparation=++requestId;
   var wait=setTimeout(function(){prepared(null);},20000);
   try{bridge.evalScript('SFPanel.dispatch("dtfPrepare","",null,'+JSON.stringify({previous:dtfPreviousChallenge})+')',prepared);}
   catch(e){prepared(null);}
   return;
  }
  if(action==='generateOrder'&&license&&license.limited()){
   busy=true;controls();feedback('Comprobando tus generaciones gratis de hoy…',false);
   license.consume(function(quota){
    if(!quota.ok){busy=false;finishControls();feedback(quota.message,'warning',true);return;}
    toHost(quota.requestId||'');
   });
   return;
  }
  toHost('');
  function prepared(raw){
   if(preparation!==requestId)return;
   requestId++;clearTimeout(wait);
   var result=null;
   try{result=JSON.parse(raw);}catch(ignored){}
   if(!result||!result.ok||typeof result.challenge!=='string'){
    busy=false;finishControls();
    notice('dtfMessage',result&&result.message||'Illustrator no confirmó la selección DTF. Vuelve a capturar los diseños.','error');
    return;
   }
   license.consume(function(quota){
    if(!quota.ok){
     if(quota.code==='request_refunded')dtfPreviousChallenge=result.challenge;
     busy=false;finishControls();notice('dtfMessage',quota.message,'error');return;
    }
    dtfPreviousChallenge=result.challenge;
    config.authorization=quota.permit||null;
    toHost(quota.unlimited?'':quota.requestId);
   },'generate_dtf',result.challenge);
  }
  function toHost(refundId){
  if(action==='saveModel'||action==='useModel'||action==='defaultModel'||action==='importModel')invalidate();
  if(action==='loadCsv'||action==='restoreJob'||action==='open'||action==='assign'||action==='clear'||action==='preview'||adaptationAction(action))invalidate();
  if(action==='reviewOrder'){reviewed=false;el('batchControls').hidden=true;el('orderSummary').textContent='';notice('preflight','Comprobando datos, recursos y distribución…','info','Revisión en curso');feedback('Revisando datos y distribución, sin generar uniformes.',false);}
  if(action==='loadCsv'){el('replaceEnabled').checked=false;el('replaceUnit').value='';}
  if(action==='generateOrder'){reviewed=false;el('confirmOrder').checked=false;notice('preflight','Adaptando las piezas y comprobando textos y etiquetas. Espera a que Illustrator termine.','info','Generación en curso');feedback('Generando las piezas con el diseño. Espera a que Illustrator termine; el proceso puede tardar varios minutos.',false);}
  if(adaptationAction(action))feedback(action==='clearAdaptation'||action==='clearAllAdaptation'?'Quitando reglas de tamaño de la plantilla…':'Registrando la regla de tamaño en la plantilla…','info');
  if(action==='applyLabelDesign')feedback('Aplicando el diseño a la plantilla…','info');
  busy=true;controls();var token=++requestId,startRevision=revision;
  var shortRequest=action==='status'||action==='validate'||action==='select'||action==='reviewOrder'||action==='orderStatus'||action==='labelDesignStatus';
  var timer=setTimeout(function(){
   if(token!==requestId)return;
   if(action==='dtfCapture'){requestId++;busy=false;notice('dtfMessage','Illustrator no confirmó la selección. Vuelve a capturar los diseños.','error');finishControls();return;}
   if(shortRequest){requestId++;busy=false;if(labelAction(action))labelLoading=false;else reviewed=false;feedback('Illustrator no respondió. Los campos siguen editables. Cierra cualquier diálogo abierto y pulsa Actualizar para reconectar.',true);finishControls();}
   else if(action==='applyLabelDesign')feedback('Illustrator sigue aplicando la etiqueta. Espera a que termine antes de enviar otra operación.','info');
   else feedback(action==='save'||action==='open'||action==='loadCsv'||action==='restoreJob'||action==='importLogo'?'Completa o cancela el diálogo de archivos en Illustrator para continuar.':'Illustrator sigue procesando. Puedes editar las medidas, pero espera a que termine antes de enviar otra operación.',false);
  },20000);
  try{bridge.evalScript('SFPanel.dispatch('+JSON.stringify(action)+','+JSON.stringify(role||'')+','+JSON.stringify(extensionRoot)+','+JSON.stringify(config)+')',function(raw){
   if(token!==requestId)return;
   clearTimeout(timer);busy=false;
   if(refundId&&!generatedOk(raw,action))license.refund(refundId,null,action==='dtfArrange');
   if(action==='dtfCapture'||action==='dtfArrange'||action==='dtfExport'){
    try{
     var dr=JSON.parse(raw);
     if(action==='dtfCapture'&&dr.ok){dtfDesigns=dr.dtfDesigns||[];dtfArranged=false;renderDtf();}
     if(action==='dtfArrange'&&dr.dtfArranged===true)dtfArranged=true;
     notice('dtfMessage',dr.message||(dr.ok?'Operación completada.':'No se pudo completar la operación.'),dr.ok?'success':'error');
    }catch(de){notice('dtfMessage','No se pudo confirmar la operación en Illustrator.','error');}
    finishControls();return;
   }
   if(labelAction(action)){
    labelLoading=labelStatusQueued;
    try{
     var labelResult=JSON.parse(raw);
     if(!labelStatusQueued&&labelResult.state)update(labelResult.state);
     if(!labelStatusQueued&&labelResult.garmentLabel)updateGarmentLabel(labelResult.garmentLabel);
     if(labelResult.ok){
      if(!labelStatusQueued)receiveLabelDesign(labelResult);
      if(action==='applyLabelDesign'){
       if(labelResult.changed===true)invalidate();
       feedback(labelResult.changed===true?'Diseño aplicado a la plantilla. Guarda el archivo AI para conservarlo.':'No se realizaron cambios en el diseño.','success');
      }
     }else{
      if(labelResult.labelDesignEditable===false)labelDesignTarget=null;
      feedback(labelResult.message||(action==='labelDesignStatus'?'No se pudo consultar la etiqueta. Pulsa Actualizar.':'No se pudo aplicar la etiqueta. Revisa los ajustes y vuelve a intentarlo.'),true);
     }
    }catch(e){if(action==='applyLabelDesign'){labelDesignTarget=null;invalidate();}feedback('No se pudo confirmar la operación de etiqueta en Illustrator. Pulsa Actualizar para reintentar.',true);}
    finishControls();return;
   }
   try{var inspection=JSON.parse(raw);if(action==='reviewOrder'&&startRevision!==revision)notice('preflight','Los valores cambiaron durante la revisión. Vuelve a revisar.','warning','Revisión pendiente');else if(inspection.preflight){var issues=inspection.preflight;notice('preflight',issues.errors.concat(issues.warnings).join('\n')||'Datos, recursos y distribución correctos.',issues.errors.length?'error':issues.warnings.length?'warning':'success',issues.errors.length?'Corrige estos problemas':issues.warnings.length?'Revisión con advertencias':'Revisión correcta');}else if(action==='reviewOrder'&&!inspection.ok)notice('preflight',inspection.message||'No se pudo completar la revisión.','error','Revisión incompleta');else if(action==='generateOrder'){if(inspection.generated)notice('preflight',startRevision===revision?'Revisa el resultado en Illustrator y guárdalo desde Archivo > Guardar como.':'El resultado usa los ajustes anteriores. Vuelve a revisar para generar con los nuevos valores.',startRevision===revision?'success':'warning',startRevision===revision?'Pedido generado':'Ajustes cambiados');else if(!inspection.ok)notice('preflight',inspection.message||'No se pudo completar la generación.','error','Generación incompleta');}}catch(ignored){}
   try{var result=JSON.parse(raw);showModels(result);receiveSizes(result.orderSizes);if(pendingAdd&&action==='orderStatus'){pendingAdd=false;if(result.ok)addPlayer();}if(result.state)update(result.state);if(result.garmentLabel)updateGarmentLabel(result.garmentLabel);if(action==='importLogo'&&result.ok)invalidate();if(result.order&&!(action==='reviewOrder'&&startRevision!==revision))showOrder(result.order,result.csvName);if(result.settings){if(result.settings.replacement&&result.order){var originalRows=result.order.editableRows||result.order.rows,normalized=window.SFOrderDraft.identify(originalRows);for(var ri=0;ri<originalRows.length;ri++)if(originalRows[ri].row===result.settings.replacement.row){result.settings.replacement.row=normalized[ri].row;break;}}applySettings(result.settings);rememberSettings();showModule('order');}if(result.reviewed&&startRevision===revision){reviewed=true;if(!showBatchPlan(result.summary))el('orderSummary').textContent=(result.summary.replacement?'Reposición · ':'')+quantity(result.summary.uniforms,'uniforme','uniformes')+' · '+quantity(result.summary.pieces,'pieza','piezas')+' · '+quantity(result.summary.pages,'mesa','mesas')+' en un archivo.';}if(result.generated)el('returnFromOrder').hidden=false;if(action==='return'&&result.ok)el('returnFromOrder').hidden=true;if(result.generated&&startRevision!==revision)feedback('El pedido se generó con los valores anteriores y sigue abierto. Puedes guardarlo desde Archivo > Guardar como, o volver a la plantilla y generar con los nuevos valores.',true);else if(result.reviewed&&startRevision!==revision)feedback('Cambiaste los valores mientras se revisaba. Pulsa Revisar pedido otra vez.',true);else if(result.message)feedback(result.message,action==='return'&&result.saveConfirmed===false?'warning':resultKind(result));else if(!result.ok)feedback('No se pudo completar la operación.',true);}catch(e){reviewed=false;feedback('No se pudo conectar con el panel de Illustrator. Pulsa Actualizar para reintentar.',true);}finishControls();
  });}catch(e){clearTimeout(timer);requestId++;busy=false;if(labelAction(action))labelLoading=false;else reviewed=false;if(refundId)license.refund(refundId,null,action==='dtfArrange');feedback('La conexión con Illustrator falló: '+e.message+'. Pulsa Actualizar para reintentar.',true);finishControls();}
  }
 }
 function dtfNumber(v){return String(v).trim()===''?NaN:Number(String(v).replace(',','.'));}
 function dtfSettings(){
  var w=dtfNumber(el('dtfWidth').value),h=dtfNumber(el('dtfHeight').value);
  var m=dtfNumber(el('dtfMargin').value),g=dtfNumber(el('dtfGap').value),designs=[];
  if(!isFinite(w)||!isFinite(h)||!isFinite(m)||!isFinite(g)||w<=0||h<=0||m<0||g<0||w<=2*m||h<=2*m)return null;
  for(var i=0;i<dtfDesigns.length;i++){
   var d=dtfDesigns[i],width=dtfNumber(d.editWidth.value),q=dtfNumber(d.quantity.value);
   if(!isFinite(width)||width<=0||!isFinite(q)||q<1||q%1!==0)return null;
   designs.push({id:d.id,widthMm:width,quantity:q});
  }
  return designs.length?{widthMm:w,heightMm:h,marginMm:m,gapMm:g,designs:designs}:null;
 }
 function dtfControls(){
  ['dtfWidth','dtfHeight','dtfMargin','dtfGap'].forEach(function(id){el(id).disabled=busy||licenseLocked;});
  dtfDesigns.forEach(function(d){d.editWidth.disabled=d.quantity.disabled=busy||licenseLocked;});
  el('dtfCapture').disabled=busy||licenseLocked;
  el('dtfArrange').disabled=busy||licenseLocked||!dtfSettings();
  el('dtfExport').disabled=busy||licenseLocked||!dtfArranged;
 }
 function renderDtf(){
  var rows=el('dtfRows');while(rows.firstChild)rows.removeChild(rows.firstChild);
  dtfDesigns.forEach(function(d){
   var row=document.createElement('div'),label=document.createElement('label');
   row.className='dtf-row';label.textContent=d.label;row.appendChild(label);
   var wl=document.createElement('label'),ql=document.createElement('label');
   wl.textContent='Ancho (mm)';ql.textContent='Cantidad';
   var width=document.createElement('input'),qty=document.createElement('input'),height=document.createElement('span');
   width.type='number';width.min='0.01';width.step='any';width.value=String(d.widthMm);
   qty.type='number';qty.min='1';qty.step='1';qty.value='1';d.editWidth=width;d.quantity=qty;
   wl.appendChild(width);ql.appendChild(qty);row.appendChild(wl);row.appendChild(ql);row.appendChild(height);
   function changed(){
    var h=dtfNumber(width.value)*Number(d.heightMm)/Number(d.widthMm);
    height.textContent='Alto proporcional: '+(isFinite(h)&&h>0?String(Math.round(h*100)/100):'—')+' mm';
   }
   function edited(){dtfArranged=false;changed();dtfControls();}
   width.addEventListener('input',edited);qty.addEventListener('input',edited);rows.appendChild(row);changed();
  });
 }
 ['dtfWidth','dtfHeight','dtfMargin','dtfGap'].forEach(function(id){el(id).addEventListener('input',function(){dtfArranged=false;dtfControls();});});
 el('dtfCapture').onclick=function(){call('dtfCapture');};
 el('dtfArrange').onclick=function(){if(dtfSettings())call('dtfArrange');};
 el('dtfExport').onclick=function(){if(dtfArranged)call('dtfExport');};
 function generatedOk(raw,action){try{var r=JSON.parse(raw);return action==='dtfArrange'?r.dtfArranged===true:r.generated===true;}catch(e){return false;}}
 renderRows('sections',sections.slice(0,4));renderRows('optionalSections',sections.slice(4));renderRows('fields',fields);renderRows('garmentLabel',garmentLabel);
 modules.forEach(function(id){el('nav-'+id).onclick=function(){
  if(license)license.refresh();
  if(licenseLocked&&id!=='license')return;
  showModule(id);
  if(id==='models'||id==='preview')call('modelStatus');if(id==='order')call('orderStatus');if(id==='label')requestLabelStatus();
 };});
 if(license&&window.addEventListener)window.addEventListener('focus',function(){license.refresh();});
 bindHelp();
 showModule('template');
 ['newModel','captureModel','saveModel','cancelModelEdit','importModel','exportModel','defaultModel'].forEach(function(id){el(id).onclick=function(){call(id);};});el('useModel').onclick=function(){call('useModel',el('modelLibrary').value);};el('editModel').onclick=function(){call('editModel',el('modelLibrary').value);};
 el('refresh').onclick=function(){if(!busy&&activeModule==='label'){labelLoading=true;labelDesignTarget=null;labelStatusQueued=true;}call('status');};
 el('labelLivePreview').onclick=function(){el('nav-preview').onclick();};
 el('applyLabelDesign').onclick=function(){call('applyLabelDesign');};
 ['labelBackgroundColor','labelTextColor'].forEach(renderLabelPalette);
 labelInputs.forEach(function(id){
  var input=el(id);
  input.addEventListener('input',updateLabelDraft);
  input.addEventListener('change',function(){
   if(id==='labelFontFamily')showLabelStyles('');
   if(id==='labelBackground'&&input.value==='transparent'&&!validHex(el('labelBackgroundColor').value))el('labelBackgroundColor').value='#FFFFFF';
   updateLabelDraft();
  });
 });
 el('importLogo').onclick=function(){call('importLogo','garmentLogo');};
 el('feedbackPlans').onclick=function(){if(license)license.openPlans();};
 ['validate','save','open'].forEach(function(id){el(id).onclick=el('free-'+id).onclick=function(){call(id);};});
 ['protect','unprotect','clearAdaptation','clearAllAdaptation'].forEach(function(id){el(id).onclick=function(){call(id);};});
 el('preview').onclick=function(){call('preview',el('size').value);};el('return').onclick=function(){call('return');};
 el('addPlayer').onclick=function(){if(busy)return;if(!orderSizes.length){pendingAdd=true;call('orderStatus');}else addPlayer();};
 el('loadCsv').onclick=function(){call('loadCsv');};el('reviewOrder').onclick=function(){call('reviewOrder');};
 el('restoreJob').onclick=function(){call('restoreJob');};
 el('returnFromOrder').onclick=function(){call('return');};
 el('generateOrder').onclick=function(){if(reviewed&&el('confirmOrder').checked)call('generateOrder');};
 ['widthMm','heightMm','marginMm','gapMm','mode','labelsEnabled','labelFontPt'].forEach(function(id){var changed=function(){invalidate();rememberSettings();};el(id).addEventListener('input',changed);el(id).addEventListener('change',changed);});el('confirmOrder').onchange=controls;
 ['replaceEnabled','replaceUnit','replaceRole'].forEach(function(id){el(id).addEventListener('change',invalidate);});
 el('resetSettings').onclick=function(){applySettings(window.SFPreferences.defaults());invalidate();rememberSettings();};
 var preferences=window.SFPreferences.read(preferenceStorage());applySettings(preferences.config);
 el('preferencesStatus').textContent=preferences.status==='restored'?'Se recuperaron los últimos ajustes de este equipo.':preferences.status==='unavailable'?'Los ajustes funcionan en esta sesión, pero el almacenamiento local no está disponible.':preferences.status==='invalid'?'No se pudieron recuperar los ajustes anteriores. Se usan los valores iniciales.':'Los ajustes se recordarán automáticamente en este equipo.';
 function keyboardInterest(active){var bridge=window.__adobe_cep__;if(!bridge||!bridge.registerKeyEventsInterest)return;try{var keys=[];if(active){for(var code=8;code<=222;code++)keys.push({keyCode:code});}bridge.registerKeyEventsInterest(active?JSON.stringify(keys):'');}catch(e){}}
 ['widthMm','heightMm','marginMm','gapMm','modelName','modelSize','labelBackgroundColor','labelTextColor','licKey','licLabel'].forEach(function(id){var input=el(id);input.addEventListener('focus',function(){keyboardInterest(true);input.select();});input.addEventListener('blur',function(){keyboardInterest(false);});input.addEventListener('keydown',function(e){e.stopPropagation();});input.addEventListener('keyup',function(e){e.stopPropagation();});});
 controls();
 call('status');
}());
