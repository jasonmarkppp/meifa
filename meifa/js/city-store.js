(function () {
  var KEY = "meifa_city";

  function getCityId() {
    try {
      var v = localStorage.getItem(KEY);
      return v && String(v).trim() ? String(v).trim() : "";
    } catch (e) {
      return "";
    }
  }

  function setCityId(id) {
    try {
      if (id) localStorage.setItem(KEY, id);
    } catch (e) {}
  }

  /**
   * 决定当前使用哪个城市（与后台「默认进入」一致）。
   * 优先级：URL ?city=（且在城市列表中）→ 接口 defaultCityId → localStorage → 列表第一项。
   * 地址栏不再长期保留 ?city=：解析后 stripCityFromUrl，避免纯 IP 访问被自动「粘上」城市参数。
   */
  function resolveCityId(urlCityParam, apiPayload) {
    var cities = (apiPayload && apiPayload.cities) || [];
    var def = (apiPayload && apiPayload.defaultCityId) || "";
    var qc = (urlCityParam || "").trim();
    if (qc && cities.some(function (x) { return x.id === qc; })) {
      return qc;
    }
    if (def && cities.some(function (x) { return x.id === def; })) {
      return def;
    }
    var stored = getCityId();
    if (stored && cities.some(function (x) { return x.id === stored; })) {
      return stored;
    }
    return (cities[0] && cities[0].id) || "hangzhou";
  }

  /** 从链接中去掉 city=（城市用 localStorage + 接口；不再给底部导航等自动加 ?city=，否则点「首页」地址栏会像被自动加后缀） */
  function withCityQuery(url) {
    var raw = String(url || "");
    var hash = "";
    var hi = raw.indexOf("#");
    if (hi >= 0) {
      hash = raw.slice(hi);
      raw = raw.slice(0, hi);
    }
    var qi = raw.indexOf("?");
    var path = qi >= 0 ? raw.slice(0, qi) : raw;
    var qs = qi >= 0 ? raw.slice(qi + 1) : "";
    var params = new URLSearchParams(qs);
    params.delete("city");
    var tail = params.toString();
    return path + (tail ? "?" + tail : "") + hash;
  }

  /** 从当前页地址栏移除 ?city=（保留 id 等其它参数）；在 resolve + setCityId 之后调用 */
  function stripCityFromUrl() {
    try {
      var u = new URLSearchParams(location.search);
      if (!u.has("city")) return;
      u.delete("city");
      var qs = u.toString();
      var next = location.pathname + (qs ? "?" + qs : "") + (location.hash || "");
      var cur = location.pathname + location.search + (location.hash || "");
      if (cur !== next) history.replaceState(null, "", next);
    } catch (e) {}
  }

  /** 为站内导航 a 标签去掉 href 里的 city= */
  function patchNavAnchors(ids) {
    (ids || ["nav-home", "nav-project", "nav-contact", "drawer-home-link"]).forEach(function (nid) {
      var a = document.getElementById(nid);
      if (!a || !a.getAttribute("href")) return;
      a.setAttribute("href", withCityQuery(a.getAttribute("href")));
    });
  }

  window.MeifaCity = {
    KEY: KEY,
    getCityId: getCityId,
    setCityId: setCityId,
    resolveCityId: resolveCityId,
    withCityQuery: withCityQuery,
    stripCityFromUrl: stripCityFromUrl,
    patchNavAnchors: patchNavAnchors,
  };
})();
