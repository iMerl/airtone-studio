/* ==========================================================================
   AirTone Studio · Official Site — interactions
   Language switching, smooth scroll, mobile nav, scroll reveal.
   ========================================================================== */

(function () {
  "use strict";

  var currentLang = "zh";
  var releaseInfo = null;

  function setLanguage(lang) {
    if (!window.AIRTONE_SITE) return;
    currentLang = lang;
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

  // Render the release banner / footer version from version.json
  function renderRelease() {
    var footerNodes = document.querySelectorAll("[data-version]");

    if (!releaseInfo) return;

    var tag = "v" + releaseInfo.latest;
    for (var i = 0; i < footerNodes.length; i++) footerNodes[i].textContent = tag;

    var banner = document.getElementById("release-banner");
    if (!banner) return;

    var notes = releaseInfo.notes || {};
    var text = notes[currentLang] || notes.zh || "";

    var versionEl = document.getElementById("release-version");
    var dateEl = document.getElementById("release-date");
    var notesEl = document.getElementById("release-notes");

    if (versionEl) versionEl.textContent = tag;
    if (dateEl) dateEl.textContent = releaseInfo.released_at || "";
    if (notesEl) notesEl.textContent = text;

    banner.hidden = false;
  }

  function initRelease() {
    // Re-render text when the user switches language
    document.addEventListener("airtone:language", renderRelease);
    renderRelease();

    fetch("version.json", { cache: "no-store" })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (!data || !data.latest) return;
        releaseInfo = data;
        renderRelease();
      })
      .catch(function () { /* offline or file:// — keep static fallback */ });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initLanguage();
    initRelease();
    initMobileNav();
    initReveal();
  });
})();
