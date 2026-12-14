/* Distribución de mesas en el lienzo clásico, con límite conservador de 5500 mm. */
(function(root,factory){
    if(typeof module==='object'&&module.exports)module.exports=factory();
    else root.SFArtboards=factory();
}(typeof $!=='undefined'&&$.global?$.global:this,function(){
    function arrange(count,width,height){
        var limit=5500,gap=20,best=null,columns;
        if(typeof count!=='number'||count!==Math.floor(count)||count<1||count>100)throw new Error('Cantidad de mesas inválida (1 a 100).');
        if(typeof width!=='number'||typeof height!=='number'||!isFinite(width)||!isFinite(height)||width<=0||height<=0)throw new Error('Medidas de mesa inválidas.');
        for(columns=1;columns<=count;columns++){
            var rows=Math.ceil(count/columns),w=columns*width+(columns-1)*gap,h=rows*height+(rows-1)*gap;
            if(w>limit||h>limit)continue;
            var score=Math.max(w,h);
            if(!best||score<best.score||(score===best.score&&w*h<best.widthMm*best.heightMm))best={columns:columns,rows:rows,widthMm:w,heightMm:h,score:score};
        }
        if(!best){
            var error=new Error('Las '+count+' mesas de '+width+' × '+height+' mm no caben en un solo lienzo clásico. Ajusta el largo por tramo o reduce el pedido. No se reducirán los moldes.');
            error.code='ORDER_AREA_CAPACITY';
            throw error;
        }
        var rects=[],left=width/2-best.widthMm/2,top=height/2+best.heightMm/2;
        for(var i=0;i<count;i++){
            var x=left+(i%best.columns)*(width+gap),y=top-Math.floor(i/best.columns)*(height+gap);
            rects.push([x,y,x+width,y-height]);
        }
        return {schemaVersion:1,units:'mm',canvasLimitMm:limit,gapBetweenArtboardsMm:gap,columns:best.columns,rows:best.rows,rects:rects};
    }
    return {arrange:arrange};
}));
