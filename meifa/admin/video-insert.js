/* global $ */
/**
 * Summernote：插入视频（外链解析 / iframe / 直链 / 本地上传），尺寸与对齐。
 */
(function () {
  var TOKEN_KEY = "meifa_admin_token";
  var snContext = null;
  var sn$el = null;
  var alignMode = "left";
  var uploadVideoUrl = "";
  var currentVideoTab = "insert";

  function getToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  function escapeAttr(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function $m() {
    return $("#meifa-video-modal");
  }

  function extractIframeSrc(html) {
    var m = String(html).match(/<iframe[^>]+src\s*=\s*["']([^"']+)["']/i);
    return m ? m[1].trim() : null;
  }

  /**
   * @returns {{ kind: 'iframe'|'file', src: string } | null}
   */
  function parseVideoInput(raw) {
    var input = String(raw || "").trim();
    if (!input) return null;

    if (/^https?:\/\//i.test(input) === false && /^\/\//.test(input) === false && input.indexOf("<") >= 0) {
      var extracted = extractIframeSrc(input);
      if (extracted) {
        if (extracted.indexOf("//") === 0) extracted = "https:" + extracted;
        return { kind: "iframe", src: extracted };
      }
      return null;
    }

    if (input.indexOf("//") === 0) input = "https:" + input;

    if (/\.(mp4|webm|ogg|m3u8)(\?|#|$)/i.test(input))
      return { kind: "file", src: input };

    var iframeGuess = extractIframeSrc(input);
    if (iframeGuess) {
      if (iframeGuess.indexOf("//") === 0) iframeGuess = "https:" + iframeGuess;
      return { kind: "iframe", src: iframeGuess };
    }

    if (/player\.bilibili\.com/i.test(input) || /bilibili\.com\/.*player/i.test(input))
      return { kind: "iframe", src: input.split("#")[0].split("?")[0].indexOf("http") === 0 ? input : "https:" + input };

    var bv = input.match(/BV[0-9A-Za-z]+/);
    if (!bv && /bilibili\.com|b23\.tv/i.test(input)) bv = input.match(/BV[0-9A-Za-z]+/);
    if (bv && /^BV[0-9A-Za-z]{10,}$/.test(bv[0]))
      return {
        kind: "iframe",
        src: "https://player.bilibili.com/player.html?bvid=" + bv[0] + "&page=1&high_quality=1&danmaku=0",
      };
    var av = input.match(/[?&]aid=(\d+)/i) || input.match(/\bav(\d+)\b/i);
    if (av) return { kind: "iframe", src: "https://player.bilibili.com/player.html?aid=" + av[1] + "&page=1" };

    var qq =
      input.match(/v\.qq\.com\/x\/page\/([a-z0-9]+)\.html/i) ||
      input.match(/v\.qq\.com\/x\/cover\/[^/]+\/([a-z0-9]+)\.html/i) ||
      input.match(/[?&]vid=([a-z0-9]{11,})/i);
    if (qq) return { kind: "iframe", src: "https://v.qq.com/txp/iframe/player.html?vid=" + qq[1] };

    if (/v\.qq\.com/i.test(input) && (input.includes("/page/") || input.includes("/cover/")))
      return { kind: "iframe", src: input };

    var yk =
      input.match(/youku\.com\/v_show\/id_([^/.?]+)/i) ||
      input.match(/player\.youku\.com\/embed\/([^/?]+)/i);
    if (yk) return { kind: "iframe", src: "https://player.youku.com/embed/" + yk[1] };

    if (/youku\.com|iqiyi\.com|yoku\.com/i.test(input)) return { kind: "iframe", src: input };

    if (/^https?:\/\//i.test(input)) return { kind: "iframe", src: input };

    return null;
  }

  function wrapStyle(align, wNum, hNum) {
    var base = "max-width:100%;box-sizing:border-box;";
    switch (align) {
      case "left":
        return base + "float:left;margin:0 16px 16px 0;width:auto;";
      case "right":
        return base + "float:right;margin:0 0 16px 16px;width:auto;";
      case "center":
        return base + "display:table;margin:16px auto;clear:both;width:auto;";
      case "full":
        return base + "clear:both;width:100%;margin:16px 0;";
      default:
        return base + "margin:16px 0;clear:both;width:100%;";
    }
  }

  function innerStyle(align, wNum, hNum) {
    if (align === "full") return "width:100%;height:auto;min-height:" + hNum + "px;max-width:100%;";
    return "width:" + wNum + "px;height:" + hNum + "px;max-width:100%;";
  }

  function buildVideoHtml(parsed, align, w, h) {
    var wNum = Math.min(Math.max(parseInt(w, 10) || 640, 200), 1920);
    var hNum = Math.min(Math.max(parseInt(h, 10) || 360, 120), 1080);
    var wrap = wrapStyle(align, wNum, hNum);
    var innerSt = innerStyle(align, wNum, hNum);
    var inner;
    if (parsed.kind === "iframe") {
      inner =
        '<iframe src="' +
        escapeAttr(parsed.src) +
        '" style="' +
        innerSt +
        '" frameborder="0" allowfullscreen="allowfullscreen" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"></iframe>';
    } else {
      inner =
        '<video src="' +
        escapeAttr(parsed.src) +
        '" controls="controls" preload="metadata" style="' +
        innerSt +
        '"></video>';
    }
    return '<div class="meifa-video-wrap" style="' + wrap + '">' + inner + "</div>";
  }

  function setVideoTab(name) {
    currentVideoTab = name || "insert";
    $m().find("[data-meifa-video-tab]").addClass("hidden");
    $m().find('[data-meifa-video-tab="' + name + '"]').removeClass("hidden");
    $m().find("[data-meifa-video-tab-btn]").removeClass("border-emerald-600 text-emerald-700 font-semibold").addClass("border-transparent text-slate-500");
    $m()
      .find('[data-meifa-video-tab-btn="' + name + '"]')
      .removeClass("border-transparent text-slate-500")
      .addClass("border-emerald-600 text-emerald-700 font-semibold");
  }

  function setAlignButtons(val) {
    alignMode = val || "left";
    $m().find("[data-meifa-video-align]").each(function () {
      var on = $(this).attr("data-meifa-video-align") === alignMode;
      $(this).toggleClass("border-emerald-500 bg-emerald-50 ring-1 ring-emerald-200", on);
      $(this).toggleClass("border-slate-200", !on);
    });
  }

  function updatePreview() {
    var box = $("#meifa-video-preview");
    var hint = $("#meifa-video-preview-hint");
    var url = $("#meifa-video-url").val().trim();
    var w = $("#meifa-video-w").val();
    var h = $("#meifa-video-h").val();
    hint.addClass("hidden");
    box.empty();

    var parsed = parseVideoInput(url);
    if (!parsed) {
      hint.removeClass("hidden").text(url ? "无法识别该地址" : "预览");
      return;
    }
    try {
      var html = buildVideoHtml(parsed, alignMode, w, h);
      box.html(html);
    } catch (e) {
      hint.removeClass("hidden").text("预览失败。");
    }
  }

  function updateUploadPreview() {
    var box = $("#meifa-video-upload-preview");
    var hint = $("#meifa-video-upload-hint");
    box.empty();
    if (!uploadVideoUrl) {
      hint.removeClass("hidden");
      return;
    }
    hint.addClass("hidden");
    var w = $("#meifa-video-w").val();
    var h = $("#meifa-video-h").val();
    var html = buildVideoHtml({ kind: "file", src: uploadVideoUrl }, alignMode, w, h);
    box.html(html);
  }

  function pasteIntoEditor(html) {
    var done = false;
    if (snContext) {
      try {
        snContext.invoke("restoreRange");
      } catch (e0) {}
      try {
        snContext.invoke("focus");
      } catch (e1) {}
      try {
        snContext.invoke("pasteHTML", html);
        done = true;
      } catch (e2) {}
    }
    if (!done && sn$el && sn$el.length) {
      try {
        sn$el.summernote("pasteHTML", html);
        done = true;
      } catch (e3) {}
    }
    return done;
  }

  function closeModal() {
    $m().addClass("hidden");
    snContext = null;
    sn$el = null;
    uploadVideoUrl = "";
    $("#meifa-video-file").val("");
  }

  function open($editor, context) {
    sn$el = $editor;
    snContext = context || null;
    uploadVideoUrl = "";
    $("#meifa-video-url").val("");
    $("#meifa-video-w").val("640");
    $("#meifa-video-h").val("360");
    $("#meifa-video-file").val("");
    setVideoTab("insert");
    setAlignButtons("left");
    $("#meifa-video-preview").empty();
    $("#meifa-video-upload-preview").empty();
    $("#meifa-video-preview-hint").removeClass("hidden").text("预览");
    $("#meifa-video-upload-hint").removeClass("hidden").text("待上传");
    $m().removeClass("hidden");
  }

  function confirmInsert() {
    var w = $("#meifa-video-w").val();
    var h = $("#meifa-video-h").val();
    var parsed;

    if (currentVideoTab === "upload") {
      if (!uploadVideoUrl) {
        alert("请先上传视频文件。");
        return;
      }
      parsed = { kind: "file", src: uploadVideoUrl };
    } else {
      var url = $("#meifa-video-url").val().trim();
      parsed = parseVideoInput(url);
      if (!parsed) {
        alert("请输入有效的视频网址、iframe 代码或直链。");
        return;
      }
    }

    var html = buildVideoHtml(parsed, alignMode, w, h);
    pasteIntoEditor(html);
    closeModal();
  }

  $(function () {
    $m().find("[data-meifa-video-tab-btn]").on("click", function () {
      setVideoTab($(this).attr("data-meifa-video-tab-btn"));
    });

    $m().find("[data-meifa-video-align]").on("click", function () {
      setAlignButtons($(this).attr("data-meifa-video-align"));
      if (!$m().find('[data-meifa-video-tab="upload"]').hasClass("hidden")) updateUploadPreview();
      else updatePreview();
    });

    $("#meifa-video-url").on("input change blur", function () {
      updatePreview();
    });

    $("#meifa-video-w, #meifa-video-h").on("input change", function () {
      if (!$m().find('[data-meifa-video-tab="upload"]').hasClass("hidden")) updateUploadPreview();
      else updatePreview();
    });

    $("#meifa-video-backdrop, #meifa-video-close, #meifa-video-cancel").on("click", function () {
      closeModal();
    });

    $("#meifa-video-confirm").on("click", function () {
      confirmInsert();
    });

    $("#meifa-video-file").on("change", function () {
      var file = this.files && this.files[0];
      uploadVideoUrl = "";
      $("#meifa-video-upload-preview").empty();
      $("#meifa-video-upload-hint").removeClass("hidden").text("上传中…");
      if (!file) {
        $("#meifa-video-upload-hint").text("待上传");
        return;
      }
      var fd = new FormData();
      fd.append("file", file);
      fd.append("categoryId", "uncategorized");
      fetch("/api/upload", {
        method: "POST",
        headers: { Authorization: "Bearer " + getToken() },
        body: fd,
      })
        .then(function (r) {
          if (r.status === 401) throw new Error("未登录");
          return r.json();
        })
        .then(function (j) {
          if (!j.url) throw new Error(j.error || "上传失败");
          var origin = "";
          try {
            origin = location.origin || "";
          } catch (e) {}
          uploadVideoUrl = j.url.indexOf("http") === 0 ? j.url : origin + j.url;
          $("#meifa-video-upload-hint").addClass("hidden");
          updateUploadPreview();
        })
        .catch(function () {
          uploadVideoUrl = "";
          $("#meifa-video-upload-hint").removeClass("hidden").text("上传失败");
        });
    });

    $m().on("click", function (e) {
      e.stopPropagation();
    });
  });

  window.MeifaVideoInsert = { open: open };
})();
