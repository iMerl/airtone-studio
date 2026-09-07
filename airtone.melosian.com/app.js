/* ==========================================================================
   AirTone Studio · Official Site — interactions
   Language switching, smooth scroll, mobile nav, scroll reveal.
   ========================================================================== */

(function () {
  "use strict";

  function setLanguage(lang) {
    if (!window.AIRTONE_SITE) return;
    window.AIRTONE_SITE.apply(lang);
    try {
      localStorage.setItem(window.AIRTONE_SITE.CONFIG.storageKey, lang);
    } catch (e) { /* ignore */ }

    // Bind download URLs (per platform + channel: cn / intl)
    var links = document.querySelectorAll("[data-download]");
    for (var i = 0; i < links.length; i++) {
      var key = links[i].getAttribute("data-download");
      var channel = links[i].getAttribute("data-channel") || "intl";
      var cfg = window.AIRTONE_SITE.CONFIG.downloads[key];
      var url = cfg && (cfg[channel] || cfg.intl || cfg.cn);
      if (url) links[i].setAttribute("href", url);
    }
  }

  function initLanguage() {
    var lang = window.AIRTONE_SITE.detectLang();
    setLanguage(lang);

    var btns = document.querySelectorAll("[data-lang]");
    for (var i = 0; i < btns.length; i++) {
      btns[i].addEventListener("click", function () {
        setLanguage(this.getAttribute("data-lang"));
      });
    }
  }

  function initMobileNav() {
    var toggle = document.getElementById("nav-toggle");
    var nav = document.getElementById("nav-links");
    if (!toggle || !nav) return;

    toggle.addEventListener("click", function () {
      nav.classList.toggle("open");
    });

    nav.addEventListener("click", function (e) {
      if (e.target.tagName === "A") {
        nav.classList.remove("open");
      }
    });
  }

  function initReveal() {
    if (!("IntersectionObserver" in window)) {
      var all = document.querySelectorAll(".reveal");
      for (var i = 0; i < all.length; i++) all[i].classList.add("visible");
      return;
    }

    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            entry.target.classList.add("visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    var els = document.querySelectorAll(".reveal");
    for (var j = 0; j < els.length; j++) observer.observe(els[j]);
  }

  document.addEventListener("DOMContentLoaded", function () {
    initLanguage();
    initMobileNav();
    initReveal();
  });
})();
