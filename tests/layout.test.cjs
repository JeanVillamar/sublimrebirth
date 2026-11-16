const { test } = require('node:test');
const assert = require('node:assert/strict');
const { pack } = require('../src/core/layout');
const config = {widthMm: 1600, heightMm: 3000, marginMm: 10, gapMm: 8, allowRotation: false};
function verify(result, input) {
    const c = result.config, eps = 1e-6;
    assert.equal(result.placements.length, input.length);
    assert.equal(new Set(result.placements.map(p => p.id)).size, input.length);
    for (const p of result.placements) {
        const original = input.find(i => i.id === p.id);
        assert.equal(p.widthMm, p.rotation ? original.heightMm : original.widthMm);
        assert.equal(p.heightMm, p.rotation ? original.widthMm : original.heightMm);
        assert.ok(p.xMm >= c.marginMm - eps && p.yMm >= c.marginMm - eps);
        assert.ok(p.xMm + p.widthMm <= c.widthMm - c.marginMm + eps);
        assert.ok(p.yMm + p.heightMm <= c.heightMm - c.marginMm + eps);
    }
    for (let i = 0; i < result.placements.length; i++) for (let j = i + 1; j < result.placements.length; j++) {
        const a = result.placements[i], b = result.placements[j];
        if (a.page !== b.page) continue;
        assert.ok(a.xMm + a.widthMm + c.gapMm <= b.xMm + eps || b.xMm + b.widthMm + c.gapMm <= a.xMm + eps || a.yMm + a.heightMm + c.gapMm <= b.yMm + eps || b.yMm + b.heightMm + c.gapMm <= a.yMm + eps, `${a.id} invade el espacio de ${b.id}`);
    }
}
test('45 uniformes ficticios, 180 piezas: cantidades, escala, márgenes y separación', () => {
    const pieces = [];
    for (let i=1; i<=45; i++) for (const [label,w,h] of [['frente',550,780],['espalda',550,780],['manga-i',400,250],['manga-d',400,250]]) pieces.push({id:`${i}-${label}`,widthMm:w,heightMm:h});
    const snapshot = JSON.stringify(pieces);
    const result = pack(pieces, config);
    assert.ok(result.pageCount > 1);
    verify(result,pieces);
    assert.deepEqual(pack(pieces, config), result);
    assert.equal(JSON.stringify(pieces),snapshot);
});
test('giro requiere permiso global y de la pieza; no se escala para caber', () => {
    const p = [{id:'A',widthMm:80,heightMm:40,allowRotation:true}];
    const c = {widthMm:60,heightMm:100,marginMm:5,gapMm:5,allowRotation:true};
    verify(pack(p,c),p);
    assert.equal(pack(p,c).placements[0].rotation,90);
    assert.throws(() => pack(p,{...c,allowRotation:false}),/No cabe/);
    assert.throws(() => pack([{...p[0],allowRotation:false}],c),/No cabe/);
});
test('cabida exacta, separación cero y margen preservado', () => {
    const p = [{id:'A',widthMm:40,heightMm:80},{id:'B',widthMm:40,heightMm:80}];
    const c = {widthMm:100,heightMm:100,marginMm:10,gapMm:0,allowRotation:false};
    assert.equal(pack(p,c).pageCount,1); verify(pack(p,c),p);
    assert.equal(pack(p,{...c,gapMm:1}).pageCount,2);
});
test('medidas inválidas, identificadores repetidos, pieza grande y límite de áreas bloquean', () => {
    const p = [{id:'A',widthMm:100,heightMm:100}];
    for (const bad of [NaN,Infinity,-1,0,'100']) assert.throws(() => pack([{...p[0],widthMm:bad}],config));
    assert.throws(() => pack([...p,...p],config),/repetido/);
    assert.throws(() => pack([{...p[0],heightMm:9000}],config),/No cabe/);
    assert.throws(() => pack(p,{...config,marginMm:900}),/márgenes/);
    assert.throws(() => pack([{...p[0],widthMm:1500,heightMm:2900},{...p[0],id:'B',widthMm:1500,heightMm:2900}],{...config,maxPages:1}),/límite/);
});
test('mezcla reproducible de tamaños con giros: invariantes geométricas', () => {
    const pieces = Array.from({length:250},(_,i)=>({id:String(i),widthMm:100+(i*173)%900,heightMm:100+(i*251)%1100,allowRotation:i%3!==0}));
    verify(pack(pieces,{...config,allowRotation:true}),pieces);
});
