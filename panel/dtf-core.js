(function(root,factory){
    if(typeof module === "object" && module.exports) module.exports=factory();
    else root.SFDtfCore=factory();
}(typeof $ !== "undefined" && $.global ? $.global : this,function(){
    function fail(message){throw new Error(message);}
    function positive(n){return typeof n==="number" && isFinite(n) && n>0;}
    function nonnegative(n){return typeof n==="number" && isFinite(n) && n>=0;}
    function plan(designs,s,pack){
        if(!s || !positive(s.widthMm) || !positive(s.heightMm) || !nonnegative(s.marginMm) || !nonnegative(s.gapMm) ||
            2*s.marginMm>=s.widthMm || 2*s.marginMm>=s.heightMm) fail("Revisa las medidas y los márgenes de la mesa.");
        var pw=Math.round(s.widthMm*300/25.4), ph=Math.round(s.heightMm*300/25.4);
        if(pw<1 || ph<1 || pw>30000 || ph>30000 || pw*ph>250000000) fail("La mesa supera el tamaño permitido para exportar el PNG.");
        if(!designs || !designs.length || typeof pack!=="function") fail("Selecciona al menos un diseño.");
        var pieces=[], ids={}, i,j,d,h,key;
        for(i=0;i<designs.length;i++){
            d=designs[i];
            if(!d || typeof d.id!=="string" || !d.id || Object.prototype.hasOwnProperty.call(ids,"$"+d.id)) fail("Los diseños deben tener identificadores únicos.");
            ids["$"+d.id]=true;
            if(!positive(d.sourceWidthMm) || !positive(d.sourceHeightMm) || !positive(d.widthMm) ||
                !positive(d.quantity) || Math.floor(d.quantity)!==d.quantity || d.quantity>1000 || pieces.length+d.quantity>1000) fail("Revisa el tamaño y la cantidad de cada diseño.");
            h=d.widthMm*d.sourceHeightMm/d.sourceWidthMm;
            if(!positive(h) || d.widthMm>s.widthMm-2*s.marginMm || h>s.heightMm-2*s.marginMm) fail("Un diseño no cabe en la mesa.");
            for(j=0;j<d.quantity;j++) pieces.push({id:String(pieces.length),designId:d.id,widthMm:d.widthMm,heightMm:h,allowRotation:false});
        }
        var result=pack(pieces,{widthMm:s.widthMm,heightMm:s.heightMm,marginMm:s.marginMm,gapMm:s.gapMm,allowRotation:false,maxPages:1});
        if(!result || result.pageCount!==1 || result.placements.length!==pieces.length) fail("Los diseños no caben en una sola mesa.");
        var placements=[];
        for(i=0;i<result.placements.length;i++){
            var p=result.placements[i];
            placements.push({designId:pieces[Number(p.id)].designId,xMm:p.xMm,yMm:p.yMm,widthMm:p.widthMm,heightMm:p.heightMm});
        }
        return {placements:placements,widthMm:s.widthMm,heightMm:s.heightMm,pixelWidth:pw,pixelHeight:ph,dpi:300};
    }
    function u32(n){return String.fromCharCode((n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255);}
    function number(s){return ((s.charCodeAt(0)*16777216)+(s.charCodeAt(1)<<16)+(s.charCodeAt(2)<<8)+s.charCodeAt(3));}
    function crc(s){
        var c=-1,i,j;
        for(i=0;i<s.length;i++){c^=s.charCodeAt(i)&255;for(j=0;j<8;j++) c=(c>>>1)^((c&1)?0xedb88320:0);}
        return (c^-1)>>>0;
    }
    function writePng(read,write,plan){
        if(!plan || plan.dpi!==300 || !positive(plan.pixelWidth) || !positive(plan.pixelHeight)) fail("La resolución del PNG no es válida.");
        function exact(n){
            var s="",part;
            while(s.length<n){part=read(n-s.length);if(!part || part.length>n-s.length) fail("El PNG está incompleto.");s+=part;}
            return s;
        }
        var sig=exact(8);
        if(sig!=="\x89PNG\r\n\x1a\n") fail("El archivo no es un PNG válido.");
        write(sig);
        var first=true,idat=false,phys=false;
        var ppm=Math.round(300/0.0254), data=u32(ppm)+u32(ppm)+String.fromCharCode(1);
        var physical=u32(9)+"pHYs"+data+u32(crc("pHYs"+data));
        while(true){
            var header=exact(8),len=number(header),type=header.substr(4);
            if(len>2147483647 || !/^[A-Za-z]{4}$/.test(type)) fail("El PNG contiene un bloque inválido.");
            if(first){
                if(type!=="IHDR" || len!==13) fail("El PNG no tiene cabecera válida.");
                var ih=exact(13),w=number(ih),h=number(ih.substr(4));
                if((ih.charCodeAt(9)!==4 && ih.charCodeAt(9)!==6) || w<1 || h<1 || Math.abs(w-plan.pixelWidth)>1 || Math.abs(h-plan.pixelHeight)>1) fail("El PNG debe tener alfa y las dimensiones de la mesa.");
                write(header+ih+exact(4));first=false;continue;
            }
            if(type==="IHDR") fail("El PNG contiene una cabecera repetida.");
            if(type==="pHYs"){
                if(len!==9) fail("El PNG contiene metadatos inválidos.");
                exact(len);exact(4);
                if(!phys){write(physical);phys=true;}
                continue;
            }
            if(type==="IDAT"){
                if(!phys){write(physical);phys=true;}
                idat=true;
            }
            if(type==="IEND" && (len!==0 || !idat)) fail("El PNG no contiene datos de imagen válidos.");
            write(header);
            var remaining=len;
            while(remaining>0){var n=Math.min(remaining,65536);write(exact(n));remaining-=n;}
            write(exact(4));
            if(type==="IEND") return;
        }
    }
    return {plan:plan,writePng:writePng};
}));
