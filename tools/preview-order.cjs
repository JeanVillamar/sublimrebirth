const fs = require('node:fs');
const path = require('node:path');
const { readOrder } = require('../src/core/csv');
const order = readOrder(fs.readFileSync(path.join(__dirname, '../jugadores.csv'), 'utf8'));
console.log(JSON.stringify({ ...order, note: 'Lectura de CSV únicamente. Tallas y piezas aún no registradas; no autoriza producción.' }, null, 2));
process.exitCode = order.valid ? 0 : 1;
