#target illustrator
#include "host.jsxinc"
(function () {
    if (!app.documents.length) { alert("Abre una copia del uniforme y selecciona el grupo de una pieza."); return; }
    var source = app.activeDocument;
    if (!source.selection || source.selection.length !== 1 || source.selection[0].typename !== "GroupItem") {
        alert("Selecciona un solo grupo de una pieza. El original no se modificará."); return;
    }
    var piece = source.selection[0], texts = SFHost.textsIn(piece);
    if (!texts.length) { alert("Este grupo no contiene textos editables. Los contornos no se pueden reemplazar como texto."); return; }
    var dialog = new Window("dialog", "SUBLIFLOW · Prueba técnica");
    dialog.orientation = "column"; dialog.alignChildren = "fill";
    dialog.add("statictext", undefined, "Vincula un texto de la pieza seleccionada:");
    var choices = [], i;
    for (i = 0; i < texts.length; i++) choices.push((i + 1) + ". " + texts[i].contents);
    var list = dialog.add("dropdownlist", undefined, choices); list.selection = 0;
    dialog.add("statictext", undefined, "Texto de prueba (sin ajuste automático):");
    var input = dialog.add("edittext", undefined, "PÉREZ"); input.characters = 30;
    dialog.add("statictext", undefined, "Se creará otro documento, sin guardar el archivo fuente.");
    var buttons = dialog.add("group");
    buttons.add("button", undefined, "Cancelar", {name: "cancel"});
    buttons.add("button", undefined, "Probar duplicación", {name: "ok"});
    if (dialog.show() !== 1) return;
    try {
        SFHost.duplicatePiece(source, piece, list.selection.index, input.text);
        alert("Prueba terminada. Revisa la copia, su apariencia y el texto. Esta salida no es un pedido de producción.");
    } catch (e) { alert("No se completó la prueba: " + e.message); }
})();
