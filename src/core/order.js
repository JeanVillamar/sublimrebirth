/* Plan de prueba: moldes sin arte, cantidades explícitas, sin modificar geometría. */
(function(root,factory){
    if(typeof module==='object'&&module.exports)module.exports=factory(require('./compat'),require('./csv'),require('./layout'),require('./artboards'));
    else root.SFOrder=factory(root.SFCompat,root.SFCsv,root.SFLayout,root.SFArtboards);
}(typeof $ !== "undefined" && $.global ? $.global : this,function(C,CSV,Layout,Artboards){
    function labelText(piece){
        var section,key=String(piece.key);
        if(key==='FRENTE')section='Frente';
        else if(key==='ESPALDA')section='Espalda';
        else if(key==='TIRA')section='Tira';
        else if(key==='PANTALON_IZQ')section='Pantalón izquierdo';
        else if(key==='PANTALON_DER')section='Pantalón derecho';
        else if(key==='MANGA_IZQ'||(key==='MANGA'&&piece.copy===1))section='Manga izquierda';
        else section='Manga derecha';
        return piece.nombre+' | #'+piece.numero+' | Talla '+piece.talla+'\n'+section+' | '+piece.id;
    }
    function plan(text,registry,config){
        if(!registry||registry.schemaVersion!==1||!registry.sizes)throw new Error('Registro de moldes incompatible.');
        var sizes=C.map(registry.sizes,function(s){return s.size;}),order=CSV.readOrder(text,sizes);
        if(!order.valid)throw new Error(C.map(order.errors,function(e){return 'Fila '+e.row+': '+e.message;}).join('\n'));
        if(order.uniforms>30)throw new Error('Esta prueba admite hasta 30 uniformes por ejecución.');
        if(config.widthMm>5000||config.heightMm>5000)throw new Error('La prueba limita cada área a 5000 mm.');
        if(config.labelsEnabled!==undefined&&typeof config.labelsEnabled!=='boolean')throw new Error('La opción de etiquetas debe estar activada o desactivada.');
        var labels=config.labelsEnabled===true,font=labels?(config.labelFontPt===undefined?8:config.labelFontPt):8;
        if(font!==8&&font!==10&&font!==12)throw new Error('El tamaño de etiqueta debe ser 8, 10 o 12 pt.');
        var labelHeightMm=labels?font*2.6*25.4/72+3:0;
        var pieces=[],strokeMm=4*25.4/72;
        C.each(order.rows,function(row){
            if(/[\r\n]/.test(row.nombre+row.numero))throw new Error('Fila '+row.row+': el nombre y el número de espalda deben tener una sola línea.');
            var size=registry.sizes[C.indexOf(sizes,row.talla)];
            for(var unit=0;unit<row.cantidad;unit++)C.each(size.pieces,function(p){
                var b=p.boundsPt,w=(b[2]-b[0])*25.4/72,h=(b[1]-b[3])*25.4/72;
                if(Math.abs(p.rotation)%180===90){var tmp=w;w=h;h=tmp;}
                for(var copy=0;copy<p.copies;copy++)pieces.push({
                    id:'R'+row.row+'-U'+(unit+1)+'-'+p.key+'-'+(copy+1),
                    row:row.row,unit:unit+1,copy:copy+1,nombre:row.nombre,numero:row.numero,talla:row.talla,
                    key:p.key,template:p,widthMm:w+strokeMm,heightMm:h+strokeMm+labelHeightMm,labelHeightMm:labelHeightMm,labelFontPt:font,allowRotation:false
                });
            });
        });
        var replacement=null;
        if(config.replacement){
            var requested=config.replacement,allowed=['all','front','back','sleeveLeft','sleeveRight','sleeves','strip','pantsLeft','pantsRight','pants'];
            if(typeof requested.row!=='number'||Math.floor(requested.row)!==requested.row||typeof requested.unit!=='number'||Math.floor(requested.unit)!==requested.unit||requested.unit<1||C.indexOf(allowed,requested.role)<0)throw new Error('Selecciona un uniforme y una pieza válidos para la reposición.');
            var selectedRow=null;C.each(order.rows,function(row){if(row.row===requested.row)selectedRow=row;});
            if(!selectedRow||requested.unit>selectedRow.cantidad)throw new Error('El uniforme seleccionado ya no existe en esta lista.');
            replacement={row:requested.row,unit:requested.unit,role:requested.role};var filtered=[];
            C.each(pieces,function(piece){var role,key=String(piece.key);if(key==='FRENTE')role='front';else if(key==='ESPALDA')role='back';else if(key==='TIRA')role='strip';else if(key==='PANTALON_IZQ')role='pantsLeft';else if(key==='PANTALON_DER')role='pantsRight';else if(key==='MANGA_IZQ'||(key==='MANGA'&&piece.copy===1))role='sleeveLeft';else role='sleeveRight';if(piece.row===replacement.row&&piece.unit===replacement.unit&&(replacement.role==='all'||replacement.role===role||(replacement.role==='sleeves'&&(role==='sleeveLeft'||role==='sleeveRight'))||(replacement.role==='pants'&&(role==='pantsLeft'||role==='pantsRight'))))filtered.push(piece);});
            if(!filtered.length)throw new Error('La pieza elegida no está disponible en esta plantilla.');pieces=filtered;
        }
        function place(items,count){
            var layout=Layout.pack(items,config);
            layout.config.labelsEnabled=labels;layout.config.labelFontPt=font;
            layout.config.replacement=replacement;
            layout.config.mode=layout.distributionMode;
            var artboards=Artboards.arrange(layout.pageCount,config.widthMm,config.heightMm);
            return {schemaVersion:1,status:'PRUEBA DE CONTORNOS - NO PRODUCCION',order:order,uniforms:count,pieces:items,layout:layout,artboards:artboards};
        }
        if(!config.splitBatches||replacement)return place(pieces,replacement?1:order.uniforms);
        // Pieces were created in order. Cut only between complete uniforms so IDs
        // and player/unit numbers remain identical across the generated files.
        var starts=[0],previous=pieces[0];
        for(var i=1;i<pieces.length;i++){
            var current=pieces[i];
            if(current.row!==previous.row||current.unit!==previous.unit)starts.push(i);
            previous=current;
        }
        starts.push(pieces.length);
        var batches=[],offset=0;
        while(offset<order.uniforms){
            for(var end=order.uniforms;end>offset;end--){
                try{
                    batches.push(place(pieces.slice(starts[offset],starts[end]),end-offset));
                    offset=end;
                    break;
                }catch(error){
                    if(error.code!=='ORDER_AREA_CAPACITY'||end===offset+1)throw error;
                }
            }
        }
        var result={batches:batches};
        for(var key in batches[0])if(Object.prototype.hasOwnProperty.call(batches[0],key))result[key]=batches[0][key];
        return result;
    }
    return {plan:plan,labelText:labelText};
}));
