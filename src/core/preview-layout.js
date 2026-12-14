/* Plan de filas para vistas previas; agranda la mesa, nunca las piezas. Unidades mm. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFPreviewLayout=factory();}(typeof $!=='undefined'&&$.global?$.global:this,function(){
 function plan(pieces,width){
  width=width||1900;
  var left=30,right=30,header=90,bottom=25,gap=25,x=left,y=header,rowHeight=0,placements=[];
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
 function arrange(measurements,boardEngine){
  var widths=[1900,1800,2730,3600,5500],failure;
  for(var i=0;i<widths.length;i++){
   var plans=[],height=1200,width=widths[i];
   try{
    for(var j=0;j<measurements.length;j++){var next=plan(measurements[j],width);plans.push(next);height=Math.max(height,next.heightMm);}
    return {plans:plans,widthMm:width,heightMm:height,boards:boardEngine.arrange(plans.length,width,height)};
   }catch(e){if(!failure)failure=e;}
  }
  throw new Error('Las tallas seleccionadas no caben juntas en la vista previa. Elige menos tallas. '+failure.message);
 }
 return {plan:plan,arrange:arrange};
}));
