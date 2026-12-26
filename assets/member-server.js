/* Members signed in through the Fleetpride server (backend/). Loaded first in <head>.

   The members pages were written to keep records with localStorage and files with IndexedDB. For a member with a
   server account, this file answers those same calls from the server instead, so nothing is left on the device.
   The demo account never reaches the server and still uses the browser's own storage. */
(function () {
  "use strict";
  var API = "https://api.fleetpride.co.uk";
  var HINT = "fm_server";      /* only says "ask the server who is signed in"; holds no personal data */
  var DEVICE = /^fm_(server|session)$/;                       /* stay in the browser */
  var MEMORY = /^fm_(member|accounts|visits|hidden|aq_open)$/; /* never saved anywhere */
  var SAMPLES = /seed|_x1$|^fm_mot_demo8$|^fm_pmi_(att16|ca4)$/;   /* "sample records already added" flags */
  var AUDIT = "fm_audit_v1_", AUDIT_FILES = "fm_audit_files";
  var S = Storage.prototype, get0 = S.getItem, set0 = S.setItem, remove0 = S.removeItem;

  function store(k, v) { try { if (v === null) remove0.call(localStorage, k); else set0.call(localStorage, k, v); } catch (e) {} }
  function call(method, path, body, headers) {
    var h = Object.assign({ "X-FP": "1" }, headers || {}), o = { method: method, credentials: "include", headers: h };
    if (body !== undefined) o.body = body;
    if (typeof body === "string" && !h["Content-Type"]) h["Content-Type"] = "application/json";
    return fetch(API + path, o).then(function (r) {
      if (r.ok) return r;
      return r.json().catch(function () { return {}; }).then(function (j) {
        var e = new Error(j.error || "The server could not do that. Please try again."); e.status = r.status;
        if (r.status === 401 && window.fmServer) window.fmServer.ended();
        throw e;
      });
    });
  }
  function json(r) { return r.json(); }
  function later(text) { try { sessionStorage.setItem("fm_login_note", text); } catch (e) {} }

  window.fmServerLogin = function (email, password, keep) {
    return call("POST", "/api/login", JSON.stringify({ email: email, password: password, keep: !!keep })).then(json).then(function (j) {
      store(HINT, "1"); return j.user;
    }, function (e) { throw e.status ? e : new Error("The log-in server could not be reached. Please try again in a moment."); });
  };

  var hinted = null; try { hinted = get0.call(localStorage, HINT); } catch (e) {}
  if (!hinted) return;

  /* The page scripts read their records as they start, so this one request has to finish first. */
  var state = null;
  try {
    var x = new XMLHttpRequest(); x.open("GET", API + "/api/member/state", false); x.withCredentials = true; x.send();
    if (x.status === 200) state = JSON.parse(x.responseText);
    else if (x.status === 401 || x.status === 403) { store(HINT, null); later("Please log in again. Your session has ended."); }
    else later("Your records could not be loaded just now. Please try again in a moment.");
  } catch (e) { later("The Fleetpride server could not be reached. Check your connection and reload the page."); }
  if (!state) return;

  var user = state.user, auditKey = AUDIT + user.email.toLowerCase();
  var data = Object.create(null), rev = Object.create(null), dirty = Object.create(null), busy = Object.create(null), stuck = Object.create(null);
  var leaving = false, timer = null, wait = 500;
  Object.keys(state.records).forEach(function (k) { rev[k] = state.records[k][0]; if (state.records[k][1] !== null) data[k] = state.records[k][1]; });
  data.fm_member = JSON.stringify({ email: user.email, name: user.name, company: user.company, role: "Manager", at: Date.now() });
  data.fm_accounts = "[]";
  data.fm_aq_open = state.assessmentOpen ? "1" : "0";
  if (!("fm_actions" in data)) data.fm_actions = "[]";
  if (state.assessment && (state.assessment.savedAt || Object.keys(state.assessment.a).length)) {
    state.assessment.owner = user.email.toLowerCase();
    data[auditKey] = JSON.stringify(state.assessment);
  }

  /* ----- records ----- */
  function ours(s, k) { return s === localStorage && /^fm_/.test(k) && !DEVICE.test(k); }
  S.getItem = function (k) {
    k = String(k);
    if (!ours(this, k)) return get0.apply(this, arguments);
    if (k in data) return data[k];
    return SAMPLES.test(k) ? "1" : null;
  };
  S.setItem = function (k, v) {
    k = String(k); v = String(v);
    if (!ours(this, k)) return set0.apply(this, arguments);
    if (k === "fm_member" || SAMPLES.test(k) || data[k] === v) return;
    data[k] = v; changed(k);
  };
  S.removeItem = function (k) {
    k = String(k);
    if (!ours(this, k)) return remove0.apply(this, arguments);
    if (k === "fm_member" || !(k in data)) return;
    delete data[k]; changed(k);
  };
  function changed(k) {
    if (MEMORY.test(k)) return;
    dirty[k] = true; tell("Saving\u2026"); clearTimeout(timer); timer = setTimeout(flush, wait);
  }
  function pending() { return Object.keys(dirty).length + Object.keys(busy).length; }
  function flush() { clearTimeout(timer); return Promise.all(Object.keys(dirty).filter(function (k) { return !busy[k] && !stuck[k]; }).map(send)); }
  function send(k) {
    var value = k in data ? data[k] : null, job;
    delete dirty[k]; busy[k] = true;
    if (k === auditKey) job = sendAudit(value);
    else job = call("PUT", "/api/member/records/" + encodeURIComponent(k), JSON.stringify({ rev: rev[k] || 0, value: value })).then(json).then(function (j) { rev[k] = j.rev; });
    return job.then(function () {
      delete busy[k]; wait = 500;
      if (dirty[k]) return send(k);
      if (!pending()) tell("Saved", true);
    }, function (e) {
      delete busy[k]; dirty[k] = true;
      if (e.status === 401) return;
      if (e.status >= 400 && e.status < 500) { stuck[k] = true; tell("Not saved: " + e.message, false, true); return; }
      wait = Math.min(wait * 2, 30000); tell("Not saved yet. Trying again\u2026"); clearTimeout(timer); timer = setTimeout(flush, wait);
    });
  }
  function sendAudit(value) {
    var st = JSON.parse(value), a = {};
    if (sentStatus !== "draft") return Promise.resolve();
    Object.keys(st.a).forEach(function (k) { if (st.a[k].t || st.a[k].ok) a[k] = { t: st.a[k].t, ok: st.a[k].ok }; });
    return call("PUT", "/api/assessment", JSON.stringify({ level: st.level, d: st.d, a: a })).then(function () {
      if (st.status !== "submitted") return;
      return call("POST", "/api/assessment/submit", "{}").then(function () { sentStatus = "submitted"; });
    });
  }
  var sentStatus = (state.assessment && state.assessment.status) || "draft";

  window.addEventListener("beforeunload", function (e) { if (!leaving && pending()) { flush(); e.preventDefault(); e.returnValue = ""; } });
  document.addEventListener("visibilitychange", function () { if (document.hidden) flush(); });

  /* ----- a small message at the foot of the page ----- */
  var pill = null, hide = null;
  function tell(text, brief, reload) {
    if (!document.body) return;
    if (!pill) {
      pill = document.createElement("div"); pill.id = "fmsync"; pill.setAttribute("role", "status");
      pill.style.cssText = "position:fixed;left:16px;bottom:16px;z-index:9999;max-width:min(420px,calc(100vw - 110px));padding:9px 14px;border-radius:12px;background:#0a1d3d;color:#fff;font-size:15px;line-height:1.4;box-shadow:0 6px 18px rgba(0,0,0,.3)";
      pill.style.fontFamily = getComputedStyle(document.body).fontFamily;
      document.documentElement.appendChild(pill);
    }
    clearTimeout(hide); pill.hidden = false; pill.textContent = text;
    if (reload) {
      pill.style.background = "#8f1d14";
      var b = document.createElement("button"); b.type = "button"; b.textContent = "Reload the latest";
      b.style.cssText = "display:block;margin-top:8px;padding:7px 14px;border:0;border-radius:999px;background:#fff;color:#0a1d3d;font:inherit;font-weight:700;cursor:pointer";
      b.onclick = function () { leaving = true; location.reload(); }; pill.appendChild(b);
    } else pill.style.background = "#0a1d3d";
    if (brief) hide = setTimeout(function () { pill.hidden = true; }, 1600);
  }

  /* ----- files ----- */
  var lists = {}, LAZY = "__fmStored";
  function base(name) { return "/api/member/files/" + name; }
  function list(name) {
    if (!lists[name]) {
      lists[name] = call("GET", base(name)).then(json).then(function (j) { var m = {}; j.files.forEach(function (f) { m[f.id] = f.meta; }); return m; });
      lists[name].catch(function () { delete lists[name]; });
    }
    return lists[name];
  }
  function isBin(v) { return v instanceof Blob || v instanceof ArrayBuffer || ArrayBuffer.isView(v); }
  function describe(v, at) {
    var size = v instanceof Blob ? v.size : v.byteLength;
    return { at: at, size: size, kind: v instanceof Blob ? "blob" : v instanceof ArrayBuffer ? "buffer" : "bytes", type: v.type || "", name: v instanceof File ? v.name : "" };
  }
  function pack(v) {
    var meta = { v: {}, bin: {} }, parts = [], at = 0;
    function add(k, b) { meta.bin[k] = describe(b, at); at += meta.bin[k].size; parts.push(b); }
    if (isBin(v)) { meta.raw = true; add("raw", v); }
    else Object.keys(v).forEach(function (k) { if (isBin(v[k])) add(k, v[k]); else if (k !== LAZY) meta.v[k] = v[k]; });
    return { meta: meta, parts: parts, size: at };
  }
  function unpack(meta, buf) {
    function one(d) {
      var b = buf.slice(d.at, d.at + d.size);
      if (d.kind === "buffer") return b;
      if (d.kind === "bytes") return new Uint8Array(b);
      return d.name ? new File([b], d.name, { type: d.type }) : new Blob([b], { type: d.type });
    }
    if (meta.raw) return one(meta.bin.raw);
    var o = JSON.parse(JSON.stringify(meta.v)); Object.keys(meta.bin).forEach(function (k) { o[k] = one(meta.bin[k]); });
    return o;
  }
  var files = {
    get: function (name, id) {
      return list(name).then(function (m) {
        if (!Object.prototype.hasOwnProperty.call(m, id)) return undefined;
        if (!Object.keys(m[id].bin).length) return unpack(m[id], null);
        return call("GET", base(name) + "/" + encodeURIComponent(id) + "/data").then(function (r) { return r.arrayBuffer(); }).then(function (b) { return unpack(m[id], b); });
      });
    },
    /* Lists only need names, sizes and dates, so the files themselves are left on the server. */
    getAll: function (name) {
      return list(name).then(function (m) {
        return Object.keys(m).map(function (id) {
          var o = JSON.parse(JSON.stringify(m[id].v));
          if (Object.keys(m[id].bin).length) Object.defineProperty(o, LAZY, { value: true, enumerable: false });
          return o;
        });
      });
    },
    put: function (name, id, v) {
      var full = v && v[LAZY] ? files.get(name, id).then(function (old) { return Object.assign({}, old, v); }) : Promise.resolve(v);
      return full.then(function (val) {
        var p = pack(val), path = base(name) + "/" + encodeURIComponent(id);
        return (p.size ? call("PUT", path + "/data", new Blob(p.parts, { type: "application/octet-stream" })) : Promise.resolve())
          .then(function () { return call("PUT", path, JSON.stringify(p.meta)); }).then(function () { return list(name); }).then(function (m) { m[id] = p.meta; return id; });
      });
    },
    del: function (name, id) { return call("DELETE", base(name) + "/" + encodeURIComponent(id)).then(function () { return list(name); }).then(function (m) { delete m[id]; }); }
  };
  /* Audit evidence has its own place on the server, where the auditor can open it. */
  function evidence(id) {
    var st = JSON.parse(data[auditKey] || "{}"), hit = null;
    Object.keys(st.a || {}).forEach(function (k) { (st.a[k].f || []).forEach(function (f) { if (f.id === id) hit = f; }); });
    return hit || { id: id, name: "evidence", type: "" };
  }
  var audit = {
    get: function (_, id) {
      var f = evidence(id);
      return call("GET", "/api/files/" + encodeURIComponent(id)).then(function (r) { return r.blob(); }).then(function (b) { return { id: id, name: f.name, type: f.type, size: b.size, blob: new Blob([b], { type: f.type }) }; });
    },
    getAll: function () { return Promise.resolve([]); },
    put: function (_, id, v) {
      return call("PUT", "/api/files/" + encodeURIComponent(v.clause), v.blob, { "X-Filename": encodeURIComponent(v.name), "X-File-Id": id }).then(function () { return id; },
        function (e) { tell("Not uploaded: " + e.message); throw e; });
    },
    del: function (_, id) { return call("DELETE", "/api/files/" + encodeURIComponent(id)); }
  };
  function Tx(name) {
    var t = this, open = 0, failed = false, api = name === AUDIT_FILES ? audit : files;
    t.error = null; t.oncomplete = t.onerror = t.onabort = null;
    function settle() { if (!open && !failed) setTimeout(function () { if (!open && !failed && t.oncomplete) t.oncomplete({ target: t }); }, 0); }
    function run(job) {
      var r = { result: undefined, error: null, onsuccess: null, onerror: null }; open++;
      job.then(function (v) { r.result = v; if (r.onsuccess) r.onsuccess({ target: r }); open--; settle(); }, function (e) {
        open--; r.error = t.error = e; if (r.onerror) r.onerror({ target: r });
        if (!failed) { failed = true; if (t.onerror) t.onerror({ target: t }); }
      });
      return r;
    }
    t.objectStore = function () {
      return {
        get: function (id) { return run(api.get(name, String(id))); },
        getAll: function () { return run(api.getAll(name)); },
        put: function (v, id) { return run(api.put(name, String(id === undefined ? v.id : id), v)); },
        "delete": function (id) { return run(api.del(name, String(id))); }
      };
    };
    settle();
  }
  var open0 = IDBFactory.prototype.open;
  IDBFactory.prototype.open = function (name) {
    if (!/^fm_/.test(name)) return open0.apply(this, arguments);
    var q = { result: { transaction: function () { return new Tx(name); }, close: function () {} }, error: null, onsuccess: null, onerror: null };
    setTimeout(function () { if (q.onsuccess) q.onsuccess({ target: q }); }, 0);
    return q;
  };

  /* ----- wording: the pages say "saved in this browser", which is only true of the demo ----- */
  var WORDS = [[/((?:sav|stor)ed) in this browser(?: only)?(?: and (?:are|is) not uploaded to any server)?/gi, "$1 in your Fleetpride account"], [/are saved on this device/g, "are saved in your Fleetpride account"], [/stored on this device/g, "in your account"]];
  function reword(root) {
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), n;
    while ((n = w.nextNode())) {
      if (!/this (browser|device)/.test(n.nodeValue) || /^(SCRIPT|STYLE)$/.test(n.parentNode.nodeName)) continue;
      var t = n.nodeValue; WORDS.forEach(function (r) { t = t.replace(r[0], r[1]); }); if (t !== n.nodeValue) n.nodeValue = t;
    }
  }
  document.addEventListener("DOMContentLoaded", function () {
    var legal = document.getElementById("lg-cookies");
    function go(el) { if (el.nodeType === 1 && !(legal && legal.contains(el))) reword(el); }
    [].forEach.call(document.body.children, function (c) { if (!legal || !c.contains(legal)) go(c); });
    new MutationObserver(function (l) { l.forEach(function (m) { [].forEach.call(m.addedNodes, go); }); }).observe(document.body, { childList: true, subtree: true });
  });

  /* ----- leaving ----- */
  function away(hash) { leaving = true; store(HINT, null); store("fm_session", null); location.replace(location.pathname + location.search + (hash || "#")); location.reload(); }
  var warned = false;
  window.fmServer = {
    user: user, api: API,
    /* Any request counts as activity, so the server's own time limit follows the page's. */
    touch: function () { call("GET", "/api/me").catch(function () {}); },
    ended: function () { if (leaving) return; later("Please log in again. Your session has ended."); away("#login"); },
    logout: function (note) {
      if (leaving) return;
      tell("Logging out\u2026");
      Promise.race([flush(), new Promise(function (r) { setTimeout(r, 6000); })]).then(function () {
        if (pending() && !note && !warned) { warned = true; tell("Some changes are not saved yet. Press Log out again to leave without them."); return; }
        leaving = true; if (note) later(note);
        var go = function () { away(note ? "#login" : "#"); };
        call("POST", "/api/logout", "{}").then(go, function (e) {
          if (note || e.status) { go(); return; }
          leaving = false; tell("You are still logged in because the server could not be reached. Press Log out again.");
        });
      });
    }
  };
})();
