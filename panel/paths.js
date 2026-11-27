/* Conversión de la ruta CEP a ruta local; compatible con Chromium de CEP 7. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFPaths=factory();}(this,function(){
 function localPath(value){
  if(typeof value!=='string'||!value)throw new Error('CEP no informó la carpeta de la extensión.');
  var path=decodeURI(value).replace(/\\/g,'/');
  if(/^file:\/\//i.test(path)){
   path=path.replace(/^file:\/\//i,'');
   if(/^\/[A-Za-z]:\//.test(path))path=path.slice(1);
   else if(path.charAt(0)!=='/')path='//'+path;
  }
  if(!/^(?:[A-Za-z]:\/|\/)/.test(path))throw new Error('La ruta de la extensión no es absoluta.');
  return path.replace(/\/+$/,'');
 }
 return {localPath:localPath};
}));
