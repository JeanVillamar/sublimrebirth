const {test}=require('node:test');
const assert=require('node:assert/strict');
const core=require('../panel/dtf-core');
const {pack}=require('../src/core/layout');
const design={id:'a',label:'A',sourceWidthMm:20,sourceHeightMm:40,widthMm:30,quantity:2};
const settings={widthMm:100,heightMm:100,marginMm:5,gapMm:2};
test('plans proportional copies at 300 dpi',()=>{
 const p=core.plan([design],settings,pack);
 assert.equal(p.placements.length,2);
 assert.equal(p.placements[0].heightMm,60);
 assert.equal(p.dpi,300);
 assert.equal(p.pixelWidth,1181);
});
test('rejects invalid dimensions, quantities and capacity',()=>{
 for(const quantity of [0,1.5,Infinity,'2']) assert.throws(()=>core.plan([{...design,quantity}],settings,pack));
 assert.throws(()=>core.plan([{...design,widthMm:100}],settings,pack));
 assert.throws(()=>core.plan([design],{...settings,marginMm:60},pack));
});
test('streams PNG with physical resolution and rejects invalid images',()=>{
 const z=require('node:zlib');
 const crc=b=>{let c=-1;for(const x of b){c^=x;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^-1)>>>0;};
 const chunk=(t,d)=>{let b=Buffer.concat([Buffer.from(t),d]),n=Buffer.alloc(4),v=Buffer.alloc(4);n.writeUInt32BE(d.length);v.writeUInt32BE(crc(b));return Buffer.concat([n,b,v]);};
 const h=Buffer.alloc(13);h.writeUInt32BE(1,0);h.writeUInt32BE(1,4);h[8]=8;h[9]=6;
 const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',h),chunk('IDAT',z.deflateSync(Buffer.alloc(5))),chunk('IEND',Buffer.alloc(0))]);
 let pos=0,out=[];
 core.writePng(n=>{let s=png.subarray(pos,pos+n);pos+=s.length;return s.toString('latin1');},s=>out.push(Buffer.from(s,'latin1')),{pixelWidth:1,pixelHeight:1,dpi:300});
 assert.ok(Buffer.concat(out).includes(Buffer.from('pHYs')));
 assert.throws(()=>core.writePng(()=>'',()=>{},{pixelWidth:1,pixelHeight:1,dpi:300}));
});
