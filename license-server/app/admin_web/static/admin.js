// Tiny helper: copy the text of the element named by data-copy-target to the clipboard.
document.addEventListener("click", function (ev) {
  var btn = ev.target.closest("[data-copy-target]");
  if (!btn) return;
  var el = document.getElementById(btn.getAttribute("data-copy-target"));
  if (!el || !navigator.clipboard) return;
  navigator.clipboard.writeText(el.textContent.trim()).then(function () { btn.textContent = "¡Copiada!"; });
});
