(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFMeasurements=factory();}(this,function(){
 function parse(value){
  var text=String(value).replace(/^\s+|\s+$/g,'');
  if(!/^(?:\d+(?:[.,]\d+)?|[.,]\d+)$/.test(text))throw new Error('Escribe la medida en mm, sin separador de miles. Ejemplo: 1200 o 8,5.');
  var number=Number(text.replace(',','.'));if(!isFinite(number))throw new Error('La medida es demasiado grande.');return number;
 }
 return {parse:parse};
}));
