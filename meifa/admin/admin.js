/* global $, Chart */
(function () {
  var TOKEN_KEY = "meifa_admin_token";
  var fullCms = null;
  var editingCityId = "";
  var content = null;
  var currentPanel = "welcome";
  var lastDesignerId = "1";
  var detailSnReady = false;
  var projectSnReady = false;
  var contactSnReady = false;
  var visitStatsChartDaily = null;
  var visitStatsChartCumulative = null;

  var BASE_TREE = [
    {
      label: "站点与系统",
      children: [
        { id: "site-settings", label: "站点与公司", icon: "◎" },
        { id: "visit-stats", label: "访问统计", icon: "📈" },
        { id: "city-mgmt", label: "城市管理", icon: "⌖" },
        { id: "media-library-cats", label: "图库分类", icon: "▤" },
      ],
    },
    {
      label: "首页内容",
      children: [
        { id: "home-banners", label: "轮播横幅", icon: "▣" },
        { id: "home-recommend", label: "本期推荐", icon: "▶" },
        { id: "home-studio", label: "工作室环境", icon: "▢" },
        { id: "home-footer", label: "页脚文案", icon: "≡" },
      ],
    },
    {
      label: "设计师",
      children: [{ id: "designers-manage", label: "设计师（列表→编辑详情→好评图册）", icon: "👤" }],
    },
    {
      label: "固定页面",
      children: [
        { id: "page-project", label: "项目说明", icon: "📄" },
        { id: "page-contact", label: "失联找回", icon: "📄" },
      ],
    },
  ];

  function hashCityName(str) {
    var h = 5381;
    var s = String(str || "");
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h) + s.charCodeAt(i);
    return (h >>> 0).toString(36);
  }

  function slugifyLatinCity(name) {
    var s = String(name || "")
      .trim()
      .toLowerCase()
      .replace(/\s+/g, "-");
    s = s.replace(/[^a-z0-9_-]+/g, "").replace(/^-+|-+$/g, "");
    return s.slice(0, 48);
  }

  function sanitizeCustomCityId(raw) {
    var s = String(raw || "")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    if (!s || s.length > 64 || !/^[a-z0-9]/.test(s)) return null;
    return s;
  }

  /** 根据显示名生成未占用的 cityId：优先英文/拼音式 slug，纯中文则为 u+短哈希 */
  function uniqueCityIdForName(name, cities) {
    var used = {};
    (cities || []).forEach(function (c) {
      used[c.id] = true;
    });
    var slug = slugifyLatinCity(name);
    if (slug && /^[a-z0-9][a-z0-9_-]{0,63}$/.test(slug)) {
      if (!used[slug]) return slug;
      var n = 2;
      while (used[slug + "-" + n]) n++;
      return slug + "-" + n;
    }
    var id = "u" + hashCityName(name + "|" + Date.now() + "|" + Math.random().toString(36)).slice(0, 11);
    while (used[id]) id = "u" + hashCityName(id + Math.random()).slice(0, 12);
    return id;
  }

  function cloneCityContentTemplate() {
    var tmplId =
      fullCms.defaultCityId && fullCms.cityContent[fullCms.defaultCityId]
        ? fullCms.defaultCityId
        : editingCityId;
    var tmpl = (fullCms.cityContent && fullCms.cityContent[tmplId]) || content;
    return JSON.parse(JSON.stringify(tmpl || {}));
  }

  var PANEL_TITLES = {
    welcome: "工作台",
    "site-settings": "站点与公司信息",
    "visit-stats": "访问统计",
    "city-mgmt": "城市管理",
    "media-library-cats": "图库分类",
    "home-banners": "轮播横幅",
    "home-recommend": "本期推荐",
    "home-studio": "工作室环境",
    "home-footer": "页脚文案",
    "designers-manage": "设计师管理",
    "designer-detail": "设计师详情编辑",
    "page-project": "项目说明页",
    "page-contact": "失联找回页",
  };

  function getToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  function authHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: "Bearer " + getToken(),
    };
  }

  function redirectLogin() {
    location.replace("login.html");
  }

  function uploadFile(file) {
    var fd = new FormData();
    fd.append("file", file);
    return fetch("/api/upload", {
      method: "POST",
      headers: { Authorization: "Bearer " + getToken() },
      body: fd,
    }).then(function (r) {
      return r.json();
    });
  }

  function summernoteOptions($el) {
    return {
      height: 300,
      placeholder: "在此编辑，可插入图片、视频链接或 iframe…",
      toolbar: [
        ["style", ["style"]],
        ["font", ["bold", "italic", "underline", "clear"]],
        ["fontname", ["fontname"]],
        ["fontsize", ["fontsize"]],
        ["color", ["color"]],
        ["para", ["ul", "ol", "paragraph"]],
        ["height", ["height"]],
        ["insert", ["link", "meifaImage", "meifaImageLocal", "meifaVideo", "hr"]],
        ["view", ["fullscreen", "codeview"]],
      ],
      buttons: {
        meifaImage: function (context) {
          var ui = $.summernote.ui;
          return ui
            .button({
              contents: '<i class="note-icon-picture"/>',
              tooltip: "插入图片（链接 / 上传 / 图库）",
              click: function () {
                try {
                  context.invoke("saveRange");
                } catch (e) {}
                if (window.MeifaMediaPicker) window.MeifaMediaPicker.open($el, context);
              },
            })
            .render();
        },
        meifaImageLocal: function (context) {
          var ui = $.summernote.ui;
          return ui
            .button({
              contents: '<span style="font-size:12px">↑</span>',
              tooltip: "本地上传图片到正文",
              click: function () {
                try {
                  context.invoke("saveRange");
                } catch (e) {}
                if (window.MeifaMediaPicker) window.MeifaMediaPicker.open($el, context, { initialTab: "upload" });
              },
            })
            .render();
        },
        meifaVideo: function (context) {
          var ui = $.summernote.ui;
          return ui
            .button({
              contents: '<i class="note-icon-video"/>',
              tooltip: "插入视频（外链 / 上传）",
              click: function () {
                try {
                  context.invoke("saveRange");
                } catch (e) {}
                if (window.MeifaVideoInsert) window.MeifaVideoInsert.open($el, context);
              },
            })
            .render();
        },
      },
      callbacks: {
        onImageUpload: function (files) {
          for (var i = 0; i < files.length; i++) {
            (function (file) {
              uploadFile(file).then(function (j) {
                if (j.url) $el.summernote("insertImage", j.url);
              });
            })(files[i]);
          }
        },
      },
    };
  }

  function ensureContentShape() {
    if (!content) return;
    var h = (content.home = content.home || {});
    h.banners = Array.isArray(h.banners) ? h.banners : [];
    h.designers = Array.isArray(h.designers) ? h.designers : [];
    h.recommend = h.recommend || { cover: "", videoSrc: "", videoEmbed: "", showRecommendSection: true };
    if (typeof h.recommend.showRecommendSection !== "boolean") {
      h.recommend.showRecommendSection = true;
    }
    h.studio = h.studio || {};
    h.studio.slides = Array.isArray(h.studio.slides) ? h.studio.slides : [];
    if (!h.studio.slides.length && ((h.studio.image || "").trim() || (h.studio.caption || "").trim())) {
      h.studio.slides.push({ image: (h.studio.image || "").trim(), caption: (h.studio.caption || "").trim() });
    }
    h.footer = h.footer || { line1: "", line2: "", line3: "" };
    if (h.designersHeading === undefined || h.designersHeading === null) {
      h.designersHeading = "设计师";
    }
    content.designerDetails = content.designerDetails || {};
    Object.keys(content.designerDetails).forEach(function (k) {
      ensureReviewGalleryShape(content.designerDetails[k]);
      var det = content.designerDetails[k];
      if (det && det.magazineHeading === undefined) {
        det.magazineHeading = "美发杂志";
      }
    });
    content.pages = content.pages || {};
    content.pages.projectIntro = content.pages.projectIntro || { bodyHtml: "" };
    content.pages.contactRecovery = content.pages.contactRecovery || { bodyHtml: "" };
  }

  function emptyDesignerDetail() {
    return {
      introHtml: "",
      magazineHeading: "美发杂志",
      magazine: [],
      reviewGallery: {
        title: "客人好评",
        coverThumb: "",
        coverCaption: "点击查看评价截图",
        photos: [],
      },
      videoCover: "",
      videoSrc: "",
      videoEmbed: "",
    };
  }

  function ensureReviewGalleryShape(d) {
    if (!d) return;
    if (!d.reviewGallery || typeof d.reviewGallery !== "object") {
      d.reviewGallery = { title: "客人好评", coverThumb: "", coverCaption: "点击查看评价截图", photos: [] };
    }
    var rg = d.reviewGallery;
    if (!Array.isArray(rg.photos)) rg.photos = [];
    if (rg.title == null) rg.title = "客人好评";
    if (rg.coverCaption == null) rg.coverCaption = "点击查看评价截图";
  }

  function nextDesignerId() {
    var used = {};
    (content.home.designers || []).forEach(function (d) {
      if (d && d.id) used[d.id] = true;
    });
    var n = 1;
    while (used[String(n)]) n++;
    return String(n);
  }

  function ensureDetailEditor() {
    if (detailSnReady) return;
    $("#sn-detail").summernote(summernoteOptions($("#sn-detail")));
    detailSnReady = true;
  }

  function ensureProjectEditor() {
    if (projectSnReady) return;
    $("#sn-project").summernote(summernoteOptions($("#sn-project")));
    projectSnReady = true;
  }

  function ensureContactEditor() {
    if (contactSnReady) return;
    $("#sn-contact").summernote(summernoteOptions($("#sn-contact")));
    contactSnReady = true;
  }

  function setBreadcrumb(main, sub) {
    $("#admin-bc-main").text(main || "");
    $("#admin-bc-sub").text(sub || "");
  }

  function escapeAttrAdmin(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;");
  }

  function summaryText(val, max) {
    var t = String(val || "").trim();
    if (!t) return "—";
    if (t.length <= max) return escapeAdminHtml(t);
    return escapeAdminHtml(t.slice(0, max - 1)) + "…";
  }

  function rebuildBannerFields() {
    renderBannerTable();
  }

  function renderBannerTable() {
    ensureContentShape();
    var tb = $("#banner-table-body");
    var hint = $("#banner-empty-hint");
    if (!tb.length) return;
    tb.empty();
    var list = content.home.banners || [];
    if (!list.length) {
      hint.removeClass("hidden");
      return;
    }
    hint.addClass("hidden");
    list.forEach(function (b, i) {
      var targetLabel = b.openInNewTab !== false ? '<span class="text-emerald-700">新窗口</span>' : "当前页";
      var thumb = b.src
        ? '<img src="' + escapeAttrAdmin(b.src) + '" class="h-10 w-16 rounded border border-slate-100 bg-slate-50 object-cover" alt="" />'
        : '<span class="text-slate-400">—</span>';
      var tr = $(
        "<tr class='border-b border-slate-100 transition hover:bg-slate-50/90' data-banner-index='" +
          i +
          "'>" +
          "<td class='py-3 pl-3 pr-2 align-middle text-xs text-slate-500'>" +
          (i + 1) +
          "</td>" +
          "<td class='py-2 pr-2 align-middle'>" +
          thumb +
          "</td>" +
          "<td class='max-w-[8rem] truncate py-3 pr-2 align-middle text-sm'>" +
          escapeAdminHtml(b.alt || "") +
          "</td>" +
          "<td class='max-w-[12rem] truncate py-3 pr-2 align-middle font-mono text-xs text-slate-600' title='" +
          escapeAttrAdmin(b.href || "") +
          "'>" +
          escapeAdminHtml(b.href || "") +
          "</td>" +
          "<td class='py-3 pr-2 align-middle text-xs'>" +
          targetLabel +
          "</td>" +
          "<td class='py-3 pr-3 align-middle text-right'>" +
          "<div class='flex flex-wrap justify-end gap-1'>" +
          "<button type='button' class='btn-banner-row-up rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='上移'>↑</button>" +
          "<button type='button' class='btn-banner-row-down rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='下移'>↓</button>" +
          "<button type='button' class='btn-banner-row-edit rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50'>编辑</button>" +
          "<button type='button' class='btn-banner-row-del rounded border border-red-200 px-2 py-0.5 text-[11px] text-red-700 hover:bg-red-50'>删除</button>" +
          "</div></td></tr>"
      );
      tb.append(tr);
    });
  }

  function revertBannerFormFields() {
    var idx = parseInt($("#banner-form-index").val(), 10);
    if (isNaN(idx) || idx < 0) {
      $("#banner-form-src").val("");
      $("#banner-form-alt").val("");
      $("#banner-form-href").val("");
      $("#banner-form-newtab").prop("checked", true);
      return;
    }
    var b = (content.home.banners && content.home.banners[idx]) || {};
    $("#banner-form-src").val(b.src || "");
    $("#banner-form-alt").val(b.alt || "");
    $("#banner-form-href").val(b.href || "");
    $("#banner-form-newtab").prop("checked", b.openInNewTab !== false);
  }

  function dismissBannerEditModal() {
    $("#banner-edit-modal").addClass("hidden");
  }

  function openBannerEditModal(index) {
    ensureContentShape();
    $("#banner-modal-title").text(index < 0 ? "新增横幅" : "编辑横幅");
    $("#banner-form-index").val(String(index));
    if (index < 0) {
      $("#banner-form-src").val("");
      $("#banner-form-alt").val("");
      $("#banner-form-href").val("");
      $("#banner-form-newtab").prop("checked", true);
    } else {
      var b = content.home.banners[index] || {};
      $("#banner-form-src").val(b.src || "");
      $("#banner-form-alt").val(b.alt || "");
      $("#banner-form-href").val(b.href || "");
      $("#banner-form-newtab").prop("checked", b.openInNewTab !== false);
    }
    $("#banner-edit-modal").removeClass("hidden");
    $("#banner-form-src").trigger("focus");
  }

  function submitBannerEditModal() {
    ensureContentShape();
    var idx = parseInt($("#banner-form-index").val(), 10);
    var item = {
      src: $("#banner-form-src").val().trim(),
      alt: $("#banner-form-alt").val().trim(),
      href: $("#banner-form-href").val().trim(),
      openInNewTab: $("#banner-form-newtab").prop("checked"),
    };
    if (isNaN(idx) || idx < 0) {
      content.home.banners.push(item);
    } else {
      content.home.banners[idx] = item;
    }
    dismissBannerEditModal();
    renderBannerTable();
    $("#save-status").text("已更新横幅");
  }

  function rebuildMagazineFields(designerId) {
    renderMagazineTable(designerId);
  }

  function renderMagazineTable(designerId) {
    var d = content.designerDetails[designerId];
    if (!d) return;
    if (!Array.isArray(d.magazine)) d.magazine = [];
    var tb = $("#mag-table-body");
    var hint = $("#mag-empty-hint");
    if (!tb.length) return;
    tb.empty();
    var list = d.magazine;
    if (!list.length) {
      hint.removeClass("hidden");
      return;
    }
    hint.addClass("hidden");
    list.forEach(function (m, i) {
      var th = (m && m.thumb) || "";
      var thumbCell = th
        ? '<img src="' + escapeAttrAdmin(th) + '" class="h-9 w-14 rounded border border-slate-100 bg-slate-50 object-cover" alt="" />'
        : '<span class="text-slate-400">—</span>';
      var tr = $(
        "<tr class='border-b border-slate-100 transition hover:bg-slate-50/90' data-mag-index='" +
          i +
          "'>" +
          "<td class='py-2 pl-3 pr-2 align-middle text-xs text-slate-500'>" +
          (i + 1) +
          "</td>" +
          "<td class='py-2 pr-2 align-middle'>" +
          thumbCell +
          "</td>" +
          "<td class='max-w-[10rem] truncate py-2 pr-2 align-middle font-mono text-xs text-slate-600' title='" +
          escapeAttrAdmin((m && m.full) || "") +
          "'>" +
          escapeAdminHtml((m && m.full) || "") +
          "</td>" +
          "<td class='max-w-[8rem] truncate py-2 pr-2 align-middle text-sm'>" +
          escapeAdminHtml((m && m.caption) || "") +
          "</td>" +
          "<td class='py-2 pr-3 align-middle text-right'>" +
          "<div class='flex flex-wrap justify-end gap-1'>" +
          "<button type='button' class='btn-mag-row-up rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='上移'>↑</button>" +
          "<button type='button' class='btn-mag-row-down rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='下移'>↓</button>" +
          "<button type='button' class='btn-mag-row-edit rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50'>编辑</button>" +
          "<button type='button' class='btn-mag-row-del rounded border border-red-200 px-2 py-0.5 text-[11px] text-red-700 hover:bg-red-50'>删除</button>" +
          "</div></td></tr>"
      );
      tb.append(tr);
    });
  }

  function revertMagFormFields() {
    var designerId = $("#dd-id").val();
    var idx = parseInt($("#mag-form-index").val(), 10);
    if (!designerId || !content.designerDetails[designerId]) return;
    if (isNaN(idx) || idx < 0) {
      $("#mag-form-thumb").val("");
      $("#mag-form-full").val("");
      $("#mag-form-cap").val("");
      return;
    }
    var m = (content.designerDetails[designerId].magazine && content.designerDetails[designerId].magazine[idx]) || {};
    $("#mag-form-thumb").val(m.thumb || "");
    $("#mag-form-full").val(m.full || "");
    $("#mag-form-cap").val(m.caption || "");
  }

  function dismissMagEditModal() {
    $("#mag-edit-modal").addClass("hidden");
  }

  function openMagEditModal(index) {
    var designerId = $("#dd-id").val();
    if (!designerId || !content.designerDetails[designerId]) return;
    if (!Array.isArray(content.designerDetails[designerId].magazine)) {
      content.designerDetails[designerId].magazine = [];
    }
    $("#mag-modal-title").text(index < 0 ? "新增杂志图位" : "编辑杂志图位");
    $("#mag-form-index").val(String(index));
    if (index < 0) {
      $("#mag-form-thumb").val("");
      $("#mag-form-full").val("");
      $("#mag-form-cap").val("");
    } else {
      var m = content.designerDetails[designerId].magazine[index] || {};
      $("#mag-form-thumb").val(m.thumb || "");
      $("#mag-form-full").val(m.full || "");
      $("#mag-form-cap").val(m.caption || "");
    }
    $("#mag-edit-modal").removeClass("hidden");
    $("#mag-form-thumb").trigger("focus");
  }

  function submitMagEditModal() {
    var designerId = $("#dd-id").val();
    if (!designerId || !content.designerDetails[designerId]) return;
    var idx = parseInt($("#mag-form-index").val(), 10);
    var item = {
      thumb: $("#mag-form-thumb").val().trim(),
      full: $("#mag-form-full").val().trim(),
      caption: $("#mag-form-cap").val().trim(),
    };
    if (!item.thumb && !item.full) {
      alert("请至少填写缩略图或大图 URL");
      return;
    }
    if (isNaN(idx) || idx < 0) {
      content.designerDetails[designerId].magazine.push(item);
    } else {
      content.designerDetails[designerId].magazine[idx] = item;
    }
    dismissMagEditModal();
    renderMagazineTable(designerId);
    $("#save-status").text("已更新杂志图位，正在写入服务器…");
    saveAll();
  }

  function syncReviewGalleryFormFromDetail(designerId) {
    var d = content.designerDetails[designerId];
    if (!d) return;
    ensureReviewGalleryShape(d);
    var rg = d.reviewGallery;
    $("#rg-title").val(rg.title || "");
  }

  function rebuildReviewGalleryFields(designerId) {
    syncReviewGalleryFormFromDetail(designerId);
    renderReviewGalleryTable(designerId);
  }

  function renderReviewGalleryTable(designerId) {
    var d = content.designerDetails[designerId];
    if (!d) return;
    ensureReviewGalleryShape(d);
    var rg = d.reviewGallery;
    var tb = $("#rg-table-body");
    var hint = $("#rg-empty-hint");
    if (!tb.length) return;
    tb.empty();
    var list = rg.photos;
    if (!list.length) {
      hint.removeClass("hidden");
      return;
    }
    hint.addClass("hidden");
    list.forEach(function (m, i) {
      var url = (m && (m.full || m.thumb)) || "";
      var prevSrc = (m && (m.thumb || m.full)) || "";
      var thumbCell = prevSrc
        ? '<img src="' + escapeAttrAdmin(prevSrc) + '" class="h-9 w-9 rounded border border-slate-100 bg-slate-50 object-cover" alt="" />'
        : '<span class="text-slate-400">—</span>';
      var tr = $(
        "<tr class='border-b border-slate-100 transition hover:bg-slate-50/90' data-rg-index='" +
          i +
          "'>" +
          "<td class='py-2 pl-3 pr-2 align-middle text-xs text-slate-500'>" +
          (i + 1) +
          "</td>" +
          "<td class='py-2 pr-2 align-middle'>" +
          thumbCell +
          "</td>" +
          "<td class='max-w-[12rem] sm:max-w-none truncate py-2 pr-2 align-middle font-mono text-xs text-slate-600' title='" +
          escapeAttrAdmin(url) +
          "'>" +
          escapeAdminHtml(url) +
          "</td>" +
          "<td class='py-2 pr-3 align-middle text-right'>" +
          "<div class='flex flex-wrap justify-end gap-1'>" +
          "<button type='button' class='btn-rg-row-up rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='上移'>↑</button>" +
          "<button type='button' class='btn-rg-row-down rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='下移'>↓</button>" +
          "<button type='button' class='btn-rg-row-edit rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50'>编辑</button>" +
          "<button type='button' class='btn-rg-row-del rounded border border-red-200 px-2 py-0.5 text-[11px] text-red-700 hover:bg-red-50'>删除</button>" +
          "</div></td></tr>"
      );
      tb.append(tr);
    });
  }

  function revertRgFormFields() {
    var designerId = $("#dd-id").val();
    var idx = parseInt($("#rg-form-index").val(), 10);
    if (!designerId || !content.designerDetails[designerId]) return;
    ensureReviewGalleryShape(content.designerDetails[designerId]);
    if (isNaN(idx) || idx < 0) {
      $("#rg-form-img").val("");
      return;
    }
    var m = (content.designerDetails[designerId].reviewGallery.photos &&
      content.designerDetails[designerId].reviewGallery.photos[idx]) || {};
    $("#rg-form-img").val((m.full || m.thumb || "").trim());
  }

  function dismissRgEditModal() {
    $("#rg-edit-modal").addClass("hidden");
  }

  function openRgEditModal(index) {
    var designerId = $("#dd-id").val();
    if (!designerId || !content.designerDetails[designerId]) return;
    ensureReviewGalleryShape(content.designerDetails[designerId]);
    var rg = content.designerDetails[designerId].reviewGallery;
    $("#rg-modal-title").text(index < 0 ? "新增好评截图" : "编辑好评截图");
    $("#rg-form-index").val(String(index));
    if (index < 0) {
      $("#rg-form-img").val("");
    } else {
      var m = rg.photos[index] || {};
      $("#rg-form-img").val((m.full || m.thumb || "").trim());
    }
    $("#rg-edit-modal").removeClass("hidden");
    $("#rg-form-img").trigger("focus");
  }

  function submitRgEditModal() {
    var designerId = $("#dd-id").val();
    if (!designerId || !content.designerDetails[designerId]) return;
    ensureReviewGalleryShape(content.designerDetails[designerId]);
    var rg = content.designerDetails[designerId].reviewGallery;
    var idx = parseInt($("#rg-form-index").val(), 10);
    var url = $("#rg-form-img").val().trim();
    if (!url) {
      alert("请填写图片地址");
      return;
    }
    var item = { thumb: url, full: url };
    if (isNaN(idx) || idx < 0) {
      rg.photos.push(item);
    } else {
      rg.photos[idx] = item;
    }
    dismissRgEditModal();
    renderReviewGalleryTable(designerId);
    $("#save-status").text("已更新好评图册，正在写入服务器…");
    saveAll();
  }

  function renderSiteSettingsSummary() {
    var tb = $("#site-settings-summary-tbody");
    if (!tb.length || !fullCms) return;
    var s = fullCms.site || {};
    var hasFrontPwd = (s.frontAccessPassword || "").trim();
    var rows = [
      ["站点名称", s.siteName],
      ["公司名", s.companyName],
      ["地址", s.companyAddress],
      ["电话", s.companyPhone],
      ["版权行", s.copyrightText],
      ["技术支持行", s.supportLine],
      ["ICP 等", s.icp],
      ["前台访问", hasFrontPwd ? "已开启（需密码）" : "未开启"],
    ];
    tb.empty();
    rows.forEach(function (r) {
      tb.append(
        "<tr class='border-b border-slate-100'><td class='px-4 py-2.5 font-medium text-slate-700'>" +
          escapeAdminHtml(r[0]) +
          "</td><td class='px-4 py-2.5 text-slate-600'>" +
          summaryText(r[1], 96) +
          "</td></tr>"
      );
    });
  }

  function syncSiteFormFromCms() {
    if (!fullCms) return;
    var s = fullCms.site || {};
    $("#site-name").val(s.siteName || "");
    $("#site-company").val(s.companyName || "");
    $("#site-address").val(s.companyAddress || "");
    $("#site-phone").val(s.companyPhone || "");
    $("#site-copy").val(s.copyrightText || "");
    $("#site-support").val(s.supportLine || "");
    $("#site-icp").val(s.icp || "");
    var hasPwd = (s.frontAccessPassword || "").trim();
    $("#site-front-gate-off").prop("checked", !hasPwd);
    $("#site-front-password")
      .val("")
      .prop("disabled", !hasPwd)
      .attr(
        "placeholder",
        hasPwd ? "留空保留原密码；输入新密码可更换" : "设置密码后，访客需先验证再浏览前台"
      );
  }

  function openSiteSettingsEditModal() {
    syncSiteFormFromCms();
    $("#site-settings-edit-modal").removeClass("hidden");
    $("#site-name").trigger("focus");
  }

  function closeSiteSettingsEditModal() {
    $("#site-settings-edit-modal").addClass("hidden");
    syncSiteFormFromCms();
  }

  function submitSiteSettingsEditModal() {
    if (!fullCms) return;
    fullCms.site = fullCms.site || {};
    fullCms.site.siteName = $("#site-name").val().trim();
    fullCms.site.companyName = $("#site-company").val().trim();
    fullCms.site.companyAddress = $("#site-address").val().trim();
    fullCms.site.companyPhone = $("#site-phone").val().trim();
    fullCms.site.copyrightText = $("#site-copy").val().trim();
    fullCms.site.supportLine = $("#site-support").val().trim();
    fullCms.site.icp = $("#site-icp").val().trim();
    var oldPwd = (fullCms.site.frontAccessPassword || "").trim();
    var newPwd;
    if ($("#site-front-gate-off").is(":checked")) {
      newPwd = "";
    } else {
      var pw = $("#site-front-password").val().trim();
      newPwd = pw || oldPwd;
    }
    if (newPwd !== oldPwd) {
      fullCms.site.frontGateVersion = newPwd ? (fullCms.site.frontGateVersion || 0) + 1 : 0;
    }
    fullCms.site.frontAccessPassword = newPwd;
    renderSiteSettingsSummary();
    $("#site-settings-edit-modal").addClass("hidden");
    /** 弹窗内已改 site（含前台密码），必须立即写入服务器，否则 /api/site-gate 仍读旧 cms.json，首页一直视为「未开启密码」 */
    saveAll();
  }

  function syncRecommendFormFromContent() {
    var r = content.home.recommend || {};
    $("#rec-cover").val(r.cover || "");
    $("#rec-video").val(r.videoSrc || "");
    $("#rec-embed").val(r.videoEmbed || "");
    $("#rec-show-section").prop("checked", r.showRecommendSection !== false);
  }

  function renderRecommendSummary() {
    var tb = $("#rec-summary-tbody");
    if (!tb.length || !content) return;
    var r = content.home.recommend || {};
    var c = (r.cover || "").trim();
    var onHome = r.showRecommendSection !== false;
    var thumb = c
      ? '<img src="' + escapeAttrAdmin(c) + '" class="h-12 w-20 rounded border border-slate-100 bg-slate-50 object-cover" alt="" />'
      : '<span class="text-slate-400 text-xs">无</span>';
    tb.empty();
    tb.append(
      "<tr class='border-b border-slate-100'>" +
        "<td class='px-4 py-3 align-middle'>" +
        thumb +
        "</td>" +
        "<td class='max-w-xs px-4 py-3 align-middle text-xs text-slate-600'>" +
        summaryText(r.videoSrc, 48) +
        "</td>" +
        "<td class='max-w-xs px-4 py-3 align-middle text-xs text-slate-600'>" +
        summaryText(r.videoEmbed, 48) +
        "</td>" +
        "<td class='whitespace-nowrap px-4 py-3 align-middle text-xs font-medium " +
        (onHome ? "text-emerald-700" : "text-slate-400") +
        "'>" +
        (onHome ? "显示" : "已隐藏") +
        "</td></tr>"
    );
  }

  function openRecommendEditModal() {
    syncRecommendFormFromContent();
    $("#rec-edit-modal").removeClass("hidden");
    $("#rec-cover").trigger("focus");
  }

  function closeRecommendEditModal() {
    $("#rec-edit-modal").addClass("hidden");
    syncRecommendFormFromContent();
  }

  function submitRecommendEditModal() {
    content.home.recommend = content.home.recommend || {};
    content.home.recommend.cover = $("#rec-cover").val().trim();
    content.home.recommend.videoSrc = $("#rec-video").val().trim();
    content.home.recommend.videoEmbed = $("#rec-embed").val().trim();
    content.home.recommend.showRecommendSection = $("#rec-show-section").is(":checked");
    renderRecommendSummary();
    closeRecommendEditModal();
    $("#save-status").text("已更新本期推荐");
  }

  function syncStudioSlideFormFromContent() {
    var idx = parseInt($("#studio-slide-form-index").val(), 10);
    if (isNaN(idx) || idx < 0) {
      $("#studio-slide-img").val("");
      $("#studio-slide-cap").val("");
      return;
    }
    var row = (content.home.studio && content.home.studio.slides && content.home.studio.slides[idx]) || {};
    $("#studio-slide-img").val(row.image || "");
    $("#studio-slide-cap").val(row.caption || "");
  }

  function renderStudioTable() {
    ensureContentShape();
    var tb = $("#studio-table-body");
    var hint = $("#studio-empty-hint");
    if (!tb.length || !content) return;
    tb.empty();
    var list = (content.home.studio && content.home.studio.slides) || [];
    if (!list.length) {
      hint.removeClass("hidden");
      return;
    }
    hint.addClass("hidden");
    list.forEach(function (row, i) {
      var src = (row && row.image) || "";
      var thumb = src
        ? '<img src="' + escapeAttrAdmin(src) + '" class="h-10 w-16 rounded border border-slate-100 bg-slate-50 object-cover" alt="" />'
        : '<span class="text-slate-400">—</span>';
      var tr = $(
        "<tr class='border-b border-slate-100 transition hover:bg-slate-50/90' data-studio-index='" +
          i +
          "'>" +
          "<td class='py-3 pl-3 pr-2 align-middle text-xs text-slate-500'>" +
          (i + 1) +
          "</td>" +
          "<td class='py-2 pr-2 align-middle'>" +
          thumb +
          "</td>" +
          "<td class='max-w-[14rem] px-4 py-3 align-middle text-sm text-slate-700'>" +
          summaryText(row.caption, 60) +
          "</td>" +
          "<td class='py-3 pr-3 align-middle text-right'>" +
          "<div class='flex flex-wrap justify-end gap-1'>" +
          "<button type='button' class='btn-studio-row-up rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='上移'>↑</button>" +
          "<button type='button' class='btn-studio-row-down rounded border border-slate-200 px-1.5 py-0.5 text-[10px] hover:bg-slate-50' title='下移'>↓</button>" +
          "<button type='button' class='btn-studio-row-edit rounded border border-slate-200 px-2 py-0.5 text-[11px] text-slate-700 hover:bg-slate-50'>编辑</button>" +
          "<button type='button' class='btn-studio-row-del rounded border border-red-200 px-2 py-0.5 text-[11px] text-red-700 hover:bg-red-50'>删除</button>" +
          "</div></td></tr>"
      );
      tb.append(tr);
    });
  }

  function openStudioSlideModal(index) {
    ensureContentShape();
    content.home.studio = content.home.studio || {};
    content.home.studio.slides = content.home.studio.slides || [];
    $("#studio-slide-modal-title").text(index < 0 ? "新增工作室图" : "编辑工作室图");
    $("#studio-slide-form-index").val(String(index));
    if (index < 0) {
      $("#studio-slide-img").val("");
      $("#studio-slide-cap").val("");
    } else {
      var row = content.home.studio.slides[index] || {};
      $("#studio-slide-img").val(row.image || "");
      $("#studio-slide-cap").val(row.caption || "");
    }
    $("#studio-slide-edit-modal").removeClass("hidden");
    $("#studio-slide-img").trigger("focus");
  }

  function dismissStudioSlideModal() {
    $("#studio-slide-edit-modal").addClass("hidden");
    syncStudioSlideFormFromContent();
  }

  function submitStudioSlideModal() {
    ensureContentShape();
    content.home.studio = content.home.studio || {};
    content.home.studio.slides = content.home.studio.slides || [];
    var idx = parseInt($("#studio-slide-form-index").val(), 10);
    var item = {
      image: $("#studio-slide-img").val().trim(),
      caption: $("#studio-slide-cap").val().trim(),
    };
    if (!item.image) return alert("请填写图片 URL");
    if (isNaN(idx) || idx < 0) {
      content.home.studio.slides.push(item);
    } else {
      content.home.studio.slides[idx] = item;
    }
    var first = content.home.studio.slides[0] || {};
    content.home.studio.image = first.image || "";
    content.home.studio.caption = first.caption || "";
    dismissStudioSlideModal();
    renderStudioTable();
    $("#save-status").text("已更新工作室轮播");
  }

  function flushStudiosFromDom() {
    /* 数据经弹窗写入 content.home.studio.slides */
  }

  function syncFooterFormFromContent() {
    var f = content.home.footer || {};
    $("#ft-1").val(f.line1 || "");
    $("#ft-2").val(f.line2 || "");
    $("#ft-3").val(f.line3 || "");
  }

  function renderFooterSummary() {
    var tb = $("#footer-summary-tbody");
    if (!tb.length || !content) return;
    var f = content.home.footer || {};
    tb.empty();
    [["行 1", f.line1], ["行 2", f.line2], ["行 3", f.line3]].forEach(function (row) {
      tb.append(
        "<tr class='border-b border-slate-100'>" +
          "<td class='px-4 py-2.5 font-medium text-slate-600'>" +
          escapeAdminHtml(row[0]) +
          "</td>" +
          "<td class='px-4 py-2.5 text-sm text-slate-700'>" +
          summaryText(row[1], 100) +
          "</td></tr>"
      );
    });
  }

  function openFooterEditModal() {
    syncFooterFormFromContent();
    $("#footer-edit-modal").removeClass("hidden");
    $("#ft-1").trigger("focus");
  }

  function closeFooterEditModal() {
    $("#footer-edit-modal").addClass("hidden");
    syncFooterFormFromContent();
  }

  function submitFooterEditModal() {
    content.home.footer = content.home.footer || {};
    content.home.footer.line1 = $("#ft-1").val().trim();
    content.home.footer.line2 = $("#ft-2").val().trim();
    content.home.footer.line3 = $("#ft-3").val().trim();
    renderFooterSummary();
    closeFooterEditModal();
    $("#save-status").text("已更新页脚");
  }

  function syncDdVideoFormFromDetail() {
    var id = $("#dd-id").val();
    if (!id || !content.designerDetails[id]) return;
    var d = content.designerDetails[id];
    $("#dd-vcover").val(d.videoCover || "");
    $("#dd-vsrc").val(d.videoSrc || "");
    $("#dd-vembed").val(d.videoEmbed || "");
  }

  function renderDdVideoSummary() {
    var tb = $("#dd-video-summary-tbody");
    if (!tb.length || !content) return;
    var id = $("#dd-id").val();
    if (!id || !content.designerDetails[id]) {
      tb.empty();
      return;
    }
    var d = content.designerDetails[id];
    var c = (d.videoCover || "").trim();
    var thumb = c
      ? '<img src="' + escapeAttrAdmin(c) + '" class="h-12 w-20 rounded border border-slate-100 bg-slate-50 object-cover" alt="" />'
      : '<span class="text-slate-400 text-xs">无</span>';
    tb.empty();
    tb.append(
      "<tr class='border-b border-slate-100'>" +
        "<td class='px-4 py-3 align-middle'>" +
        thumb +
        "</td>" +
        "<td class='max-w-xs px-4 py-3 align-middle text-xs text-slate-600'>" +
        summaryText(d.videoSrc, 48) +
        "</td>" +
        "<td class='max-w-xs px-4 py-3 align-middle text-xs text-slate-600'>" +
        summaryText(d.videoEmbed, 48) +
        "</td></tr>"
    );
  }

  function openDdVideoEditModal() {
    var id = $("#dd-id").val();
    if (!id || !content.designerDetails[id]) return;
    syncDdVideoFormFromDetail();
    $("#dd-video-edit-modal").removeClass("hidden");
    $("#dd-vcover").trigger("focus");
  }

  function closeDdVideoEditModal() {
    $("#dd-video-edit-modal").addClass("hidden");
    syncDdVideoFormFromDetail();
  }

  function submitDdVideoEditModal() {
    var id = $("#dd-id").val();
    if (!id || !content.designerDetails[id]) return;
    var d = content.designerDetails[id];
    d.videoCover = $("#dd-vcover").val().trim();
    d.videoSrc = $("#dd-vsrc").val().trim();
    d.videoEmbed = $("#dd-vembed").val().trim();
    renderDdVideoSummary();
    $("#dd-video-edit-modal").addClass("hidden");
    $("#save-status").text("已更新视频区");
  }

  function closeAllCrudModals() {
    if (!$("#banner-edit-modal").hasClass("hidden")) {
      dismissBannerEditModal();
      revertBannerFormFields();
    }
    if (!$("#mag-edit-modal").hasClass("hidden")) {
      dismissMagEditModal();
      revertMagFormFields();
    }
    if (!$("#rg-edit-modal").hasClass("hidden")) {
      dismissRgEditModal();
      revertRgFormFields();
    }
    if (!$("#rec-edit-modal").hasClass("hidden")) {
      $("#rec-edit-modal").addClass("hidden");
      syncRecommendFormFromContent();
    }
    if (!$("#studio-slide-edit-modal").hasClass("hidden")) {
      $("#studio-slide-edit-modal").addClass("hidden");
      syncStudioSlideFormFromContent();
    }
    if (!$("#footer-edit-modal").hasClass("hidden")) {
      $("#footer-edit-modal").addClass("hidden");
      syncFooterFormFromContent();
    }
    if (!$("#site-settings-edit-modal").hasClass("hidden")) closeSiteSettingsEditModal();
    if (!$("#dd-video-edit-modal").hasClass("hidden")) closeDdVideoEditModal();
  }

  function renderDesignersTable() {
    ensureContentShape();
    var tb = $("#designers-tbody");
    tb.empty();
    (content.home.designers || []).forEach(function (d, idx) {
      var tr = $(
        "<tr class='border-b border-slate-100 transition hover:bg-slate-50/90' data-d-idx='" +
          idx +
          "'>" +
          "<td class='py-3 pl-2 pr-1'><div class='flex flex-col gap-0.5'><button type='button' class='btn-d-up rounded p-1 text-slate-500 hover:bg-slate-200' title='上移'>↑</button><button type='button' class='btn-d-down rounded p-1 text-slate-500 hover:bg-slate-200' title='下移'>↓</button></div></td>" +
          "<td class='py-3 pr-2'><input type='text' class='dt-id w-full min-w-[4rem] rounded border border-slate-200 px-2 py-1.5 font-mono text-sm' /></td>" +
          "<td class='py-3 pr-2'><input type='text' class='dt-name w-full rounded border border-slate-200 px-2 py-1.5 text-sm' /></td>" +
          "<td class='py-3 pr-2'><div class='flex max-w-xs flex-wrap gap-1'><input type='text' class='dt-img min-w-0 flex-1 rounded border border-slate-200 px-2 py-1.5 text-xs' placeholder='图片 URL' />" +
          "<button type='button' class='btn-dt-img-asset shrink-0 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100'>图库</button>" +
          "<button type='button' class='btn-dt-img-local shrink-0 rounded border border-slate-300 bg-slate-50 px-1.5 py-1 text-[10px] font-semibold text-slate-800 hover:bg-slate-100'>本地</button></div></td>" +
          "<td class='py-3 pr-2'><textarea class='dt-intro w-full max-w-xs rounded border border-slate-200 px-2 py-1.5 text-xs' rows='2'></textarea></td>" +
          "<td class='py-3 pr-2'><div class='flex flex-col gap-1 sm:flex-row'>" +
          "<button type='button' class='btn-d-edit rounded bg-slate-800 px-2 py-1 text-xs text-white hover:bg-slate-700'>编辑详情</button>" +
          "<button type='button' class='btn-d-del rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50'>删除</button></div></td></tr>"
      );
      var iid = "meifa-dt-img-" + idx;
      tr.find(".dt-img").attr("id", iid);
      tr.find(".btn-dt-img-asset").attr("data-meifa-asset-for", "#" + iid);
      tr.find(".btn-dt-img-local").attr("data-meifa-upload-for", "#" + iid);
      tr.find(".dt-id").val(d.id || "");
      tr.find(".dt-name").val(d.name || "");
      tr.find(".dt-img").val(d.image || "");
      tr.find(".dt-intro").val(d.intro || "");
      tb.append(tr);
    });
  }

  function flushDesignersFromTable() {
    if (currentPanel !== "designers-manage" || !content) return;
    var oldIds = (content.home.designers || []).map(function (x) {
      return x && x.id;
    });
    var rows = [];
    $("#designers-tbody tr").each(function () {
      var tr = $(this);
      rows.push({
        id: tr.find(".dt-id").val().trim(),
        name: tr.find(".dt-name").val().trim(),
        image: tr.find(".dt-img").val().trim(),
        intro: tr.find(".dt-intro").val().trim(),
      });
    });
    rows.forEach(function (row, i) {
      var o = oldIds[i];
      var nid = row.id;
      if (o && nid && o !== nid && content.designerDetails[o] && !content.designerDetails[nid]) {
        content.designerDetails[nid] = content.designerDetails[o];
        delete content.designerDetails[o];
      }
    });
    content.home.designers = rows;
  }

  function flushBannersFromDom() {
    /* 轮播数据仅通过弹窗与排序写入 content.home.banners */
  }

  function flushMagazineFromDom(_designerId) {
    /* 杂志数据仅通过弹窗与排序写入 designerDetails[].magazine */
  }

  function renderCityTable() {
    var tb = $("#city-table-body");
    if (!tb.length || !fullCms) return;
    tb.empty();
    var list = (fullCms.cities || []).slice().sort(function (a, b) {
      return (a.sort || 0) - (b.sort || 0);
    });
    if (!list.length) {
      tb.append(
        '<tr><td colspan="5" class="px-4 py-10 text-center text-sm text-slate-500">暂无城市</td></tr>'
      );
      return;
    }
    list.forEach(function (c) {
      var isDefault = fullCms.defaultCityId === c.id;
      var tr = $(
        "<tr class='border-b border-slate-100 text-sm hover:bg-slate-50/90'>" +
          "<td class='py-3 pl-2 pr-1'><div class='flex flex-col gap-0.5'>" +
          '<button type="button" class="btn-city-up rounded p-1 text-slate-500 hover:bg-slate-200" title="上移">↑</button>' +
          '<button type="button" class="btn-city-down rounded p-1 text-slate-500 hover:bg-slate-200" title="下移">↓</button>' +
          "</div></td>" +
          "<td class='py-3 pr-3 font-medium text-slate-900'>" +
          escapeAdminHtml(c.name || "") +
          "</td>" +
          "<td class='py-3 font-mono text-xs text-slate-500'>" +
          escapeAdminHtml(c.id) +
          "</td>" +
          "<td class='py-3'>" +
          (isDefault
            ? '<span class="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">默认进入</span>'
            : '<button type="button" class="btn-city-default text-xs font-medium text-emerald-600 hover:underline">设为默认</button>') +
          "</td>" +
          "<td class='py-3 pr-2 text-right'>" +
          '<button type="button" class="btn-city-edit mr-2 rounded border border-slate-200 px-2 py-1 text-xs text-slate-700 hover:bg-slate-50">编辑</button>' +
          '<button type="button" class="btn-city-del rounded border border-red-200 px-2 py-1 text-xs text-red-700 hover:bg-red-50">删除</button>' +
          "</td></tr>"
      );
      tr.find(".btn-city-up, .btn-city-down, .btn-city-default, .btn-city-edit, .btn-city-del").attr("data-city-id", c.id);
      tb.append(tr);
    });
  }

  function escapeAdminHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function closeCityEditModal() {
    $("#city-edit-modal").addClass("hidden");
    $("#city-form-name").val("");
    $("#city-form-sort").val("");
    $("#city-form-custom-id").val("");
    $("#city-form-editing-id").val("");
    $("#city-form-custom-wrap").prop("open", false);
  }

  function openCityEditModalAdd() {
    $("#city-modal-title").text("新增城市");
    $("#city-form-editing-id").val("");
    $("#city-form-name").val("");
    var maxSort = 0;
    (fullCms.cities || []).forEach(function (x) {
      maxSort = Math.max(maxSort, x.sort || 0);
    });
    $("#city-form-sort").val(maxSort + 1);
    $("#city-form-custom-id").val("");
    $("#city-edit-modal").removeClass("hidden");
    $("#city-form-name").trigger("focus");
  }

  function openCityEditModalEdit(cityId) {
    var c = (fullCms.cities || []).find(function (x) {
      return x.id === cityId;
    });
    if (!c) return;
    $("#city-modal-title").text("编辑城市");
    $("#city-form-editing-id").val(c.id);
    $("#city-form-name").val(c.name || "");
    $("#city-form-sort").val(c.sort != null ? c.sort : 0);
    $("#city-form-custom-id").val("");
    $("#city-edit-modal").removeClass("hidden");
    $("#city-form-name").trigger("focus");
  }

  function submitCityEditModal() {
    if (!fullCms) return;
    var name = $("#city-form-name").val().trim();
    if (!name) return alert("请填写城市名称");
    var sortRaw = $("#city-form-sort").val().trim();
    var sort = sortRaw === "" ? 0 : parseInt(sortRaw, 10) || 0;
    var editingId = $("#city-form-editing-id").val().trim();

    if (editingId) {
      var city = (fullCms.cities || []).find(function (x) {
        return x.id === editingId;
      });
      if (!city) return;
      city.name = name;
      city.sort = sort;
      closeCityEditModal();
      renderCityTable();
      populateCitySelect();
      renderTree();
      $("#save-status").text("已更新城市");
      return;
    }

    var custom = sanitizeCustomCityId($("#city-form-custom-id").val());
    var newId = custom || uniqueCityIdForName(name, fullCms.cities);
    if (custom && (fullCms.cities || []).some(function (c) { return c.id === newId; })) {
      return alert("该自定义 ID 已被占用，请更换或留空由系统自动生成");
    }
    fullCms.cities = fullCms.cities || [];
    fullCms.cityContent = fullCms.cityContent || {};
    fullCms.cities.push({ id: newId, name: name, sort: sort });
    fullCms.cityContent[newId] = cloneCityContentTemplate();
    if (!fullCms.defaultCityId) fullCms.defaultCityId = newId;
    closeCityEditModal();
    renderCityTable();
    populateCitySelect();
    renderTree();
    $("#save-status").text("已新增城市「" + name + "」");
  }

  function moveCityOrder(cityId, delta) {
    if (!fullCms || !fullCms.cities) return;
    var list = fullCms.cities.slice().sort(function (a, b) {
      return (a.sort || 0) - (b.sort || 0);
    });
    var i = list.findIndex(function (c) {
      return c.id === cityId;
    });
    var j = i + delta;
    if (i < 0 || j < 0 || j >= list.length) return;
    var sa = list[i].sort != null ? list[i].sort : i;
    var sb = list[j].sort != null ? list[j].sort : j;
    list[i].sort = sb;
    list[j].sort = sa;
    renderCityTable();
    $("#save-status").text("已调整排序");
  }

  function renderTree() {
    var nav = $("#tree");
    nav.empty();
    BASE_TREE.forEach(function (folder) {
      var f = $('<div class="mb-1"></div>');
      var head = $(
        '<button type="button" class="folder-head flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-[13px] font-semibold text-slate-300 hover:bg-white/5"></button>'
      );
      head.append('<span class="text-slate-500">▼</span><span>' + folder.label + "</span>");
      f.append(head);
      var sub = $('<div class="mt-0.5 space-y-0.5 pl-1"></div>');
      folder.children.forEach(function (item) {
        var b = $('<button type="button" class="tree-leaf flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-[13px] text-slate-400"></button>');
        b.append("<span class='opacity-70'>" + (item.icon || "·") + "</span><span>" + item.label + "</span>");
        b.attr("data-panel", item.id);
        sub.append(b);
      });
      if (folder.label === "设计师") {
        (content && content.home && content.home.designers ? content.home.designers : []).forEach(function (d) {
          if (!d || !d.id) return;
          var b = $('<button type="button" class="tree-leaf flex w-full items-center gap-2 rounded-lg px-3 py-1.5 pl-5 text-left text-[12px] text-slate-500"></button>');
          b.append("<span class='opacity-50'>→</span><span>" + (d.name || d.id) + "</span>");
          b.attr("data-panel", "designer-detail");
          b.attr("data-designer-id", d.id);
          sub.append(b);
        });
      }
      f.append(sub);
      nav.append(f);
    });

    nav.off("click", ".folder-head").on("click", ".folder-head", function () {
      $(this).next().toggle();
      $(this)
        .find("span")
        .first()
        .text($(this).next().is(":visible") ? "▼" : "▶");
    });

    nav.off("click", ".tree-leaf").on("click", ".tree-leaf", function () {
      $(".tree-leaf").removeClass("active");
      $(this).addClass("active");
      var pid = $(this).data("panel");
      var did = $(this).data("designer-id");
      if (did) lastDesignerId = String(did);
      showPanel(pid, did);
    });
  }

  function hideAllPanels() {
    $(".panel").addClass("hidden");
  }

  function flushCurrentPanel() {
    if (!content || !fullCms) return;
    try {
      switch (currentPanel) {
        case "site-settings":
          fullCms.site = fullCms.site || {};
          fullCms.site.siteName = $("#site-name").val().trim();
          fullCms.site.companyName = $("#site-company").val().trim();
          fullCms.site.companyAddress = $("#site-address").val().trim();
          fullCms.site.companyPhone = $("#site-phone").val().trim();
          fullCms.site.copyrightText = $("#site-copy").val().trim();
          fullCms.site.supportLine = $("#site-support").val().trim();
          fullCms.site.icp = $("#site-icp").val().trim();
          break;
        case "city-mgmt":
          break;
        case "home-banners":
          flushBannersFromDom();
          break;
        case "home-recommend":
          content.home.recommend = content.home.recommend || {};
          content.home.recommend.cover = $("#rec-cover").val().trim();
          content.home.recommend.videoSrc = $("#rec-video").val().trim();
          content.home.recommend.videoEmbed = $("#rec-embed").val().trim();
          content.home.recommend.showRecommendSection = $("#rec-show-section").is(":checked");
          break;
        case "designers-manage":
          flushDesignersFromTable();
          ensureContentShape();
          content.home.designersHeading = $("#field-home-designers-title").val().trim();
          break;
        case "home-studio":
          flushStudiosFromDom();
          break;
        case "home-footer":
          content.home.footer = content.home.footer || {};
          content.home.footer.line1 = $("#ft-1").val().trim();
          content.home.footer.line2 = $("#ft-2").val().trim();
          content.home.footer.line3 = $("#ft-3").val().trim();
          break;
        case "designer-detail": {
          var id = $("#dd-id").val();
          if (!id || !content.designerDetails[id]) break;
          flushMagazineFromDom(id);
          var d = content.designerDetails[id];
          ensureDetailEditor();
          d.introHtml = $("#sn-detail").summernote("code");
          ensureReviewGalleryShape(d);
          d.reviewGallery.title = $("#rg-title").val().trim();
          d.magazineHeading = $("#dd-magazine-heading").val().trim();
          d.videoCover = $("#dd-vcover").val().trim();
          d.videoSrc = $("#dd-vsrc").val().trim();
          d.videoEmbed = $("#dd-vembed").val().trim();
          break;
        }
        case "page-project":
          ensureProjectEditor();
          content.pages.projectIntro.bodyHtml = $("#sn-project").summernote("code");
          break;
        case "page-contact":
          ensureContactEditor();
          content.pages.contactRecovery.bodyHtml = $("#sn-contact").summernote("code");
          break;
        default:
          break;
      }
    } catch (e) {
      console.warn(e);
    }
  }

  function formatDateLocalVisit(d) {
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }
  function visitStatsDefaultRange() {
    var end = new Date();
    var start = new Date();
    start.setDate(start.getDate() - 29);
    return { from: formatDateLocalVisit(start), to: formatDateLocalVisit(end) };
  }
  function destroyVisitStatsCharts() {
    if (visitStatsChartDaily) {
      try {
        visitStatsChartDaily.destroy();
      } catch (e) {}
      visitStatsChartDaily = null;
    }
    if (visitStatsChartCumulative) {
      try {
        visitStatsChartCumulative.destroy();
      } catch (e) {}
      visitStatsChartCumulative = null;
    }
  }

  /** dailyAsc: API 返回的 daily，日期升序 */
  function visitStatsRenderCharts(dailyAsc) {
    var emptyEl = $("#visit-stats-charts-empty");
    var cardD = $("#visit-stats-chart-card-daily");
    var cardC = $("#visit-stats-chart-card-cumulative");
    destroyVisitStatsCharts();
    if (typeof Chart === "undefined") {
      cardD.addClass("hidden");
      cardC.addClass("hidden");
      emptyEl
        .removeClass("hidden")
        .text("图表库未加载（需能访问 cdn.jsdelivr.net）。请检查网络后刷新后台页面。");
      return;
    }
    if (!dailyAsc || !dailyAsc.length) {
      cardD.addClass("hidden");
      cardC.addClass("hidden");
      emptyEl.removeClass("hidden").text("所选区间内暂无分日数据，无法绘制图表。");
      return;
    }
    emptyEl.addClass("hidden");
    cardD.removeClass("hidden");
    cardC.removeClass("hidden");

    var labels = dailyAsc.map(function (r) {
      var d = String(r.date || "");
      if (d.length >= 10) return d.slice(5);
      return d;
    });
    var counts = dailyAsc.map(function (r) {
      return Number(r.count) || 0;
    });
    var cum = [];
    var run = 0;
    counts.forEach(function (n) {
      run += n;
      cum.push(run);
    });

    var n = dailyAsc.length;
    var pointR = n > 60 ? 0 : n > 30 ? 2 : 4;
    var fontZh = {
      family: 'system-ui, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif',
      size: 11,
    };
    var ttCallbacks = {
      title: function (items) {
        if (!items || !items.length) return "";
        var row = dailyAsc[items[0].dataIndex];
        return row && row.date ? row.date : "";
      },
      label: function (ctx) {
        var v = ctx.parsed.y;
        if (ctx.dataset.label === "累计 PV") return "累计 " + v + " 次";
        return "当日 " + v + " 次";
      },
    };
    var commonOpts = {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "rgba(15, 23, 42, 0.92)",
          titleFont: fontZh,
          bodyFont: fontZh,
          padding: 10,
          cornerRadius: 8,
          callbacks: ttCallbacks,
        },
      },
      scales: {
        x: {
          grid: { color: "rgba(148, 163, 184, 0.25)" },
          ticks: {
            font: fontZh,
            maxRotation: 0,
            autoSkip: true,
            maxTicksLimit: 14,
          },
        },
        y: {
          beginAtZero: true,
          grid: { color: "rgba(148, 163, 184, 0.25)" },
          ticks: { font: fontZh, precision: 0 },
        },
      },
    };

    var elD = document.getElementById("visit-stats-chart-daily");
    var elC = document.getElementById("visit-stats-chart-cumulative");
    if (!elD || !elC) return;

    visitStatsChartDaily = new Chart(elD, {
      type: "line",
      data: {
        labels: labels,
        datasets: [
          {
            label: "日 PV",
            data: counts,
            borderColor: "rgb(79, 70, 229)",
            backgroundColor: "rgba(79, 70, 229, 0.12)",
            fill: true,
            tension: 0.35,
            pointRadius: pointR,
            pointHoverRadius: 6,
            borderWidth: 2,
          },
        ],
      },
      options: commonOpts,
    });

    visitStatsChartCumulative = new Chart(elC, {
      type: "line",
      data: {
        labels: labels,
        datasets: [
          {
            label: "累计 PV",
            data: cum,
            borderColor: "rgb(5, 150, 105)",
            backgroundColor: "rgba(5, 150, 105, 0.1)",
            fill: true,
            tension: 0.25,
            pointRadius: pointR,
            pointHoverRadius: 6,
            borderWidth: 2,
          },
        ],
      },
      options: commonOpts,
    });
  }

  function visitStatsApplyPreset(kind) {
    var now = new Date();
    var to = formatDateLocalVisit(now);
    var from;
    if (kind === 7) {
      var s7 = new Date(now);
      s7.setDate(s7.getDate() - 6);
      from = formatDateLocalVisit(s7);
    } else if (kind === 30) {
      var s30 = new Date(now);
      s30.setDate(s30.getDate() - 29);
      from = formatDateLocalVisit(s30);
    } else if (kind === "month") {
      from = formatDateLocalVisit(new Date(now.getFullYear(), now.getMonth(), 1));
    } else if (kind === "year") {
      from = formatDateLocalVisit(new Date(now.getFullYear(), 0, 1));
    } else {
      return;
    }
    $("#visit-stat-from").val(from);
    $("#visit-stat-to").val(to);
    renderVisitStats();
  }

  function renderVisitStats() {
    if (!$("#visit-stat-from").val() || !$("#visit-stat-to").val()) {
      var dr = visitStatsDefaultRange();
      $("#visit-stat-from").val(dr.from);
      $("#visit-stat-to").val(dr.to);
    }
    var from = $("#visit-stat-from").val();
    var to = $("#visit-stat-to").val();
    var qs = "?from=" + encodeURIComponent(from) + "&to=" + encodeURIComponent(to);
    $("#visit-stat-alltime").text("…");
    $("#visit-stat-today").text("…");
    $("#visit-stat-range-total").text("…");
    $("#visit-stat-range-avg").text("…");
    $("#visit-stat-range-label").text("");
    destroyVisitStatsCharts();
    $("#visit-stats-charts-empty").addClass("hidden");
    $("#visit-stats-chart-card-daily").removeClass("hidden");
    $("#visit-stats-chart-card-cumulative").removeClass("hidden");
    $("#visit-stat-byday-body").html(
      '<tr><td colspan="2" class="px-4 py-3 text-slate-500 text-sm">加载中…</td></tr>'
    );
    fetch("/api/stats/summary" + qs, { headers: authHeaders(), cache: "no-store" })
      .then(function (r) {
        if (r.status === 401) {
          redirectLogin();
          return null;
        }
        return r.json().then(function (j) {
          return { ok: r.ok, j: j };
        });
      })
      .then(function (w) {
        if (!w) return;
        if (!w.ok) {
          var msg = w.j && w.j.error ? String(w.j.error) : "加载失败";
          $("#visit-stat-alltime").text("—");
          $("#visit-stat-today").text("—");
          $("#visit-stat-range-total").text("—");
          $("#visit-stat-range-avg").text("—");
          $("#visit-stat-range-label").text("");
          destroyVisitStatsCharts();
          $("#visit-stats-chart-card-daily").addClass("hidden");
          $("#visit-stats-chart-card-cumulative").addClass("hidden");
          $("#visit-stats-charts-empty").removeClass("hidden").text(msg);
          $("#visit-stat-byday-body").html(
            '<tr><td colspan="2" class="px-4 py-3 text-red-600 text-sm">' +
              escapeAdminHtml(msg) +
              "</td></tr>"
          );
          return;
        }
        var j = w.j;
        $("#visit-stat-alltime").text(j.allTimeTotal != null ? String(j.allTimeTotal) : "0");
        $("#visit-stat-today").text(j.today != null ? String(j.today) : "0");
        $("#visit-stat-range-total").text(j.rangeTotal != null ? String(j.rangeTotal) : "0");
        $("#visit-stat-range-avg").text(j.avgPerDay != null ? String(j.avgPerDay) : "0");
        $("#visit-stat-range-label").text(
          "筛选区间：" +
            (j.rangeFrom || "") +
            " 至 " +
            (j.rangeTo || "") +
            "（共 " +
            (j.rangeDayCount != null ? String(j.rangeDayCount) : "0") +
            " 天）"
        );
        var tb = $("#visit-stat-byday-body");
        tb.empty();
        var rows = j.daily || [];
        if (!rows.length) {
          tb.append(
            '<tr><td colspan="2" class="px-4 py-3 text-slate-500 text-sm">暂无分日数据</td></tr>'
          );
          visitStatsRenderCharts([]);
          return;
        }
        visitStatsRenderCharts(rows);
        rows
          .slice()
          .reverse()
          .forEach(function (row, idx) {
            var c = Number(row.count) || 0;
            var tr = $("<tr></tr>");
            tr.addClass(idx % 2 === 0 ? "bg-white" : "bg-slate-50/70");
            tr.addClass("transition-colors hover:bg-indigo-50/50");
            tr.append(
              $('<td class="whitespace-nowrap px-4 py-2.5 text-slate-800 tabular-nums"></td>').text(
                row.date
              )
            );
            var tdN = $('<td class="px-4 py-2.5 text-right tabular-nums"></td>');
            if (c > 0) {
              tdN.append(
                $(
                  '<span class="inline-flex min-w-[2.25rem] justify-end rounded-full bg-emerald-50 px-2.5 py-0.5 text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200/70"></span>'
                ).text(String(c))
              );
            } else {
              tdN.append($('<span class="text-slate-400">0</span>'));
            }
            tr.append(tdN);
            tb.append(tr);
          });
      })
      .catch(function () {
        $("#visit-stat-alltime").text("—");
        $("#visit-stat-today").text("—");
        $("#visit-stat-range-total").text("—");
        $("#visit-stat-range-avg").text("—");
        $("#visit-stat-range-label").text("");
        destroyVisitStatsCharts();
        $("#visit-stats-chart-card-daily").addClass("hidden");
        $("#visit-stats-chart-card-cumulative").addClass("hidden");
        $("#visit-stats-charts-empty").removeClass("hidden").text("加载失败，请稍后重试。");
        $("#visit-stat-byday-body").html(
          '<tr><td colspan="2" class="px-4 py-3 text-red-600 text-sm">加载失败</td></tr>'
        );
      });
  }

  function showPanel(panelId, designerId) {
    flushCurrentPanel();
    currentPanel = panelId;
    hideAllPanels();
    var title =
      panelId === "designer-detail" && designerId
        ? "设计师详情 · " + designerId
        : PANEL_TITLES[panelId] || panelId;
    $("#panel-title").text(title);
    setBreadcrumb("Meifa CMS", title);

    if (panelId === "welcome") {
      $("#panel-welcome").removeClass("hidden");
      return;
    }

    var pid = "panel-" + panelId.replace(/\./g, "-");
    $("#" + pid).removeClass("hidden");

    if (panelId === "site-settings") {
      renderSiteSettingsSummary();
      syncSiteFormFromCms();
    }
    if (panelId === "city-mgmt") renderCityTable();
    if (panelId === "home-banners") rebuildBannerFields();
    if (panelId === "home-recommend") {
      renderRecommendSummary();
      syncRecommendFormFromContent();
    }
    if (panelId === "designers-manage") {
      ensureContentShape();
      $("#field-home-designers-title").val(content.home.designersHeading != null ? content.home.designersHeading : "设计师");
      renderDesignersTable();
    }
    if (panelId === "home-studio") renderStudioTable();
    if (panelId === "home-footer") {
      renderFooterSummary();
      syncFooterFormFromContent();
    }
    if (panelId === "designer-detail" && designerId) {
      if (!content.designerDetails[designerId]) content.designerDetails[designerId] = emptyDesignerDetail();
      $("#dd-id").val(designerId);
      $("#dd-id-label").text(designerId);
      ensureDetailEditor();
      var dd = content.designerDetails[designerId];
      ensureReviewGalleryShape(dd);
      if (dd.magazineHeading === undefined) dd.magazineHeading = "美发杂志";
      $("#dd-magazine-heading").val(dd.magazineHeading != null ? dd.magazineHeading : "美发杂志");
      $("#sn-detail").summernote("code", dd.introHtml || "");
      rebuildMagazineFields(designerId);
      rebuildReviewGalleryFields(designerId);
      syncDdVideoFormFromDetail();
      renderDdVideoSummary();
    }
    if (panelId === "page-project") {
      ensureProjectEditor();
      $("#sn-project").summernote("code", (content.pages.projectIntro && content.pages.projectIntro.bodyHtml) || "");
    }
    if (panelId === "page-contact") {
      ensureContactEditor();
      $("#sn-contact").summernote("code", (content.pages.contactRecovery && content.pages.contactRecovery.bodyHtml) || "");
    }
    if (panelId === "media-library-cats") {
      if (window.MeifaMediaCategoriesPanel) window.MeifaMediaCategoriesPanel.onShow();
    }
    if (panelId === "visit-stats") {
      renderVisitStats();
    }
  }

  function saveAll() {
    flushCurrentPanel();
    $("#save-status").text("保存中…");
    return fetch("/api/cms", {
      method: "PUT",
      headers: authHeaders(),
      cache: "no-store",
      body: JSON.stringify(fullCms),
    })
      .then(function (r) {
        if (r.status === 401) {
          redirectLogin();
          throw new Error("未登录");
        }
        if (!r.ok) return r.json().then(function (j) { throw new Error(j.error || "保存失败"); });
        $("#save-status").text("已保存 " + new Date().toLocaleTimeString());
        setTimeout(function () {
          $("#save-status").text("");
        }, 3000);
      })
      .catch(function (e) {
        $("#save-status").text(e.message || "保存失败");
      });
  }

  function addCitiesFromBatch() {
    if (!fullCms) return;
    var text = ($("#city-batch").val() || "").trim();
    if (!text) return;
    var chunks = text
      .split(/[\n,，;；]+/)
      .map(function (s) {
        return s.trim();
      })
      .filter(Boolean);
    fullCms.cities = fullCms.cities || [];
    fullCms.cityContent = fullCms.cityContent || {};
    var maxSort = 0;
    fullCms.cities.forEach(function (c) {
      maxSort = Math.max(maxSort, c.sort || 0);
    });
    var added = 0;
    chunks.forEach(function (line) {
      var name = line;
      var forcedId = null;
      if (line.indexOf("|") !== -1) {
        var parts = line.split("|");
        var rawHead = parts[0].trim();
        name = parts.slice(1).join("|").trim();
        if (rawHead) {
          forcedId = sanitizeCustomCityId(rawHead);
          if (!forcedId) return;
        }
      }
      if (!name) return;
      var id = forcedId || uniqueCityIdForName(name, fullCms.cities);
      if (fullCms.cities.some(function (c) { return c.id === id; })) return;
      maxSort += 1;
      fullCms.cities.push({ id: id, name: name, sort: maxSort });
      fullCms.cityContent[id] = cloneCityContentTemplate();
      added++;
    });
    if (added) {
      if (!fullCms.defaultCityId && fullCms.cities.length) {
        var sorted = fullCms.cities.slice().sort(function (a, b) {
          return (a.sort || 0) - (b.sort || 0);
        });
        fullCms.defaultCityId = sorted[0].id;
      }
      $("#city-batch").val("");
      renderCityTable();
      populateCitySelect();
      renderTree();
      $("#save-status").text("已批量添加 " + added + " 个城市");
    } else {
      alert("未能添加：名称重复、自定义 ID 无效或已存在。请检查每一行。");
    }
  }

  function bindDelegatedActions() {
    $(document)
      .off("click", "#btn-banner-add")
      .on("click", "#btn-banner-add", function () {
        ensureContentShape();
        openBannerEditModal(-1);
      });

    $(document)
      .off("click", ".btn-banner-row-del")
      .on("click", ".btn-banner-row-del", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("banner-index");
        if (!confirm("确定删除该横幅？")) return;
        content.home.banners.splice(i, 1);
        renderBannerTable();
        $("#save-status").text("已删除横幅");
      });

    $(document)
      .off("click", ".btn-banner-row-up")
      .on("click", ".btn-banner-row-up", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("banner-index");
        if (i <= 0) return;
        var t = content.home.banners[i - 1];
        content.home.banners[i - 1] = content.home.banners[i];
        content.home.banners[i] = t;
        renderBannerTable();
        $("#save-status").text("已调整排序");
      });

    $(document)
      .off("click", ".btn-banner-row-down")
      .on("click", ".btn-banner-row-down", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("banner-index");
        if (i >= content.home.banners.length - 1) return;
        var t = content.home.banners[i + 1];
        content.home.banners[i + 1] = content.home.banners[i];
        content.home.banners[i] = t;
        renderBannerTable();
        $("#save-status").text("已调整排序");
      });

    $(document)
      .off("click", ".btn-banner-row-edit")
      .on("click", ".btn-banner-row-edit", function () {
        var tr = $(this).closest("tr");
        openBannerEditModal(+tr.data("banner-index"));
      });

    $(document)
      .off("click", "#banner-edit-save, #banner-edit-cancel, #banner-edit-backdrop")
      .on("click", "#banner-edit-save", submitBannerEditModal)
      .on("click", "#banner-edit-cancel, #banner-edit-backdrop", function () {
        dismissBannerEditModal();
        revertBannerFormFields();
      });

    $(document)
      .off("click", "#btn-add-designer")
      .on("click", "#btn-add-designer", function () {
        flushCurrentPanel();
        ensureContentShape();
        var nid = nextDesignerId();
        content.home.designers.push({ id: nid, name: "新设计师", intro: "", image: "" });
        content.designerDetails[nid] = emptyDesignerDetail();
        renderDesignersTable();
        renderTree();
        $("#save-status").text("已新增设计师 " + nid);
      });

    $(document)
      .off("click", ".btn-d-del")
      .on("click", ".btn-d-del", function () {
        var tr = $(this).closest("tr");
        var idx = +tr.data("d-idx");
        var id = tr.find(".dt-id").val().trim();
        if (!confirm("确定删除列表项「" + (id || idx) + "」及其详情数据？")) return;
        flushDesignersFromTable();
        var cur = (content.home.designers || [])[idx];
        var rid = cur && cur.id;
        content.home.designers.splice(idx, 1);
        if (rid && content.designerDetails[rid]) delete content.designerDetails[rid];
        if (lastDesignerId === rid) lastDesignerId = (content.home.designers[0] && content.home.designers[0].id) || "";
        renderDesignersTable();
        renderTree();
      });

    $(document)
      .off("click", ".btn-d-up")
      .on("click", ".btn-d-up", function () {
        var tr = $(this).closest("tr");
        var idx = +tr.data("d-idx");
        if (idx <= 0) return;
        flushDesignersFromTable();
        var arr = content.home.designers;
        var t = arr[idx - 1];
        arr[idx - 1] = arr[idx];
        arr[idx] = t;
        renderDesignersTable();
        renderTree();
      });

    $(document)
      .off("click", ".btn-d-down")
      .on("click", ".btn-d-down", function () {
        var tr = $(this).closest("tr");
        var idx = +tr.data("d-idx");
        flushDesignersFromTable();
        var arr = content.home.designers;
        if (idx >= arr.length - 1) return;
        var t = arr[idx + 1];
        arr[idx + 1] = arr[idx];
        arr[idx] = t;
        renderDesignersTable();
        renderTree();
      });

    $(document)
      .off("click", ".btn-d-edit")
      .on("click", ".btn-d-edit", function () {
        var tr = $(this).closest("tr");
        var idx = +tr.data("d-idx");
        flushDesignersFromTable();
        var id = (content.home.designers[idx] && content.home.designers[idx].id) || "";
        if (!id) {
          alert("请先填写设计师 ID");
          return;
        }
        lastDesignerId = id;
        $(".tree-leaf").removeClass("active");
        showPanel("designer-detail", id);
      });

    $(document)
      .off("click", "#btn-mag-add")
      .on("click", "#btn-mag-add", function () {
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id]) return;
        ensureDetailEditor();
        content.designerDetails[id].introHtml = $("#sn-detail").summernote("code");
        openMagEditModal(-1);
      });

    $(document)
      .off("click", ".btn-mag-row-del")
      .on("click", ".btn-mag-row-del", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("mag-index");
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id]) return;
        if (!confirm("确定删除该杂志图位？")) return;
        content.designerDetails[id].magazine.splice(i, 1);
        renderMagazineTable(id);
        $("#save-status").text("已删除图位");
      });

    $(document)
      .off("click", ".btn-mag-row-up")
      .on("click", ".btn-mag-row-up", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("mag-index");
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id] || i <= 0) return;
        var arr = content.designerDetails[id].magazine;
        var t = arr[i - 1];
        arr[i - 1] = arr[i];
        arr[i] = t;
        renderMagazineTable(id);
        $("#save-status").text("已调整排序");
      });

    $(document)
      .off("click", ".btn-mag-row-down")
      .on("click", ".btn-mag-row-down", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("mag-index");
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id]) return;
        var arr = content.designerDetails[id].magazine;
        if (i >= arr.length - 1) return;
        var t = arr[i + 1];
        arr[i + 1] = arr[i];
        arr[i] = t;
        renderMagazineTable(id);
        $("#save-status").text("已调整排序");
      });

    $(document)
      .off("click", ".btn-mag-row-edit")
      .on("click", ".btn-mag-row-edit", function () {
        var tr = $(this).closest("tr");
        openMagEditModal(+tr.data("mag-index"));
      });

    $(document)
      .off("click", "#mag-edit-save, #mag-edit-cancel, #mag-edit-backdrop")
      .on("click", "#mag-edit-save", submitMagEditModal)
      .on("click", "#mag-edit-cancel, #mag-edit-backdrop", function () {
        dismissMagEditModal();
        revertMagFormFields();
      });

    $(document)
      .off("click", "#btn-rg-add")
      .on("click", "#btn-rg-add", function () {
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id]) return;
        ensureDetailEditor();
        content.designerDetails[id].introHtml = $("#sn-detail").summernote("code");
        openRgEditModal(-1);
      });

    $(document)
      .off("click", ".btn-rg-row-del")
      .on("click", ".btn-rg-row-del", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("rg-index");
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id]) return;
        ensureReviewGalleryShape(content.designerDetails[id]);
        if (!confirm("确定删除该截图？")) return;
        content.designerDetails[id].reviewGallery.photos.splice(i, 1);
        renderReviewGalleryTable(id);
        $("#save-status").text("已删除截图，正在写入服务器…");
        saveAll();
      });

    $(document)
      .off("click", ".btn-rg-row-up")
      .on("click", ".btn-rg-row-up", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("rg-index");
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id]) return;
        ensureReviewGalleryShape(content.designerDetails[id]);
        var arr = content.designerDetails[id].reviewGallery.photos;
        if (i <= 0) return;
        var t = arr[i - 1];
        arr[i - 1] = arr[i];
        arr[i] = t;
        renderReviewGalleryTable(id);
        $("#save-status").text("已调整排序，正在写入服务器…");
        saveAll();
      });

    $(document)
      .off("click", ".btn-rg-row-down")
      .on("click", ".btn-rg-row-down", function () {
        var tr = $(this).closest("tr");
        var i = +tr.data("rg-index");
        var id = $("#dd-id").val();
        if (!id || !content.designerDetails[id]) return;
        ensureReviewGalleryShape(content.designerDetails[id]);
        var arr = content.designerDetails[id].reviewGallery.photos;
        if (i >= arr.length - 1) return;
        var t = arr[i + 1];
        arr[i + 1] = arr[i];
        arr[i] = t;
        renderReviewGalleryTable(id);
        $("#save-status").text("已调整排序，正在写入服务器…");
        saveAll();
      });

    $(document)
      .off("click", ".btn-rg-row-edit")
      .on("click", ".btn-rg-row-edit", function () {
        var tr = $(this).closest("tr");
        openRgEditModal(+tr.data("rg-index"));
      });

    $(document)
      .off("click", "#rg-edit-save, #rg-edit-cancel, #rg-edit-backdrop")
      .on("click", "#rg-edit-save", submitRgEditModal)
      .on("click", "#rg-edit-cancel, #rg-edit-backdrop", function () {
        dismissRgEditModal();
        revertRgFormFields();
      });

    $(document)
      .off("click", "#btn-site-open-edit")
      .on("click", "#btn-site-open-edit", openSiteSettingsEditModal);
    $(document)
      .off("click", "#site-settings-edit-save, #site-settings-edit-cancel, #site-settings-edit-backdrop")
      .on("click", "#site-settings-edit-save", submitSiteSettingsEditModal)
      .on("click", "#site-settings-edit-cancel, #site-settings-edit-backdrop", closeSiteSettingsEditModal);

    $(document)
      .off("click", "#btn-rec-open-edit")
      .on("click", "#btn-rec-open-edit", openRecommendEditModal);
    $(document)
      .off("change", "#rec-show-section")
      .on("change", "#rec-show-section", function () {
        if (!content || !content.home) return;
        ensureContentShape();
        content.home.recommend.showRecommendSection = $(this).is(":checked");
        renderRecommendSummary();
        $("#save-status").text("已修改首页显示开关，请保存全部到服务器");
      });
    $(document)
      .off("click", "#rec-edit-save, #rec-edit-cancel, #rec-edit-backdrop")
      .on("click", "#rec-edit-save", submitRecommendEditModal)
      .on("click", "#rec-edit-cancel, #rec-edit-backdrop", closeRecommendEditModal);

    var meifaVideoUploadTarget = null;
    $(document)
      .off("click", "[data-meifa-video-upload-for]")
      .on("click", "[data-meifa-video-upload-for]", function () {
        meifaVideoUploadTarget = $(this).attr("data-meifa-video-upload-for");
        var $f = $("#meifa-inline-video-file");
        if (!$f.length) return;
        $f.val("");
        $f.trigger("click");
      });
    $(document)
      .off("change", "#meifa-inline-video-file")
      .on("change", "#meifa-inline-video-file", function () {
        var sel = meifaVideoUploadTarget;
        meifaVideoUploadTarget = null;
        var file = this.files && this.files[0];
        if (!file || !sel) return;
        $("#save-status").text("正在上传视频…");
        uploadFile(file).then(function (j) {
          if (j && j.error) {
            alert(j.error);
            $("#save-status").text("");
            return;
          }
          if (j && j.url) {
            $(sel)
              .val(j.url)
              .trigger("change");
            $("#save-status").text("视频已上传，请保存全部");
          }
        });
      });

    $(document)
      .off("click", "#btn-studio-add")
      .on("click", "#btn-studio-add", function () {
        openStudioSlideModal(-1);
      });
    $(document)
      .off("click", ".btn-studio-row-del")
      .on("click", ".btn-studio-row-del", function () {
        var tr = $(this).closest("tr[data-studio-index]");
        var i = parseInt(tr.attr("data-studio-index"), 10);
        if (isNaN(i) || !content.home.studio || !content.home.studio.slides) return;
        content.home.studio.slides.splice(i, 1);
        var first = content.home.studio.slides[0];
        content.home.studio.image = first ? first.image || "" : "";
        content.home.studio.caption = first ? first.caption || "" : "";
        renderStudioTable();
        $("#save-status").text("已删除工作室图");
      });
    $(document)
      .off("click", ".btn-studio-row-up")
      .on("click", ".btn-studio-row-up", function () {
        var tr = $(this).closest("tr[data-studio-index]");
        var i = parseInt(tr.attr("data-studio-index"), 10);
        var arr = (content.home.studio && content.home.studio.slides) || [];
        if (isNaN(i) || i <= 0 || i >= arr.length) return;
        var t = arr[i - 1];
        arr[i - 1] = arr[i];
        arr[i] = t;
        renderStudioTable();
        $("#save-status").text("已调整顺序");
      });
    $(document)
      .off("click", ".btn-studio-row-down")
      .on("click", ".btn-studio-row-down", function () {
        var tr = $(this).closest("tr[data-studio-index]");
        var i = parseInt(tr.attr("data-studio-index"), 10);
        var arr = (content.home.studio && content.home.studio.slides) || [];
        if (isNaN(i) || i < 0 || i >= arr.length - 1) return;
        var t = arr[i + 1];
        arr[i + 1] = arr[i];
        arr[i] = t;
        renderStudioTable();
        $("#save-status").text("已调整顺序");
      });
    $(document)
      .off("click", ".btn-studio-row-edit")
      .on("click", ".btn-studio-row-edit", function () {
        var tr = $(this).closest("tr[data-studio-index]");
        var i = parseInt(tr.attr("data-studio-index"), 10);
        if (isNaN(i)) return;
        openStudioSlideModal(i);
      });
    $(document)
      .off("click", "#studio-slide-edit-save, #studio-slide-edit-cancel, #studio-slide-edit-backdrop")
      .on("click", "#studio-slide-edit-save", submitStudioSlideModal)
      .on("click", "#studio-slide-edit-cancel, #studio-slide-edit-backdrop", dismissStudioSlideModal);

    $(document)
      .off("click", "#btn-footer-open-edit")
      .on("click", "#btn-footer-open-edit", openFooterEditModal);
    $(document)
      .off("click", "#footer-edit-save, #footer-edit-cancel, #footer-edit-backdrop")
      .on("click", "#footer-edit-save", submitFooterEditModal)
      .on("click", "#footer-edit-cancel, #footer-edit-backdrop", closeFooterEditModal);

    $(document)
      .off("click", "#btn-dd-video-open-edit")
      .on("click", "#btn-dd-video-open-edit", openDdVideoEditModal);
    $(document)
      .off("click", "#dd-video-edit-save, #dd-video-edit-cancel, #dd-video-edit-backdrop")
      .on("click", "#dd-video-edit-save", submitDdVideoEditModal)
      .on("click", "#dd-video-edit-cancel, #dd-video-edit-backdrop", closeDdVideoEditModal);

    $(document)
      .off("click", ".btn-city-del")
      .on("click", ".btn-city-del", function () {
        var cid = $(this).attr("data-city-id");
        var city = (fullCms.cities || []).find(function (c) {
          return c.id === cid;
        });
        var label = city && city.name ? city.name + "（" + cid + "）" : cid;
        if (!confirm("确定删除城市「" + label + "」及其全部页面数据？不可恢复。")) return;
        fullCms.cities = (fullCms.cities || []).filter(function (c) {
          return c.id !== cid;
        });
        delete fullCms.cityContent[cid];
        if (fullCms.defaultCityId === cid) {
          fullCms.defaultCityId = (fullCms.cities[0] && fullCms.cities[0].id) || "";
          if (!fullCms.defaultCityId && fullCms.cities.length) fullCms.defaultCityId = fullCms.cities[0].id;
        }
        if (editingCityId === cid) {
          editingCityId = fullCms.defaultCityId || (fullCms.cities[0] && fullCms.cities[0].id) || "";
          content = fullCms.cityContent[editingCityId];
          ensureContentShape();
        }
        renderCityTable();
        populateCitySelect();
        renderTree();
        $("#save-status").text("已删除城市");
      });

    $(document)
      .off("click", ".btn-city-edit")
      .on("click", ".btn-city-edit", function () {
        openCityEditModalEdit($(this).attr("data-city-id"));
      });

    $(document)
      .off("click", ".btn-city-up")
      .on("click", ".btn-city-up", function () {
        moveCityOrder($(this).attr("data-city-id"), -1);
      });

    $(document)
      .off("click", ".btn-city-down")
      .on("click", ".btn-city-down", function () {
        moveCityOrder($(this).attr("data-city-id"), 1);
      });

    $(document)
      .off("click", ".btn-city-default")
      .on("click", ".btn-city-default", function () {
        var cid = $(this).attr("data-city-id");
        fullCms.defaultCityId = cid;
        renderCityTable();
        $("#save-status").text("已设置默认城市");
      });

    $(document)
      .off("click", "#btn-city-open-add")
      .on("click", "#btn-city-open-add", function () {
        openCityEditModalAdd();
      });

    $(document)
      .off("click", "#city-edit-save")
      .on("click", "#city-edit-save", function () {
        submitCityEditModal();
      });

    $(document)
      .off("click", "#city-edit-cancel, #city-edit-backdrop")
      .on("click", "#city-edit-cancel, #city-edit-backdrop", function () {
        closeCityEditModal();
      });
  }

  function populateCitySelect() {
    var $s = $("#admin-city");
    if (!$s.length) return;
    $s.empty();
    var list = (fullCms.cities || []).slice().sort(function (a, b) {
      return (a.sort || 0) - (b.sort || 0);
    });
    list.forEach(function (c) {
      $s.append($("<option></option>").attr("value", c.id).text(c.name || c.id));
    });
    if (fullCms.cityContent && fullCms.cityContent[editingCityId]) {
      $s.val(editingCityId);
    } else if (list[0]) {
      editingCityId = list[0].id;
      content = fullCms.cityContent[editingCityId];
      $s.val(editingCityId);
    }
  }

  function switchEditingCity(newId) {
    if (!fullCms || !fullCms.cityContent[newId]) return;
    flushCurrentPanel();
    editingCityId = newId;
    content = fullCms.cityContent[editingCityId];
    ensureContentShape();
    populateCitySelect();
    renderTree();
    if (currentPanel === "designer-detail") {
      if (content.designerDetails[lastDesignerId]) showPanel("designer-detail", lastDesignerId);
      else showPanel("designers-manage");
    } else {
      showPanel(currentPanel);
    }
  }

  function boot() {
    if (!getToken()) {
      redirectLogin();
      return;
    }

    bindDelegatedActions();
    $(document).on("meifa-nav-panel", function (_e, panelId) {
      if (!panelId) return;
      showPanel(panelId);
      $(".tree-leaf").removeClass("active");
      $('.tree-leaf[data-panel="' + panelId + '"]').addClass("active");
    });
    $(document).on("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (!$("#city-edit-modal").hasClass("hidden")) {
        closeCityEditModal();
        return;
      }
      closeAllCrudModals();
    });
    $("#btn-save").on("click", saveAll);
    $("#admin-city").on("change", function () {
      switchEditingCity($(this).val());
    });
    $("#btn-logout").on("click", function () {
      fetch("/api/auth/logout", { method: "POST", headers: authHeaders() }).finally(function () {
        try {
          sessionStorage.removeItem(TOKEN_KEY);
        } catch (e) {}
        redirectLogin();
      });
    });
    $("#btn-city-add").on("click", addCitiesFromBatch);
    $("#btn-visit-refresh").on("click", renderVisitStats);
    $("#btn-visit-preset-7").on("click", function () {
      visitStatsApplyPreset(7);
    });
    $("#btn-visit-preset-30").on("click", function () {
      visitStatsApplyPreset(30);
    });
    $("#btn-visit-preset-month").on("click", function () {
      visitStatsApplyPreset("month");
    });
    $("#btn-visit-preset-year").on("click", function () {
      visitStatsApplyPreset("year");
    });
    $(document).on("change", "#site-front-gate-off", function () {
      $("#site-front-password").prop("disabled", $(this).is(":checked"));
    });

    fetch("/api/cms", { headers: authHeaders(), cache: "no-store" })
      .then(function (r) {
        if (r.status === 401) {
          redirectLogin();
          return null;
        }
        return r.json();
      })
      .then(function (data) {
        if (!data) return;
        fullCms = data;
        editingCityId = fullCms.defaultCityId || Object.keys(fullCms.cityContent || {})[0];
        content = fullCms.cityContent[editingCityId];
        if (!content) {
          $("#save-status").text("数据异常");
          return;
        }
        ensureContentShape();
        renderTree();
        populateCitySelect();
        setBreadcrumb("Meifa CMS", "工作台");
        showPanel("welcome");
      })
      .catch(function () {
        $("#save-status").text("加载失败");
      });
  }

  $(boot);
})();
