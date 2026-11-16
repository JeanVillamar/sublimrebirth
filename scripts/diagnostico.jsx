#target illustrator
#include "host.jsxinc"
(function () {
    if (!app.documents.length) { alert("Abre una copia del archivo a inspeccionar."); return; }
    var file = File.saveDialog("Guardar diagnóstico local", "JSON:*.json");
    if (!file) return;
    try { SFHost.writeJson(file, SFHost.inspectDocument(app.activeDocument)); alert("Diagnóstico guardado. No se modificó el diseño."); }
    catch (e) { alert(e.message); }
})();
