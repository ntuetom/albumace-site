// Shows one language at a time: the browser's preference (or #en / #zh in the URL), switchable
// with the buttons. Without JavaScript both languages simply stay visible.
(function () {
  var stored = null;
  try { stored = localStorage.getItem("lang"); } catch (e) {}
  var fromHash = location.hash === "#en" ? "en" : location.hash === "#zh" ? "zh" : null;
  var browser = (navigator.language || "").toLowerCase().indexOf("zh") === 0 ? "zh" : "en";
  var current = fromHash || stored || browser;

  function apply(lang) {
    document.querySelectorAll("[lang]").forEach(function (el) {
      if (el === document.documentElement) return;
      var isZh = el.getAttribute("lang").indexOf("zh") === 0;
      el.hidden = (lang === "zh") !== isZh;
    });
    document.querySelectorAll(".lang-switch button").forEach(function (button) {
      button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
    });
    document.documentElement.lang = lang === "zh" ? "zh-Hant" : "en";
  }

  document.querySelectorAll(".lang-switch button").forEach(function (button) {
    button.addEventListener("click", function () {
      current = button.dataset.lang;
      try { localStorage.setItem("lang", current); } catch (e) {}
      apply(current);
    });
  });

  apply(current);
})();
