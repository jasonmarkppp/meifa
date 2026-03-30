/**
 * 前台 PV 上报（不含 /admin、gate.html）。同 IP 服务端有短间隔防刷。
 */
(function () {
  try {
    var p = location.pathname || "";
    if (p.indexOf("/admin") !== -1) return;
    if (p.indexOf("gate.html") !== -1 || /\/gate\.html$/i.test(p)) return;
    var isPage =
      p === "/" ||
      /\/index\.html$/i.test(p) ||
      /\/project-intro\.html$/i.test(p) ||
      /\/contact-recovery\.html$/i.test(p) ||
      /\/designer-detail\.html$/i.test(p) ||
      /\/review-gallery\.html$/i.test(p);
    if (!isPage) return;
    fetch("/api/stats/pv", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
      credentials: "same-origin",
      keepalive: true,
    }).catch(function () {});
  } catch (e) {}
})();
