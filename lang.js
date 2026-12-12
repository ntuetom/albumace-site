// Shows one language at a time: the browser's preference (or #en / #zh in the URL), switchable
// with the buttons. Load it in <head> so the page never flashes both languages; style.css hides
// the other language from html[data-lang]. Without JavaScript both languages simply stay visible.
(function () {
  var root = document.documentElement;
  var stored = null;
  try { stored = localStorage.getItem("lang"); } catch (e) {}
  var fromHash = location.hash === "#en" ? "en" : location.hash === "#zh" ? "zh" : null;
  var browser = (navigator.language || "").toLowerCase().indexOf("zh") === 0 ? "zh" : "en";

  function apply(lang) {
    root.dataset.lang = lang;
    root.lang = lang === "zh" ? "zh-Hant" : "en";
    var title = lang === "zh" ? root.dataset.titleZh : root.dataset.titleEn;
    if (title) document.title = title;
    document.querySelectorAll("[data-label-zh]").forEach(function (el) {
      el.setAttribute("aria-label", lang === "zh" ? el.dataset.labelZh : el.dataset.labelEn);
    });
    document.querySelectorAll(".lang-switch button").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
    });
  }

  apply(fromHash || stored || browser);

  document.addEventListener("DOMContentLoaded", function () {
    apply(root.dataset.lang);
    document.querySelectorAll(".lang-switch button").forEach(function (button) {
      button.addEventListener("click", function () {
        try { localStorage.setItem("lang", button.dataset.lang); } catch (e) {}
        apply(button.dataset.lang);
      });
    });
  });
})();
