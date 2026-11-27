/* Modelos de contornos, independientes del arte y de las unidades de pantalla. ES3. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFModel=factory();}(typeof $!=='undefined'&&$.global?$.global:this,function(){
 var keys=['FRENTE','ESPALDA','MANGA_IZQ','MANGA_DER','TIRA','PANTALON_IZQ','PANTALON_DER'];
 function valid(model){
  function fail(){throw new Error('Modelo de moldes inválido. Revisa tallas, piezas y contornos cerrados.');}
  if(!model||model.schemaVersion!==1||typeof model.name!=='string'||!model.name.replace(/\s/g,'')||model.name.length>80||!model.sizes||model.sizes.length<1||model.sizes.length>30)fail();
  var sizes=[],seen={},strip=null,pants=null;
  for(var i=0;i<model.sizes.length;i++){
   var s=model.sizes[i],pieces=[],found={};if(typeof s.size!=='string'||!/^[-A-Z0-9_ .]{1,20}$/.test(s.size)||seen['$'+s.size]||!s.pieces||s.pieces.length>7)fail();seen['$'+s.size]=true;
   for(var j=0;j<s.pieces.length;j++){
    var p=s.pieces[j],allowed=false;for(var k=0;k<keys.length;k++)if(p.key===keys[k])allowed=true;
    if(!allowed||found[p.key]||p.copies!==1||typeof p.rotation!=='number'||p.rotation%90!==0||p.rotation<0||p.rotation>270||!p.nodes||p.nodes.length<3||p.nodes.length>500||!p.boundsPt||p.boundsPt.length!==4)fail();found[p.key]=true;
    var b=p.boundsPt;for(k=0;k<4;k++)if(typeof b[k]!=='number'||!isFinite(b[k])||Math.abs(b[k])>100000)fail();if(b[2]<=b[0]||b[1]<=b[3]||b[2]-b[0]>14000||b[1]-b[3]>14000)fail();
    var nodes=[];for(k=0;k<p.nodes.length;k++){var n=p.nodes[k],clean={smooth:!!n.smooth};for(var q=0;q<3;q++){var field=['anchor','left','right'][q],v=n[field];if(!v||v.length!==2||typeof v[0]!=='number'||typeof v[1]!=='number'||!isFinite(v[0])||!isFinite(v[1])||Math.abs(v[0])>100000||Math.abs(v[1])>100000)fail();clean[field]=[v[0],v[1]];}if(clean.anchor[0]<b[0]-.1||clean.anchor[0]>b[2]+.1||clean.anchor[1]>b[1]+.1||clean.anchor[1]<b[3]-.1)fail();nodes.push(clean);}
    pieces.push({key:p.key,copies:1,rotation:p.rotation,boundsPt:[b[0],b[1],b[2],b[3]],nodes:nodes});
   }
   for(j=0;j<4;j++)if(!found[keys[j]])throw new Error('Talla '+s.size+': falta el contorno '+keys[j]+'. Regístralo o quita la talla completa.');if(strip===null)strip=!!found.TIRA;else if(strip!==!!found.TIRA)throw new Error('Incluye la tira en todas las tallas o en ninguna.');
   if(!!found.PANTALON_IZQ!==!!found.PANTALON_DER)throw new Error('Talla '+s.size+': registra pantalón izquierdo y derecho.');
   if(pants===null)pants=!!found.PANTALON_IZQ;else if(pants!==!!found.PANTALON_IZQ)throw new Error('Incluye los dos pantalones en todas las tallas del modelo o en ninguna.');
   sizes.push({size:s.size,pieces:pieces});
  }
  return {schemaVersion:1,name:model.name,sizes:sizes};
 }
 return {validate:valid,keys:keys};
}));
