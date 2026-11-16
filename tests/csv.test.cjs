const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { readOrder } = require('../src/core/csv');
const header = 'nombre,numero,talla,cantidad\n';
test('ejemplo real conserva acentos y 07 y suma cuatro uniformes', () => {
    const order = readOrder(fs.readFileSync('jugadores.csv', 'utf8'), ['S', 'M', 'L']);
    assert.equal(order.valid, true);
    assert.equal(order.uniforms, 4);
    assert.equal(order.rows[0].numero, '07');
    assert.equal(order.rows[0].nombre, 'PÉREZ');
    assert.equal(order.rows[2].nombre, 'ANA MARÍA');
});
test('BOM, CRLF, vacíos, espacios, comas y comillas escapadas', () => {
    const order = readOrder('\uFEFF' + header.replace('\n', '\r\n') + '\r\n" Muñoz, ""Ana"" ", 07 , M ,2\r\n,,,\r\n', ['M']);
    assert.equal(order.valid, true);
    assert.deepEqual(order.rows, [{row: 3, nombre: 'Muñoz, "Ana"', numero: '07', talla: 'M', cantidad: 2}]);
});
test('campos multilínea conservan contenido y fila física del siguiente error', () => {
    const order = readOrder(header + '"Ana\nMaría",1,M,1\nLuis,2,M,0', ['M']);
    assert.equal(order.rows[0].nombre, 'Ana\nMaría');
    assert.equal(order.errors[0].row, 4);
});
test('cantidades inválidas y talla inexistente bloquean el pedido', () => {
    for (const qty of ['', '0', '-1', '1.5', '1e2', 'Infinity', '10001']) {
        const order = readOrder(header + `Ana,7,M,${qty}`, ['M']);
        assert.equal(order.valid, false, qty);
        assert.equal(order.errors[0].row, 2);
    }
    assert.equal(readOrder(header + 'Ana,7,XL,1', ['M']).valid, false);
});
test('idénticos advierten; nombre o dorsal repetidos se permiten', () => {
    const order = readOrder(header + 'Ana,7,M,1\nAna,8,M,1\nLuis,7,M,1\nAna,7,M,1', ['M']);
    assert.equal(order.valid, true);
    assert.equal(order.uniforms, 4);
    assert.equal(order.warnings.length, 1);
    assert.equal(order.warnings[0].row, 5);
});
test('separador equivocado, CSV mal formado, vacíos y columnas faltantes bloquean', () => {
    for (const input of ['nombre;numero;talla;cantidad\nAna;7;M;1', '', header, header + '"Ana,7,M,1', header + 'An"a,7,M,1', header + '"Ana"x,7,M,1', header + 'Ana,7,M', '\n' + header + 'Ana,7,M,1']) {
        assert.equal(readOrder(input, ['M']).valid, false, input);
    }
});
