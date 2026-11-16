#target illustrator
#include "../src/core/compat.js"
#include "../src/core/csv.js"
#include "../src/core/layout.js"
#include "../src/core/artboards.js"
#include "../src/core/order.js"
#include "../src/data/moldes-hombre.jsxinc"
#include "pedido-host.jsxinc"
(function(){
    var progress=null;
    try{
        var file=File.openDialog('Selecciona jugadores.csv','*.csv');if(!file)return;
        file.encoding='UTF-8';if(!file.open('r'))throw new Error('No se pudo abrir el CSV.');
        var csv;try{csv=file.read();}finally{file.close();}
        var dialog=new Window('dialog','SUBLIFLOW - Pedido de prueba con tallas');dialog.orientation='column';dialog.alignChildren='fill';
        dialog.add('statictext',undefined,'Moldes XS, S, M, L, XL y XXL. Máximo 10 uniformes.');
        dialog.add('statictext',undefined,'Solo contornos: NO incluye el diseño azul ni salida de producción.');
        dialog.add('statictext',undefined,'Cada uniforme: frente + espalda + 2 mangas iguales + tira.');
        dialog.add('statictext',undefined,'Uso de tira, costura, sangrado y orientación deben revisarse.');
        dialog.add('statictext',undefined,'Medidas iniciales ilustrativas; sustituye por las de tu equipo.');
        function field(label,value){var g=dialog.add('group');g.add('statictext',undefined,label);var input=g.add('edittext',undefined,value);input.characters=10;return input;}
        var width=field('Ancho útil de impresión (mm)','1200'),height=field('Largo por tramo (mm)','1200'),margin=field('Margen por borde (mm)','10'),gap=field('Separación (mm)','8');
        var modeGroup=dialog.add('group');modeGroup.add('statictext',undefined,'Distribución');
        var mode=modeGroup.add('dropdownlist',undefined,['Rápido','Ahorro de material','Ordenado por jugador']);mode.selection=1;
        var accept=dialog.add('checkbox',undefined,'Entiendo que es una prueba de moldes sin diseño y revisaré las piezas.');
        var buttons=dialog.add('group');buttons.add('button',undefined,'Cancelar',{name:'cancel'});buttons.add('button',undefined,'Revisar pedido',{name:'ok'});
        if(dialog.show()!==1)return;if(!accept.value)throw new Error('Debes aceptar el alcance de la prueba.');
        function value(input){var s=input.text.replace(/^\s+|\s+$/g,'');if(!/^\d+(?:[.,]\d+)?$/.test(s))throw new Error('Escribe medidas numéricas en mm.');return Number(s.replace(',','.'));}
        var modeValue=['fast','material','player'][mode.selection.index];
        var plan=SFOrder.plan(csv,SFSizeRegistry,{widthMm:value(width),heightMm:value(height),marginMm:value(margin),gapMm:value(gap),allowRotation:false,maxPages:20,mode:modeValue});
        var summary=plan.order.uniforms+' uniformes, '+plan.pieces.length+' piezas, '+plan.layout.pageCount+' mesas en UN SOLO archivo.\nMétodo: '+mode.selection.text+'\n\n';
        for(var i=0;i<plan.order.rows.length;i++){var r=plan.order.rows[i];summary+=r.nombre+' | '+r.numero+' | '+r.talla+' | cantidad '+r.cantidad+'\n';}
        for(i=0;i<plan.order.warnings.length;i++)summary+='ADVERTENCIA: '+plan.order.warnings[i].message+'\n';
        summary+='\n¿Generar esta prueba SIN ARTE?';if(!confirm(summary))return;
        var cancelled=false;progress=new Window('palette','Generando prueba');
        var bar=progress.add('progressbar',undefined,0,plan.pieces.length);bar.preferredSize=[300,20];
        var cancel=progress.add('button',undefined,'Cancelar');cancel.onClick=function(){cancelled=true;};progress.show();
        var result=SFOrderHost.render(plan,{cancelled:function(){return cancelled;},progress:function(n){bar.value=n;progress.update();app.redraw();}});
        progress.close();progress=null;
        alert('Prueba completa: '+result.report.pieces.length+' piezas en '+result.report.pages+' mesas de UN SOLO documento nuevo.\nGuarda el pedido con Archivo > Guardar como.\nNo se guardó sobre tus originales.\nEsta prueba no incluye arte ni es apta para producción.');
    }catch(e){if(progress)progress.close();alert('No se completó la prueba: '+e.message);}
})();
