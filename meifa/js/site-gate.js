/**
 * 仅首页（/ 或 index.html）做访问密码。
 * 使用 sessionStorage 存当次「刚验证过」的版本号，放行首页后立即清除，
 * 因此每次重新打开/刷新首页都会再次要求输入密码（不再长期缓存）。
 * 改密后 version 变化，与旧 sessionStorage 不一致也会重新验证。
 *
 * 注意：若 /api/site-gate 不可用，不得「静默放行」首页。
 */
(function () {
  var GATE_KEY = "meifa_front_gate_v";
  var path = location.pathname || "";
  if (path.indexOf("gate.html") !== -1 || /\/gate\.html$/i.test(path)) {
    document.documentElement.classList.remove("meifa-gate-checking");
    document.documentElement.classList.add("meifa-gate-ready");
    return;
  }
  if (path.indexOf("/admin") !== -1) {
    document.documentElement.classList.remove("meifa-gate-checking");
    document.documentElement.classList.add("meifa-gate-ready");
    return;
  }

  var isHome = path === "/" || /\/index\.html$/i.test(path);
  if (!isHome) {
    document.documentElement.classList.remove("meifa-gate-checking");
    document.documentElement.classList.add("meifa-gate-ready");
    return;
  }

  function showMain() {
    document.documentElement.classList.remove("meifa-gate-checking");
    document.documentElement.classList.add("meifa-gate-ready");
  }

  /** 校验接口异常时：不展示首页，避免误放行 */
  function showGateApiFailed() {
    document.documentElement.classList.remove("meifa-gate-checking");
    document.documentElement.classList.add("meifa-gate-ready");
    var next = location.href;
    var gateUrl = "gate.html?next=" + encodeURIComponent(next);

    var o = document.createElement("div");
    o.setAttribute("role", "alert");
    o.style.cssText =
      "position:fixed;inset:0;z-index:2147483646;box-sizing:border-box;background:#0f172a;color:#f8fafc;display:flex;align-items:center;justify-content:center;flex-direction:column;padding:24px;text-align:center;font:15px/1.55 system-ui,Segoe UI,PingFang SC,Microsoft YaHei,sans-serif;";

    var h = document.createElement("p");
    h.style.cssText = "font-weight:600;font-size:17px;margin:0;";
    h.textContent = "无法完成访问校验";

    var p = document.createElement("p");
    p.style.cssText = "opacity:0.88;font-size:13px;margin:12px 0 0;max-width:24rem;";
    p.textContent =
      "浏览器未能正确读取「访问校验」接口（/api/site-gate）。若您已在后台开启前台密码，请先检查：网站是否全部走 Node 反代（勿只静态托管 HTML）、PM2 是否运行。亦可尝试清除本站数据后重试。";

    var row = document.createElement("div");
    row.style.cssText = "margin-top:22px;display:flex;flex-wrap:wrap;gap:10px;justify-content:center;";

    var b1 = document.createElement("button");
    b1.type = "button";
    b1.textContent = "前往密码页";
    b1.style.cssText =
      "cursor:pointer;border:0;border-radius:10px;background:#059669;color:#fff;font-weight:600;padding:10px 18px;font-size:14px;";
    b1.addEventListener("click", function () {
      location.href = gateUrl;
    });

    var b2 = document.createElement("button");
    b2.type = "button";
    b2.textContent = "刷新重试";
    b2.style.cssText =
      "cursor:pointer;border:1px solid rgba(248,250,252,0.35);border-radius:10px;background:transparent;color:#f8fafc;font-weight:600;padding:10px 18px;font-size:14px;";
    b2.addEventListener("click", function () {
      location.reload();
    });

    row.appendChild(b1);
    row.appendChild(b2);
    o.appendChild(h);
    o.appendChild(p);
    o.appendChild(row);

    if (document.body) {
      document.body.insertBefore(o, document.body.firstChild);
    } else {
      document.addEventListener("DOMContentLoaded", function () {
        document.body.insertBefore(o, document.body.firstChild);
      });
    }
  }

  fetch("/api/site-gate", { cache: "no-store", credentials: "same-origin" })
    .then(function (r) {
      var ct = (r.headers.get("content-type") || "").toLowerCase();
      if (!r.ok || ct.indexOf("application/json") === -1) {
        throw new Error("bad-gate-response");
      }
      return r.json();
    })
    .then(function (d) {
      if (!d || !d.enabled) {
        try {
          sessionStorage.removeItem(GATE_KEY);
          localStorage.removeItem(GATE_KEY);
        } catch (e) {}
        showMain();
        return;
      }
      var ver = d.version != null ? String(d.version) : "0";
      var stored = "";
      try {
        stored = sessionStorage.getItem(GATE_KEY) || "";
      } catch (e) {}
      if (stored === ver) {
        showMain();
        try {
          sessionStorage.removeItem(GATE_KEY);
          localStorage.removeItem(GATE_KEY);
        } catch (e2) {}
        return;
      }
      var next = location.href;
      location.replace("gate.html?next=" + encodeURIComponent(next));
    })
    .catch(function () {
      try {
        console.warn("[Meifa] /api/site-gate 不可用，已阻止静默进入首页。请点击「前往密码页」或修复反代。");
      } catch (e) {}
      showGateApiFailed();
    });
})();
