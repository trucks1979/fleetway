/* Shows "Members area" and "Log out" in the header of the separate pages (fees, about and so on) while someone is logged in.
   The home page and members area have their own copy of these buttons in index.html. */
(function () {
  "use strict";
  var API = "https://api.fleetpride.co.uk";
  var IDLE = 30 * 60 * 1000, KEEP = 7 * 24 * 60 * 60 * 1000;   /* the same limits as member-session.js */
  var join = document.querySelector("header.site .wrap > a.btn"), box = null;
  if (!join) return;

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function read(k) { try { return JSON.parse(get(k) || "null"); } catch (e) { return null; } }
  function drop() { try { ["fm_server", "fm_member", "fm_session"].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {} }
  function onServer() { return get("fm_server") === "1"; }
  function loggedIn() {
    if (onServer()) return true;
    var m = read("fm_member"), s = read("fm_session");
    return !!(m && m.email && s && Date.now() - s.seen < (s.keep ? KEEP : IDLE));
  }
  function ask(method, path) {
    return fetch(API + path, { method: method, credentials: "include", headers: { "X-FP": "1", "Content-Type": "application/json" }, body: method === "POST" ? "{}" : undefined });
  }

  function show() {
    var on = loggedIn();
    if (on && !box) {
      box = document.createElement("span");
      box.className = "acct";
      box.innerHTML = '<a class="btn" href="/#members">Members area</a><button type="button" class="btn o">Log out</button><span class="acctm" role="status"></span>';
      box.querySelector("button").onclick = logout;
      join.parentNode.insertBefore(box, join.nextSibling);
    }
    if (box) box.hidden = !on;
    join.hidden = on;
  }

  function logout() {
    var b = box.querySelector("button"), msg = box.querySelector(".acctm");
    function done() { drop(); location.href = "/#"; }
    if (!onServer()) { done(); return; }
    b.disabled = true; b.textContent = "Logging out\u2026"; msg.textContent = "";
    ask("POST", "/api/logout").then(function (r) { if (!r.ok) throw r; done(); }).catch(function () {
      b.disabled = false; b.textContent = "Log out";
      msg.textContent = "You are still logged in because the server could not be reached. Please try again.";
    });
  }

  show();
  if (onServer()) ask("GET", "/api/me").then(function (r) { if (r.status === 401 || r.status === 403) { drop(); show(); } }).catch(function () {});
  window.addEventListener("storage", show);
  window.addEventListener("pageshow", show);
  document.addEventListener("visibilitychange", show);
})();
