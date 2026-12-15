/* Acomodo rectangular por filas, determinista y sin escalado. Unidades: mm. */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./compat'));
    else root.SFLayout = factory(root.SFCompat);
}(typeof $ !== "undefined" && $.global ? $.global : this, function (C) {
    'use strict';
    function number(value, label, positive) {
        if (typeof value !== 'number' || !isFinite(value) || (positive ? value <= 0 : value < 0)) throw new Error(label + ': medida inválida.');
        return value;
    }
    function capacityError(message) {
        var error=new Error(message);
        error.code='ORDER_AREA_CAPACITY';
        return error;
    }
    function pack(pieces, config) {
        if (!C.isArray(pieces) || pieces.length > 5000) throw new Error('Se admiten hasta 5000 piezas por cálculo.');
        var width = number(config.widthMm, 'Ancho', true), height = number(config.heightMm, 'Alto', true);
        var margin = number(config.marginMm, 'Margen', false), gap = number(config.gapMm, 'Separación', false);
        var innerW = width - 2 * margin, innerH = height - 2 * margin, pages = [], placements = [];
        var maxPages = config.maxPages === undefined ? 100 : config.maxPages, seen = {}, epsilon = 1e-7;
        if (innerW <= 0 || innerH <= 0) throw new Error('Los márgenes consumen toda el área.');
        if (typeof config.allowRotation !== 'boolean') throw new Error('Indica si se permite giro de 90 grados.');
        if (typeof maxPages !== 'number' || !isFinite(maxPages) || Math.floor(maxPages) !== maxPages || maxPages < 1 || maxPages > 100) throw new Error('El límite debe estar entre 1 y 100 áreas.');
        function orientations(piece) {
            var options = [{ widthMm: piece.widthMm, heightMm: piece.heightMm, rotation: 0 }];
            if (config.allowRotation && piece.allowRotation === true && piece.widthMm !== piece.heightMm) options.push({ widthMm: piece.heightMm, heightMm: piece.widthMm, rotation: 90 });
            return options;
        }
        // Toda pieza se valida antes de calcular posiciones. No omitir piezas grandes.
        var mode = config.mode || 'material';
        if (mode !== 'fast' && mode !== 'material' && mode !== 'player' && mode !== 'section') throw new Error('Método de distribución inválido.');
        var ordered = pieces.slice(0);
        if (mode === 'material') {
            ordered.sort(function (a, b) {
                var aa = a.widthMm * a.heightMm, ab = b.widthMm * b.heightMm;
                return ab - aa || Math.max(b.widthMm, b.heightMm) - Math.max(a.widthMm, a.heightMm) || String(a.id).localeCompare(String(b.id));
            });
        } else if (mode === 'player') {
            ordered.sort(function (a, b) {
                return (a.row - b.row) || (a.unit - b.unit) || String(a.id).localeCompare(String(b.id));
            });
        }
        C.each(ordered, function (piece) {
            if (typeof piece.id !== 'string' || !piece.id || seen['@'+piece.id]) throw new Error('Identificador de pieza ausente o repetido.');
            seen['@'+piece.id] = true;
            number(piece.widthMm, 'Ancho de ' + piece.id, true); number(piece.heightMm, 'Alto de ' + piece.id, true);
            if (piece.allowRotation !== undefined && typeof piece.allowRotation !== 'boolean') throw new Error('Orientación de pieza inválida.');
            if (!C.some(orientations(piece), function (o) { return o.widthMm <= innerW + epsilon && o.heightMm <= innerH + epsilon; })) throw new Error('No cabe la pieza ' + piece.id + ' a escala original.');
        });
        if(mode==='section'){
            var grouped=[[],[],[],[]],labels=['FRENTES','ESPALDAS','MANGAS Y TIRAS','PANTALONES'],all=[],pageGroups=[],offset=0;
            C.each(ordered,function(piece){var index;if(piece.key==='FRENTE')index=0;else if(piece.key==='ESPALDA')index=1;else if(piece.key==='MANGA'||piece.key==='MANGA_IZQ'||piece.key==='MANGA_DER'||piece.key==='TIRA')index=2;else if(piece.key==='PANTALON_IZQ'||piece.key==='PANTALON_DER')index=3;else throw new Error('Tipo de pieza no reconocido: '+piece.key);grouped[index].push(piece);});
            for(var gi=0;gi<grouped.length;gi++){
                if(!grouped[gi].length)continue;
                if(offset>=maxPages)throw capacityError('Se superó el límite total de mesas por tipo de pieza.');
                var result=pack(grouped[gi],{widthMm:width,heightMm:height,marginMm:margin,gapMm:gap,allowRotation:config.allowRotation,maxPages:maxPages-offset,mode:'material'});
                for(var pi=0;pi<result.pageCount;pi++)pageGroups.push({label:labels[gi],index:pi+1,count:result.pageCount});
                C.each(result.placements,function(p){all.push({id:p.id,page:p.page+offset,xMm:p.xMm,yMm:p.yMm,widthMm:p.widthMm,heightMm:p.heightMm,rotation:p.rotation});});offset+=result.pageCount;
            }
            var groupedArea=C.reduce(pieces,function(sum,p){return sum+p.widthMm*p.heightMm;},0);
            return {schemaVersion:2,method:'rectangular-by-section',distributionMode:mode,units:'mm',config:{widthMm:width,heightMm:height,marginMm:margin,gapMm:gap,allowRotation:config.allowRotation,maxPages:maxPages},pieceCount:all.length,pageCount:offset,pageGroups:pageGroups,rectangularAreaRatio:offset?groupedArea/(offset*innerW*innerH):0,placements:all};
        }
        var activeGroup=null,groupStartPage=0;
        C.each(ordered, function (piece) {
            var best = null, options = orientations(piece);
            var groupKey=String(piece.row)+':'+String(piece.unit);
            if(mode==='player'&&groupKey!==activeGroup){activeGroup=groupKey;groupStartPage=Math.max(0,pages.length-1);}
            function consider(pageIndex, rowIndex, row, o, fresh) {
                if(mode==='player'&&!fresh&&row.groupKey!==groupKey)return;
                if (o.widthMm > innerW - row.used + epsilon || o.heightMm > row.height + epsilon) return;
                var score = fresh ? o.heightMm : row.height - o.heightMm;
                var spare = innerW - row.used - o.widthMm;
                if (!best || score < best.score - epsilon || (Math.abs(score - best.score) <= epsilon && spare < best.spare - epsilon)) best = { page: pageIndex, row: rowIndex, x: margin + row.used, y: row.y, o: o, score: score, spare: spare, fresh: fresh };
            }
            C.each(pages, function (page, pi) {
                if(mode==='player'&&pi<groupStartPage)return;
                C.each(page.rows, function (row, ri) { C.each(options, function (o) { consider(pi, ri, row, o, false); }); });
            });
            if (!best) {
                C.each(pages, function (page, pi) {
                    if(mode==='player'&&pi<groupStartPage)return;
                    var y = page.bottom + (page.rows.length ? gap : 0);
                    C.each(options, function (o) {
                        if (y + o.heightMm <= height - margin + epsilon) consider(pi, page.rows.length, {y: y, used: 0, height: o.heightMm}, o, true);
                    });
                });
            }
            if (!best) {
                if (pages.length >= maxPages) throw capacityError('Se superó el límite de áreas. No se devuelve una salida parcial.');
                pages.push({ rows: [], bottom: margin });
                C.each(options, function (o) {
                    if (o.heightMm <= innerH + epsilon) consider(pages.length - 1, 0, {y: margin, used: 0, height: o.heightMm}, o, true);
                });
            }
            var page = pages[best.page], row;
            if (best.fresh) { row = { y: best.y, height: best.o.heightMm, used: 0,groupKey:groupKey }; page.rows.push(row); page.bottom = best.y + row.height; }
            else row = page.rows[best.row];
            row.used += best.o.widthMm + gap;
            if(mode==='player')groupStartPage=Math.max(groupStartPage,best.page);
            placements.push({ id: piece.id, page: best.page, xMm: best.x, yMm: best.y, widthMm: best.o.widthMm, heightMm: best.o.heightMm, rotation: best.o.rotation });
        });
        var area = C.reduce(pieces, function (sum, piece) { return sum + piece.widthMm * piece.heightMm; }, 0);
        return { schemaVersion: 2, method: mode === 'fast' ? 'rows-input-order' : (mode === 'player' ? 'rows-grouped-by-player' : 'rectangular-material-saving'), distributionMode: mode, units: 'mm', config: { widthMm: width, heightMm: height, marginMm: margin, gapMm: gap, allowRotation: config.allowRotation, maxPages: maxPages }, pieceCount: placements.length, pageCount: pages.length, rectangularAreaRatio: pages.length ? area / (pages.length * innerW * innerH) : 0, placements: placements };
    }
    return { pack: pack };
}));
