/* Una lista editable, tanto para entrada manual como para CSV importado. */
(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.SFOrderDraft=factory();}(this,function(){
 var keys=['nombre','numero','talla','cantidad'];
 function field(v){return '"'+String(v===undefined?'':v).replace(/"/g,'""')+'"';}
 function line(row){var parts=[];for(var k=0;k<keys.length;k++)parts.push(field(row[keys[k]]));return parts.join(',');}
 function serialize(rows){if(!rows||rows.length>100)throw new Error('La tabla admite hasta 100 filas.');var lines=['nombre,numero,talla,cantidad'];for(var i=0;i<rows.length;i++){var r=rows[i];if(!String(r.nombre||'').replace(/\s/g,'')&&!String(r.numero||'').replace(/\s/g,'')&&!String(r.talla||'').replace(/\s/g,'')&&!String(r.cantidad||'').replace(/\s/g,''))throw new Error('Completa o elimina la fila '+(i+1)+'.');lines.push(line(r));}var text=lines.join('\n');if(text.length>50000)throw new Error('La lista supera los 50 000 caracteres.');return text;}
 function identify(rows){var out=[],physical=2;for(var i=0;i<rows.length;i++){var row={row:physical};for(var k=0;k<keys.length;k++)row[keys[k]]=String(rows[i][keys[k]]===undefined?'':rows[i][keys[k]]);out.push(row);physical+=line(row).replace(/\r\n/g,'\n').replace(/\r/g,'\n').split('\n').length;}return out;}
 return {serialize:serialize,identify:identify};
}));
