const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.join(__dirname, '..');
const source = '4. Manga Corta Cuello Redondo Hombre.ai';
const candidates = JSON.parse(fs.readFileSync(path.join(root, 'docs/validacion/contornos-candidatos.json'), 'utf8'));
const sizes = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const definitions = [
    { key: 'FRENTE', points: 10, minX: 100, maxX: 400, minY: 2600, maxY: 3000, rotation: 0, copies: 1 },
    { key: 'ESPALDA', points: 10, minX: 1900, maxX: 2200, minY: 2600, maxY: 3000, rotation: 180, copies: 1 },
    { key: 'MANGA', points: 7, minX: 3500, maxX: 3800, minY: 1400, maxY: 1700, rotation: -90, copies: 2 },
    { key: 'TIRA', points: 4, minX: 300, maxX: 700, minY: 380, maxY: 383, rotation: 0, copies: 1 }
];
const registry = {
    schemaVersion: 1, source, sourceSha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(root, source))).digest('hex'),
    units: 'pt', sizeAssignment: 'XS, S, M, L, XL, XXL, de menor a mayor contorno; cotejado con etiquetas del documento',
    status: 'experimental-outline-template',
    warning: 'Solo contornos. Sin arte azul. Dos mangas iguales sin reflejo; uso y cantidad de tira por confirmar. Costura y sangrado no certificados.',
    sizes: sizes.map(size => ({ size, pieces: [] }))
};
for (const d of definitions) {
    const unique = new Map();
    for (const p of candidates) {
        const [x,y] = p.boundsPt;
        if (p.points !== d.points || x < d.minX || x > d.maxX || y < d.minY || y > d.maxY || p.filled) continue;
        const key = p.boundsPt.map(v => v.toFixed(2)).join(',');
        if (!unique.has(key)) unique.set(key, p);
    }
    const contours = [...unique.values()].sort((a,b) => (a.boundsPt[2]-a.boundsPt[0])-(b.boundsPt[2]-b.boundsPt[0]));
    if (contours.length !== 6) throw new Error(`${d.key}: se esperaban seis contornos, encontrados ${contours.length}. Revisar manualmente.`);
    contours.forEach((p, index) => registry.sizes[index].pieces.push({
        key: d.key, copies: d.copies, rotation: d.rotation, sourcePathIndex: p.index,
        boundsPt: p.boundsPt, nodes: p.nodes,
        widthMm: (p.boundsPt[2]-p.boundsPt[0])*25.4/72,
        heightMm: (p.boundsPt[1]-p.boundsPt[3])*25.4/72
    }));
}
fs.mkdirSync(path.join(root, 'src/data'), { recursive: true });
fs.writeFileSync(path.join(root, 'src/data/moldes-hombre.json'), JSON.stringify(registry, null, 2));
// Recurso propio generado; no se evalúa el CSV ni JSON aportado por el usuario.
fs.writeFileSync(path.join(root, 'src/data/moldes-hombre.jsxinc'), 'var SFSizeRegistry = '+JSON.stringify(registry)+';\n');
console.log(registry.sizes.map(s => `${s.size}: ${s.pieces.map(p=>`${p.key} ${p.widthMm.toFixed(1)}x${p.heightMm.toFixed(1)}mm`).join(' | ')}`).join('\n'));
