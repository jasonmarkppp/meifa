(function () {
  /**
   * 将常见视频页链接转为可嵌入的 iframe src；返回 mp4 直链或 null
   */
  function parseVideoInput(input) {
    if (!input || !String(input).trim()) return null;
    var s = String(input).trim();
    if (s.indexOf("<iframe") >= 0) {
      var m = s.match(/src=["']([^"']+)["']/i);
      if (m) return { kind: "iframe", src: m[1] };
      return { kind: "html", html: s };
    }
    if (/^https?:\/\//i.test(s) && /\.(mp4|webm|ogg|mov)(\?|$)/i.test(s)) {
      return { kind: "mp4", src: s };
    }
    if (/^\//.test(s) && /\.(mp4|webm|ogg|mov)(\?|$)/i.test(s)) {
      return { kind: "mp4", src: s };
    }
    try {
      var u = new URL(s, location.origin);
      var h = u.hostname;
      var p = u.pathname + u.search;

      if (h.indexOf("bilibili.com") >= 0) {
        var bv = p.match(/\/video\/(BV[\w]+)/i) || u.pathname.match(/(BV[\w]+)/i);
        if (bv) {
          return {
            kind: "iframe",
            src: "https://player.bilibili.com/player.html?bvid=" + bv[1] + "&high_quality=1&danmaku=0",
          };
        }
      }
      if (h.indexOf("youku.com") >= 0) {
        var id = p.match(/\/v_show\/id_([\w=]+)/i) || s.match(/id_([\w=]+)/i);
        if (id) {
          var enc = id[1].replace(/=/g, "");
          return { kind: "iframe", src: "https://player.youku.com/embed/" + enc };
        }
      }
      if (h.indexOf("qq.com") >= 0 || h.indexOf("v.qq.com") >= 0) {
        var vid = u.searchParams.get("vid") || p.match(/\/x\/(\w+)/i);
        if (vid) {
          var v = typeof vid === "string" ? vid : vid[1];
          return { kind: "iframe", src: "https://v.qq.com/txp/iframe/player.html?vid=" + v };
        }
      }
    } catch (e) {}
    if (/^https?:\/\//i.test(s)) {
      return { kind: "iframe", src: s };
    }
    return null;
  }

  window.MeifaVideo = {
    parseVideoInput: parseVideoInput,
  };
})();
