/* Plan de prueba: moldes sin arte, cantidades explícitas, sin modificar geometría. */
(function(root,factory){
    if(typeof module==='object'&&module.exports)module.exports=factory(require('./compat'),require('./csv'),require('./layout'),require('./artboards'));
    else root.SFOrder=factory(root.SFCompat,root.SFCsv,root.SFLayout,root.SFArtboards);
}(typeof $ !== "undefined" && $.global ? $.global : this,function(C,CSV,Layout,Artboards){
    function plan(text,registry,config){
        if(!registry||registry.schemaVersion!==1||!registry.sizes)throw new Error('Registro de moldes incompatible.');
        var sizes=C.map(registry.sizes,function(s){return s.size;}),order=CSV.readOrder(text,sizes);
        if(!order.valid)throw new Error(C.map(order.errors,function(e){return 'Fila '+e.row+': '+e.message;}).join('\n'));
        if(order.uniforms>10)throw new Error('Esta prueba admite hasta 10 uniformes por ejecución.');
        if(config.widthMm>5000||config.heightMm>5000)throw new Error('La prueba limita cada área a 5000 mm.');
        var pieces=[],strokeMm=4*25.4/72;
        C.each(order.rows,function(row){
            if(/[\r\n]/.test(row.nombre+row.numero))throw new Error('Fila '+row.row+': esta prueba requiere nombres y dorsales de una sola línea.');
            var size=registry.sizes[C.indexOf(sizes,row.talla)];
            for(var unit=0;unit<row.cantidad;unit++)C.each(size.pieces,function(p){
                var b=p.boundsPt,w=(b[2]-b[0])*25.4/72,h=(b[1]-b[3])*25.4/72;
                if(Math.abs(p.rotation)%180===90){var tmp=w;w=h;h=tmp;}
                for(var copy=0;copy<p.copies;copy++)pieces.push({
                    id:'R'+row.row+'-U'+(unit+1)+'-'+p.key+'-'+(copy+1),
                    row:row.row,unit:unit+1,copy:copy+1,nombre:row.nombre,numero:row.numero,talla:row.talla,
                    key:p.key,template:p,widthMm:w+strokeMm,heightMm:h+strokeMm,allowRotation:false
                });
            });
        });
        var layout=Layout.pack(pieces,config);
        var artboards=Artboards.arrange(layout.pageCount,config.widthMm,config.heightMm);
        return {schemaVersion:1,status:'PRUEBA DE CONTORNOS - NO PRODUCCION',order:order,pieces:pieces,layout:layout,artboards:artboards};
    }
    return {plan:plan};
}));
