/* Preferencias de este equipo. No almacena jugadores ni estados de aprobación. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFPreferences=factory();}(this,function(){
 var key='subliflow.settings.v1';
 function defaults(){return {widthMm:1200,heightMm:1200,marginMm:10,gapMm:8,mode:'material',labelsEnabled:false,labelFontPt:8};}
 function normalize(value){
  if(!value||typeof value!=='object')return null;
  var result={},names=['widthMm','heightMm','marginMm','gapMm'];
  for(var i=0;i<names.length;i++){var name=names[i],n=value[name];if(typeof n!=='number'||!isFinite(n)||n<0||n>5000||(i<2&&n===0))return null;result[name]=n;}
  if(result.marginMm*2>=result.widthMm||result.marginMm*2>=result.heightMm)return null;
  if(['fast','material','player','section'].indexOf(value.mode)<0||typeof value.labelsEnabled!=='boolean'||[8,10,12].indexOf(value.labelFontPt)<0)return null;
  result.mode=value.mode;result.labelsEnabled=value.labelsEnabled;result.labelFontPt=value.labelFontPt;return result;
 }
 function read(storage){
  try{
   if(!storage)return {config:defaults(),status:'unavailable'};
   var raw=storage.getItem(key);if(raw===null)return {config:defaults(),status:'new'};
   var value=JSON.parse(raw),config=value&&value.schemaVersion===1?normalize(value.config):null;
   return config?{config:config,status:'restored'}:{config:defaults(),status:'invalid'};
  }catch(e){return {config:defaults(),status:e instanceof SyntaxError?'invalid':'unavailable'};}
 }
 function write(storage,value){
  var config=normalize(value);if(!config)return {ok:false,reason:'invalid'};
  try{if(!storage)return {ok:false,reason:'unavailable'};storage.setItem(key,JSON.stringify({schemaVersion:1,config:config}));return {ok:true};}catch(e){return {ok:false,reason:'unavailable'};}
 }
 return {read:read,write:write,defaults:defaults};
}));
