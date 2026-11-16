/* Utilidades locales ES3: no modifican prototipos del host Illustrator. */
(function(root,factory){
    if(typeof module==='object'&&module.exports)module.exports=factory();
    else root.SFCompat=factory();
}(typeof $ !== "undefined" && $.global ? $.global : this,function(){
    function each(a,fn){for(var i=0;i<a.length;i++)fn(a[i],i);}
    function map(a,fn){var r=[];each(a,function(v,i){r.push(fn(v,i));});return r;}
    function some(a,fn){for(var i=0;i<a.length;i++)if(fn(a[i],i))return true;return false;}
    function indexOf(a,v){for(var i=0;i<a.length;i++)if(a[i]===v)return i;return -1;}
    function reduce(a,fn,v){each(a,function(x,i){v=fn(v,x,i);});return v;}
    function trim(v){return v.replace(/^\s+|\s+$/g,'');}
    function isArray(a){return Object.prototype.toString.call(a)==='[object Array]';}
    return {each:each,map:map,some:some,indexOf:indexOf,reduce:reduce,trim:trim,isArray:isArray};
}));
