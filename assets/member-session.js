/* Members area session rules. Loaded in <head>, before any other script reads the sign-in.
   This runs in the visitor's browser, so it tidies up shared computers and keeps casual visitors out.
   It is not a substitute for checking sign-in on a server. */
(function () {
  "use strict";
  var MEMBER = "fm_member", SESSION = "fm_session";
  var IDLE = 30 * 60 * 1000, KEEP = 7 * 24 * 60 * 60 * 1000;
  var MEMBERS_ONLY = /^(fleet-|drivers(-|$))/;
  var DATABASES = ["fm_gc_media", "fm_sv_media", "fm_dcd", "fm_v5_files", "fm_pmi_files", "fm_vud", "fm_audit_files", "fm_tj_media", "fm_tq_media", "fm_tk_media", "fm_docs"];
  var written = 0;

  function read(k) { try { var v = JSON.parse(localStorage.getItem(k) || "null"); return v && typeof v === "object" ? v : null; } catch (e) { return null; } }
  function write(k, v) { try { if (v) localStorage.setItem(k, JSON.stringify(v)); else localStorage.removeItem(k); } catch (e) {} }
  function page() { return location.hash.slice(1); }
  function signedIn() { var m = read(MEMBER); return !!(m && m.email); }
  function expired() {
    var s = read(SESSION);
    return !s || !(Date.now() - s.seen < (s.keep ? KEEP : IDLE));
  }
  function message(text) {
    var el = document.getElementById("lo");
    if (!el) { document.addEventListener("DOMContentLoaded", function () { message(text); }, { once: true }); return; }
    el.innerHTML = '<div class="ok" role="status"></div>';
    el.firstChild.textContent = text;
  }

  /* An old or missing session is dropped before the page starts. */
  if (window.fmServer) { if (expired()) write(SESSION, { seen: Date.now(), keep: false }); }
  else if (signedIn() && expired()) { write(MEMBER, null); write(SESSION, null); }

  /* Fleet tools and driver records open only after signing in. */
  function guard() {
    var h = page();
    if (!MEMBERS_ONLY.test(h) || signedIn()) return;
    window.fmNext = h;
    history.replaceState(null, "", location.pathname + location.search + "#login");
    message("Please log in to open this page. It is part of the members area.");
  }
  guard();
  window.addEventListener("hashchange", guard);

  window.fmSession = {
    start: function (keep) { written = Date.now(); write(SESSION, { seen: written, keep: !!keep }); },
    end: function () { write(SESSION, null); }
  };

  var beat = Date.now();
  function touch() {
    if (window.fmServer && Date.now() - beat > 300000) { beat = Date.now(); window.fmServer.touch(); }
    if (Date.now() - written < 15000 || !signedIn()) return;
    if (expired()) { check(); return; }
    var s = read(SESSION); written = Date.now(); s.seen = written; write(SESSION, s);
  }
  function check() {
    if (!signedIn() || !expired()) return;
    var back = page();
    if (window.fmServer) { window.fmServer.logout("You were logged out because this page was not used for a while."); return; }
    if (window.fmLogout) window.fmLogout(); else write(MEMBER, null);
    window.fmNext = back || null;
    location.hash = "login";
    message("You were logged out because this page was not used for a while.");
  }
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function (n) { window.addEventListener(n, touch, { passive: true, capture: true }); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden) check(); });
  setInterval(check, 30000);
  /* Logging out in one tab logs out the others. */
  window.addEventListener("storage", function (e) { 
    if (window.fmServer) { if (e.key === "fm_server" && !e.newValue) window.fmServer.ended(); return; }
    if ((e.key === MEMBER || e.key === null) && !signedIn() && window.fmLogout) window.fmLogout();
  });
  /* A message left by the page before it reloaded. */
  try { var left = sessionStorage.getItem("fm_login_note"); if (left) { sessionStorage.removeItem("fm_login_note"); message(left); if (page() !== "login" && !signedIn()) history.replaceState(null, "", location.pathname + location.search + "#login"); } } catch (e) {}

  /* "Delete my records from this device": press twice to confirm. */
  function clearDevice() {
    try { Object.keys(localStorage).forEach(function (k) { if (k.indexOf("fm_") === 0) localStorage.removeItem(k); }); } catch (e) {}
    try { Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf("fm_") === 0) sessionStorage.removeItem(k); }); } catch (e) {}
    try { DATABASES.forEach(function (n) { indexedDB.deleteDatabase(n); }); } catch (e) {}
    location.replace(location.pathname + "#");
    location.reload();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-fmclear]");
    if (!b) return;
    if (b.getAttribute("data-fmclear") === "1") { clearDevice(); return; }
    var label = b.textContent;
    b.setAttribute("data-fmclear", "1"); b.textContent = "Press again to delete";
    setTimeout(function () { b.setAttribute("data-fmclear", ""); b.textContent = label; }, 5000);
  });

  /* A reminder on the pages where people type records. */
  document.addEventListener("DOMContentLoaded", function () {
    var header = document.querySelector("header.main"); if (!header) return;
    var note = document.createElement("p");
    note.id = "fmdemo"; note.hidden = true;
    note.textContent = "Demonstration only. Records are saved in this browser without password protection, so please don't enter real drivers' details.";
    note.style.cssText = "margin:0;padding:26px 16px 10px;background:#fff4d6;color:#4a3300;border-bottom:1px solid #e6c670;font-size:15px;line-height:1.45;text-align:center;max-width:none";
    header.insertAdjacentElement("afterend", note);
    function sync() {
      var on = !window.fmServer && signedIn() && /^(fleet-|drivers(-|$)|audit-assessment|training-matrix)/.test(page());
      note.hidden = !on;
      /* Each members page hides everything it does not know about, so this has to win. */
      if (on) note.style.setProperty("display", "block", "important"); else note.style.removeProperty("display");
    }
    window.addEventListener("hashchange", sync); sync();
  });
})();
