/* Formato de pedido y lector JSON estricto para ExtendScript ES3. Nunca evalúa archivos. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory(require('./model'));else root.SFJob=factory(root.SFModel);}(typeof $!=='undefined'&&$.global?$.global:this,function(Model){
 function fail(){throw new Error('El archivo no contiene datos de pedido compatibles o están dañados.');}
 function fingerprint(text){var hash=0;for(var n=0;n<text.length;n++)hash=(hash*31+text.charCodeAt(n))|0;var value=(hash>>>0).toString(16);return ('00000000'+value).slice(-8);}
 function parse(text){
  if(typeof text!=='string'||text.length>200000)fail();var i=0;
  function space(){while(i<text.length&&/[\x20\t\r\n]/.test(text.charAt(i)))i++;}
  function string(){var out='';if(text.charAt(i++)!=='"')fail();while(i<text.length){var c=text.charAt(i++);if(c==='"')return out;if(c==='\\'){var e=text.charAt(i++),esc={'"':'"','\\':'\\','/':'/','b':'\b','f':'\f','n':'\n','r':'\r','t':'\t'};if(e==='u'){var hex=text.substr(i,4);if(!/^[0-9a-fA-F]{4}$/.test(hex))fail();out+=String.fromCharCode(parseInt(hex,16));i+=4;}else{if(!esc.hasOwnProperty(e))fail();out+=esc[e];}}else{if(c.charCodeAt(0)<32)fail();out+=c;}}fail();}
  function value(depth){
   if(depth>24)fail();space();var c=text.charAt(i),result,k;
   if(c==='"')return string();
   if(c==='{'){i++;result={};space();if(text.charAt(i)==='}'){i++;return result;}while(true){space();k=string();if(k==='__proto__'||k==='constructor'||k==='prototype'||k==='hasOwnProperty'||result.hasOwnProperty(k))fail();space();if(text.charAt(i++)!==':')fail();result[k]=value(depth+1);space();c=text.charAt(i++);if(c==='}')return result;if(c!==',')fail();}}
   if(c==='['){i++;result=[];space();if(text.charAt(i)===']'){i++;return result;}while(true){result.push(value(depth+1));space();c=text.charAt(i++);if(c===']')return result;if(c!==',')fail();}}
   var tokens=['true','false','null'],values=[true,false,null];for(var n=0;n<3;n++)if(text.substr(i,tokens[n].length)===tokens[n]){i+=tokens[n].length;return values[n];}
   var match=/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/.exec(text.slice(i));if(!match)fail();i+=match[0].length;result=Number(match[0]);if(!isFinite(result))fail();return result;
  }
  var result=value(0);space();if(i!==text.length)fail();return result;
 }
 function validate(job){
  if(!job||job.format!=='SUBLIFLOW_JOB'||(job.schemaVersion!==1&&job.schemaVersion!==2&&job.schemaVersion!==3)||job.registry!=='hombre-cuello-redondo-v1'||typeof job.registryFingerprint!=='string'||!/^[0-9a-f]{8}$/.test(job.registryFingerprint)||typeof job.csvText!=='string'||!job.csvText.length||job.csvText.length>50000)fail();
  var config=job.settings;if(!config||typeof config!=='object')fail();var clean={},keys=['widthMm','heightMm','marginMm','gapMm'];
  for(var i=0;i<keys.length;i++){var n=config[keys[i]];if(typeof n!=='number'||!isFinite(n)||n<0||n>5000||(i<2&&n===0))fail();clean[keys[i]]=n;}
  if(clean.marginMm*2>=clean.widthMm||clean.marginMm*2>=clean.heightMm||typeof config.mode!=='string'||!/^(fast|material|player|section)$/.test(config.mode)||typeof config.labelsEnabled!=='boolean'||(config.labelFontPt!==8&&config.labelFontPt!==10&&config.labelFontPt!==12))fail();
  clean.mode=config.mode;clean.labelsEnabled=config.labelsEnabled;clean.labelFontPt=config.labelFontPt;clean.replacement=null;
  if(config.replacement!==undefined&&config.replacement!==null&&typeof config.replacement!=='object')fail();
  if(config.replacement){var r=config.replacement;if(typeof r.row!=='number'||r.row<2||Math.floor(r.row)!==r.row||typeof r.unit!=='number'||r.unit<1||r.unit>30||Math.floor(r.unit)!==r.unit||typeof r.role!=='string'||!/^(all|front|back|sleeveLeft|sleeveRight|sleeves|strip|pantsLeft|pantsRight|pants)$/.test(r.role))fail();clean.replacement={row:r.row,unit:r.unit,role:r.role};}
  var registryData=null;if(job.registryData)registryData=Model.validate(job.registryData);
  var result={format:'SUBLIFLOW_JOB',schemaVersion:job.schemaVersion,registry:job.registry,registryFingerprint:job.registryFingerprint,csvText:job.csvText,csvName:typeof job.csvName==='string'?job.csvName.slice(0,200):'Pedido recuperado',settings:clean};if(registryData)result.registryData=registryData;
  if(job.schemaVersion===2||job.schemaVersion===3){
   var batch=job.batch;
   if(!batch||typeof batch.count!=='number'||Math.floor(batch.count)!==batch.count||batch.count<1||batch.count>30||
      typeof batch.index!=='number'||Math.floor(batch.index)!==batch.index||batch.index<0||batch.index>=batch.count)fail();
   result.batch={index:batch.index,count:batch.count};
  }
  return result;
 }
 return {parse:parse,validate:validate,fingerprint:fingerprint,decode:function(text){return validate(parse(text));}};
}));
