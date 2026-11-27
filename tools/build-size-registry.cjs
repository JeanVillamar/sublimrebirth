// El JSON es la fuente del ejemplo; Illustrator necesita su variante ES3.
const fs=require('node:fs');
const path=require('node:path');
const data=path.join(__dirname,'../src/data');
const registry=JSON.parse(fs.readFileSync(path.join(data,'moldes-hombre.json'),'utf8'));
if(registry.schemaVersion!==1||!Array.isArray(registry.sizes)||!registry.sizes.length)throw Error('Registro de ejemplo incompatible.');
fs.writeFileSync(path.join(data,'moldes-hombre.jsxinc'),'var SFSizeRegistry = '+JSON.stringify(registry)+';\n');
console.log('Registro de Illustrator generado desde src/data/moldes-hombre.json.');
