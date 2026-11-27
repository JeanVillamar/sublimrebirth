/* Núcleo independiente compatible con ES3/ExtendScript y Node; utilidades locales en compat.js. */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory(require('./compat'));
    else root.SFCsv = factory(root.SFCompat);
}(typeof $ !== "undefined" && $.global ? $.global : this, function (C) {
    'use strict';
    function parse(text) {
        var records = [], errors = [], fields = [], field = '', state = 'start';
        var line = 1, rowLine = 1, i, c;
        text = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        function commitField() { fields.push(field); field = ''; state = 'start'; }
        function commitRow() {
            commitField();
            if (C.some(fields, function (v) { return C.trim(v) !== ''; })) records.push({ row: rowLine, fields: fields });
            fields = [];
        }
        for (i = 0; i < text.length; i++) {
            c = text.charAt(i);
            if (state === 'quoted') {
                if (c === '"') {
                    if (text.charAt(i + 1) === '"') { field += '"'; i++; }
                    else state = 'closed';
                } else field += c;
            } else if (c === ',') commitField();
            else if (c === '\n') commitRow();
            else if (state === 'closed') {
                if (c !== ' ' && c !== '\t') errors.push({ row: line, message: 'Carácter inesperado después de comillas de cierre.' });
            } else if (c === '"') {
                if (state === 'start') state = 'quoted';
                else errors.push({ row: line, message: 'Comillas dentro de un campo sin delimitar.' });
            } else { field += c; state = 'plain'; }
            if (c === '\n') { line++; if (state !== 'quoted') rowLine = line; }
        }
        if (state === 'quoted') errors.push({ row: rowLine, message: 'Campo entre comillas sin cerrar.' });
        commitRow();
        return { records: records, errors: errors };
    }
    function readOrder(text, availableSizes) {
        var parsed = parse(text), errors = parsed.errors, warnings = [], rows = [], seen = {}, total = 0;
        var expected = ['nombre', 'numero', 'talla', 'cantidad'];
        if (!parsed.records.length) errors.push({ row: 1, message: 'Falta la cabecera nombre,numero,talla,cantidad.' });
        else {
            var header = parsed.records.shift();
            if (header.row !== 1 || C.map(header.fields, function (v) { return C.trim(v); }).join(',') !== expected.join(',')) {
                errors.push({ row: header.row, message: 'Cabecera incorrecta. Usa nombre,numero,talla,cantidad y separador coma; revisa si exportaste con punto y coma o tabulador.' });
                return { rows: [], errors: errors, warnings: warnings, uniforms: 0, valid: false };
            }
        }
        C.each(parsed.records, function (record) {
            var f = C.map(record.fields, function (v) { return C.trim(v); }), row = record.row, startErrors = errors.length;
            if (f.length !== 4) { errors.push({ row: row, message: 'Se requieren exactamente cuatro columnas.' }); return; }
            C.each(expected.slice(0, 3), function (name, index) {
                if (!f[index]) errors.push({ row: row, message: 'El campo ' + name + ' es obligatorio.' });
            });
            var quantity = Number(f[3]);
            if (!/^\d+$/.test(f[3]) || quantity <= 0 || quantity > 10000) errors.push({ row: row, message: 'cantidad debe ser un entero entre 1 y 10000.' });
            if (availableSizes && C.indexOf(availableSizes, f[2]) < 0) errors.push({ row: row, message: 'Talla sin registrar: ' + f[2] });
            var key = '@'+C.map(f,function(v){return v.length+':'+v;}).join('|');
            if (seen[key]) warnings.push({ row: row, message: 'Fila idéntica a la fila ' + seen[key] + '. Revisar antes de generar.' });
            else seen[key] = row;
            if (errors.length === startErrors) { rows.push({ row: row, nombre: f[0], numero: f[1], talla: f[2], cantidad: quantity }); total += quantity; }
        });
        if (!parsed.records.length && !errors.length) errors.push({ row: 2, message: 'El pedido no contiene jugadores.' });
        if (total > 10000) errors.push({ row: 1, message: 'El pedido supera el límite inicial de 10000 uniformes.' });
        return { rows: rows, errors: errors, warnings: warnings, uniforms: total, valid: errors.length === 0 };
    }
    function tableRows(text) {
        var parsed=parse(text),rows=[];
        if(parsed.errors.length||!parsed.records.length||C.map(parsed.records[0].fields,function(v){return C.trim(v);}).join(',')!=='nombre,numero,talla,cantidad')return null;
        if(parsed.records.length>101)return null;
        for(var i=1;i<parsed.records.length;i++){
            var record=parsed.records[i],f=record.fields;if(f.length!==4)return null;
            rows.push({row:record.row,nombre:f[0],numero:f[1],talla:f[2],cantidad:f[3]});
        }
        return rows;
    }
    return { readOrder: readOrder, tableRows:tableRows };
}));
