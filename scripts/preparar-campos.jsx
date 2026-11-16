/* Operación específica del ejemplo inspeccionado, ejecutada solo en una copia.
   SFEditable.prepare(doc) no recupera la tipografía original rasterizada. */
var SFEditable = (function () {
    function color(r,g,b) { var c=new RGBColor();c.red=r;c.green=g;c.blue=b;return c; }
    function prepare(doc) {
        var items=SFHost.directItems(doc.layers[0]);
        if(items.length!==6 || doc.textFrames.length!==1 || items[5].typename!=="GroupItem") throw new Error("La estructura cambió. No se aplicó la reconstrucción.");
        var front=items[2],back=items[5],oldRaster=back.rasterItems[0],silhouette=back.pathItems[0];
        var frontBackground=front.groupItems[1].groupItems[0].rasterItems[0];
        if(!silhouette.closed || silhouette.pathPoints.length<5) throw new Error("No se reconoce el contorno de espalda.");
        var originalBounds=SFHost.bounds(back), outlineBounds=SFHost.bounds(silhouette);
        var nameFont=app.textFonts.getByName("Arial-BoldMT"), numberFont=app.textFonts.getByName("Impact");
        var oldB=SFHost.bounds(oldRaster),frontB=SFHost.bounds(frontBackground);
        // Conservar únicamente el tramo superior sin letras de la textura original.
        // Rasterizar el recorte descarta físicamente los píxeles que contienen nombre/dorsal.
        var stripDoc=null,strip=null,stripBounds=[oldB[0],oldB[1],oldB[2],oldB[1]-295];
        try {
            stripDoc=app.documents.add(doc.documentColorSpace,1600,400);stripDoc.activate();
            var rasterCopy=oldRaster.duplicate(stripDoc.layers[0],ElementPlacement.PLACEATEND);
            var copyBounds=SFHost.bounds(rasterCopy);
            var opts=new RasterizeOptions();opts.resolution=150;opts.transparency=true;opts.antiAliasingMethod=AntiAliasingMethod.ARTOPTIMIZED;
            var cropped=stripDoc.rasterize(rasterCopy,[copyBounds[0],copyBounds[1],copyBounds[2],copyBounds[1]-295],opts);
            doc.activate();
            strip=cropped.duplicate(doc.layers[0],ElementPlacement.PLACEATEND);
            strip.move(back,ElementPlacement.PLACEATBEGINNING);
            var placedB=SFHost.bounds(strip);strip.translate(stripBounds[0]-placedB[0],stripBounds[1]-placedB[1]);
        } finally { if(stripDoc){stripDoc.activate();stripDoc.close(SaveOptions.DONOTSAVECHANGES);}doc.activate(); }
        var texture=frontBackground.duplicate(back,ElementPlacement.PLACEATBEGINNING);
        var textureB=SFHost.bounds(texture);texture.translate(oldB[0]-textureB[0],oldB[1]-textureB[1]);
        texture.name="TEXTURA_LIMPIA_REUTILIZADA_DEL_FRENTE";
        strip.name="TEXTURA_SUPERIOR_SIN_DATOS";strip.zOrder(ZOrderMethod.BRINGTOFRONT);
        oldRaster.remove(); // No se mantiene debajo la imagen que contiene RAMEES/10.
        silhouette.name="SILUETA_ORIGINAL_ESPALDA";silhouette.zOrder(ZOrderMethod.SENDTOBACK);
        var mask=silhouette.duplicate(back,ElementPlacement.PLACEATBEGINNING);
        mask.name="RECORTE_SILUETA_ESPALDA";mask.filled=false;mask.stroked=false;mask.clipping=true;
        back.clipped=true;
        var center=(outlineBounds[0]+outlineBounds[2])/2;
        function text(field,contents,font,size,top,maxWidth) {
            var t=back.textFrames.add();t.name=field;t.contents=contents;
            t.note='SUBLIFLOW: campo editable '+field+'; ancho maximo de referencia '+maxWidth+' pt; ajuste automatico desactivado';
            t.textRange.characterAttributes.textFont=font;
            t.textRange.characterAttributes.size=size;
            t.textRange.characterAttributes.fillColor=color(0,0,51);
            t.textRange.characterAttributes.strokeColor=color(255,255,255);
            t.textRange.characterAttributes.strokeWeight=5.5;
            t.textRange.paragraphAttributes.justification=Justification.CENTER;
            var b=t.visibleBounds;
            t.translate(center-(b[0]+b[2])/2,top-b[1]);
            return t;
        }
        var name=text("CAMPO_NOMBRE","NOMBRE",nameFont,185,oldB[1]-330,1000);
        var number=text("CAMPO_NUMERO","07",numberFont,700,oldB[1]-550,750);
        mask.zOrder(ZOrderMethod.BRINGTOFRONT);
        back.name="ESPALDA | CAMPOS EDITABLES";
        front.name="FRENTE";items[3].name="MANGA_1";items[4].name="MANGA_2";items[0].name="TIRA";items[1].name="ETIQUETA_TALLA_REFERENCIA";
        doc.layers[0].name="PLANTILLA CON CAMPOS EDITABLES";
        var after=SFHost.bounds(silhouette);
        for(var i=0;i<4;i++) if(Math.abs(after[i]-outlineBounds[i])>0.01) throw new Error("Cambió la silueta del molde.");
        var report={schemaVersion:1,illustrator:app.version,originalBackBoundsPt:originalBounds,silhouetteBeforePt:outlineBounds,silhouetteAfterPt:after,originalRasterRemoved:true,editableFields:[{name:name.name,contents:name.contents,font:nameFont.name},{name:number.name,contents:number.contents,font:numberFont.name}],totalEditableTexts:doc.textFrames.length,method:"Textura limpia del frente + tramo superior recortado y rasterizado sin letras + silueta original de espalda",limitations:["Tipografia reconstruida, no recuperada del raster.","Trama cerca del cuello puede diferir del original.","No certifica tallas ni salida de impresion."]};
        return report;
    }
    return {prepare:prepare};
})();
