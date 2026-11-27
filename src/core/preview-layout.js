/* Plan de filas para vistas previas; agranda la mesa, nunca las piezas. Unidades mm. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFPreviewLayout=factory();}(typeof $!=='undefined'&&$.global?$.global:this,function(){
 function plan(pieces){
  var width=1900,left=30,right=30,header=90,bottom=25,gap=25,x=left,y=header,rowHeight=0,placements=[];
  for(var i=0;i<pieces.length;i++){
   var p=pieces[i],w=p.widthMm,h=p.heightMm;
   if(typeof w!=='number'||typeof h!=='number'||!isFinite(w)||!isFinite(h)||w<=0||h<=0)throw new Error('Medidas inválidas de la pieza '+p.role);
   if(w>width-left-right)throw new Error('La pieza '+p.role+' supera el ancho disponible de vista previa.');
   if(x+w>width-right+0.000001){x=left;y+=rowHeight+gap;rowHeight=0;}
   placements.push({role:p.role,xMm:x,yMm:y,widthMm:w,heightMm:h});
   x+=w+gap;rowHeight=Math.max(rowHeight,h);
  }
  return {widthMm:width,heightMm:Math.max(1200,Math.ceil((y+rowHeight+bottom)/10)*10),placements:placements};
 }
 return {plan:plan};
}));
