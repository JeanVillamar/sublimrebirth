const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),Model=require('../src/core/model'),Job=require('../src/core/job');
function fixture(){return Model.validate({schemaVersion:1,name:'Modelo original',sizes:[{size:'12',pieces:['FRENTE','ESPALDA','MANGA_IZQ','MANGA_DER'].map(key=>({key,copies:1,rotation:0,boundsPt:[0,100,100,0],nodes:[[0,0],[100,0],[100,100],[0,100]].map(p=>({anchor:p,left:p,right:p,smooth:false}))}))}]});}
function library(){
 const files=new Map(),root='/data/SubliFlow/models',id='modelo-test.json';let failInstall=false;
 class Folder{constructor(p){this.path=String(p);this.exists=true;}toString(){return this.path;}create(){return true;}getFiles(){return [...files.keys()].filter(p=>p.endsWith('.json')).map(p=>new File(p));}}Folder.userData='/data';
 class File{
  constructor(p){this.path=String(p);}get exists(){return files.has(this.path);}get name(){return this.path.split('/').at(-1);}get fsName(){return this.path;}
  open(mode){this.mode=mode;if(mode==='w')files.set(this.path,'');return mode==='w'||this.exists;}close(){}read(){return files.get(this.path);}write(s){files.set(this.path,String(s));}remove(){return files.delete(this.path);}
  rename(name){const dest=this.path.slice(0,this.path.lastIndexOf('/')+1)+name;if(!this.exists||files.has(dest)||(failInstall&&this.path.includes('.pending-')))return false;files.set(dest,files.get(this.path));files.delete(this.path);this.path=dest;return true;}
 }
 const context=vm.createContext({Folder,File,$:{global:{SFModel:Model,SFJob:Job}}});vm.runInContext(fs.readFileSync('panel/models.jsxinc','utf8'),context);files.set(root+'/'+id,JSON.stringify(fixture()));
 return {api:context.SFModels,files,id,root,fingerprint(){return Job.fingerprint(JSON.stringify(this.api.load(id)));},failInstall(){failInstall=true;}};
}
test('actualiza la misma entrada y conserva un respaldo exacto de la versión anterior',()=>{const l=library(),before=l.files.get(l.root+'/'+l.id),draft=l.api.load(l.id),stamp=l.fingerprint();draft.name='Modelo actualizado';const saved=l.api.update(l.id,draft,JSON.stringify,stamp);assert.equal(l.api.load(l.id).name,'Modelo actualizado');assert.equal(l.files.get(saved.backup),before);assert.equal(l.api.list().length,1);});
test('un borrador inválido y una edición desactualizada no sobrescriben el modelo',()=>{const l=library(),before=l.files.get(l.root+'/'+l.id),draft=l.api.load(l.id);draft.sizes[0].pieces.pop();assert.throws(()=>l.api.update(l.id,draft,JSON.stringify,l.fingerprint()),/falta el contorno/);assert.equal(l.files.get(l.root+'/'+l.id),before);assert.throws(()=>l.api.update(l.id,fixture(),JSON.stringify,'00000000'),/cambió/);assert.equal(l.files.size,1);});
test('fallar al instalar la actualización restaura el archivo anterior y elimina el temporal',()=>{const l=library(),before=l.files.get(l.root+'/'+l.id),draft=l.api.load(l.id),stamp=l.fingerprint();draft.name='No debe instalarse';l.failInstall();assert.throws(()=>l.api.update(l.id,draft,JSON.stringify,stamp),/instalar/);assert.equal(l.files.get(l.root+'/'+l.id),before);assert.equal(l.files.size,1);});
