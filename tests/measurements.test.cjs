const {test}=require('node:test');const assert=require('node:assert/strict');const {parse}=require('../panel/measurements');
test('medidas escritas: enteros, decimales con coma o punto y espacios',()=>{
 for(const [text,value] of [['1200',1200],[' 8,5 ',8.5],['8.5',8.5],[',5',0.5],['.5',0.5],['0',0]])assert.equal(parse(text),value);
 for(const value of ['', 'abc', '-2','1e3','1,2,3','1 200','12mm','Infinity'])assert.throws(()=>parse(value));
});
