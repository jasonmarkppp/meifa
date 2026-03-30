/**
 * 前台：从 /api/content 拉取当前城市内容并渲染。
 * 每次请求使用 cache: no-store + 时间戳参数，避免浏览器或反向代理返回旧 JSON。
 */
(function () {
  var bannerSwiper = null;
  var studioSwiper = null;

  function destroySwiper(inst) {
    if (inst && typeof inst.destroy === "function") {
      try {
        inst.destroy(true, true);
      } catch (e) {}
    }
    return null;
  }

  function contentUrl() {
    var cid = (window.MeifaCity && MeifaCity.getCityId()) || "";
    return "/api/content?city=" + encodeURIComponent(cid) + "&_=" + Date.now();
  }

  async function loadContent() {
    var r = await fetch(contentUrl(), {
      cache: "no-store",
      credentials: "same-origin",
    });
    if (!r.ok) return null;
    return r.json();
  }

  function applyFooter(home) {
    var foot = (home && home.footer) || {};
    document.querySelectorAll("[data-footer-line]").forEach(function (el) {
      var k = el.getAttribute("data-footer-line");
      if (k === "line1") el.textContent = foot.line1 || "";
      if (k === "line2") el.textContent = foot.line2 || "";
      if (k === "line3") el.textContent = foot.line3 || "";
    });
  }

  function escapeHtml(s) {
    var d = document.createElement("div");
    d.textContent = s;
    return d.innerHTML;
  }

  function escapeAttr(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;");
  }

  function buildDesignerCards(home) {
    var root = document.getElementById("designer-cards-root");
    if (!root) return;
    var designers = (home && home.designers) || [];
    root.innerHTML = "";
    designers.forEach(function (d) {
      var id = String(d.id || "");
      var li = document.createElement("li");
      li.className = "break-inside-avoid mb-3";
      var href = "designer-detail.html?id=" + encodeURIComponent(id);
      if (window.MeifaCity && MeifaCity.withCityQuery) href = MeifaCity.withCityQuery(href);
      var a = document.createElement("a");
      a.href = href;
      a.className =
        "block rounded-xl overflow-hidden border border-gray-100 bg-white shadow-sm active:scale-[0.99] transition";
      a.innerHTML =
        '<div class="aspect-[4/5] bg-gray-100 overflow-hidden">' +
        '<img class="w-full h-full object-cover" alt="" src="' +
        escapeAttr(d.image || "") +
        '" loading="lazy" />' +
        "</div>" +
        '<div class="p-2.5">' +
        '<p class="text-[13px] font-semibold text-gray-900 leading-snug">' +
        escapeHtml(d.name || "") +
        "</p>" +
        '<p class="mt-1 text-[11px] text-gray-600 line-clamp-2 leading-relaxed">' +
        escapeHtml(d.intro || "") +
        "</p>" +
        "</div>";
      li.appendChild(a);
      root.appendChild(li);
    });
  }

  function studioSlideList(home) {
    var st = (home && home.studio) || {};
    if (st.slides && st.slides.length) return st.slides;
    if ((st.image || "").trim()) return [{ image: String(st.image).trim(), caption: st.caption || "" }];
    return [];
  }

  function applyHome(data) {
    var home = data.home || {};
    applyFooter(home);

    var wrap = document.querySelector(".mySwiper .swiper-wrapper");
    if (wrap) {
      wrap.innerHTML = "";
      (home.banners || []).forEach(function (b) {
        var slide = document.createElement("div");
        slide.className = "swiper-slide";
        var src = b.src || "";
        var alt = b.alt || "";
        var href = (b.href || "").trim();
        var inner;
        if (href) {
          inner =
            '<a href="' +
            escapeAttr(href) +
            '"' +
            (b.openInNewTab !== false ? ' target="_blank" rel="noopener noreferrer"' : "") +
            ' class="block h-full w-full">' +
            '<img class="h-full w-full object-cover" src="' +
            escapeAttr(src) +
            '" alt="' +
            escapeAttr(alt) +
            '" />' +
            "</a>";
        } else {
          inner =
            '<div class="h-full w-full">' +
            '<img class="h-full w-full object-cover" src="' +
            escapeAttr(src) +
            '" alt="' +
            escapeAttr(alt) +
            '" />' +
            "</div>";
        }
        slide.innerHTML = inner;
        wrap.appendChild(slide);
      });
    }

    bannerSwiper = destroySwiper(bannerSwiper);
    var bn = (home.banners || []).length;
    var bannerEl = document.querySelector(".mySwiper");
    if (bannerEl && typeof Swiper !== "undefined" && bn > 0) {
      bannerSwiper = new Swiper(bannerEl, {
        loop: bn > 1,
        pagination: { el: bannerEl.querySelector(".swiper-pagination"), clickable: true },
      });
    }

    var rec = home.recommend || {};
    var secRec = document.getElementById("section-recommend");
    var showRecommend = rec.showRecommendSection !== false;
    if (secRec) {
      if (showRecommend) {
        secRec.classList.remove("hidden");
        secRec.removeAttribute("aria-hidden");
      } else {
        secRec.classList.add("hidden");
        secRec.setAttribute("aria-hidden", "true");
      }
    }
    var openVideo = document.getElementById("openVideo");
    var cov = document.getElementById("recommend-cover-img");
    if (showRecommend && cov && rec.cover) cov.src = rec.cover;
    if (openVideo) {
      openVideo.dataset.videoSrc = rec.videoSrc || "";
      openVideo.dataset.videoEmbed = rec.videoEmbed || "";
    }

    var designersTitleEl = document.getElementById("home-designers-section-title");
    if (designersTitleEl) {
      designersTitleEl.textContent = ((home.designersHeading || "").trim() || "设计师");
    }

    buildDesignerCards(home);

    var slides = studioSlideList(home);
    var studioWrap = document.querySelector(".studioSwiper .swiper-wrapper");
    if (studioWrap) {
      studioWrap.innerHTML = "";
      slides.forEach(function (s) {
        var slide = document.createElement("div");
        slide.className = "swiper-slide";
        slide.innerHTML =
          '<div class="relative h-full w-full">' +
          '<img class="h-full w-full object-cover" src="' +
          escapeAttr(s.image || "") +
          '" alt="" loading="lazy" />' +
          (s.caption
            ? '<div class="absolute bottom-0 left-0 right-0 bg-black/45 px-2 py-1.5 text-center text-[11px] text-white">' +
              escapeHtml(s.caption) +
              "</div>"
            : "") +
          "</div>";
        studioWrap.appendChild(slide);
      });
    }

    studioSwiper = destroySwiper(studioSwiper);
    var studioEl = document.querySelector(".studioSwiper");
    if (studioEl && typeof Swiper !== "undefined" && slides.length > 0) {
      studioSwiper = new Swiper(studioEl, {
        loop: slides.length > 1,
        pagination: { el: studioEl.querySelector(".studio-swiper-pagination"), clickable: true },
      });
    }
  }

  async function bootstrapHome() {
    var data = await loadContent();
    if (data) applyHome(data);
  }

  async function reloadHome() {
    await bootstrapHome();
  }

  async function bootstrapProjectPage() {
    var data = await loadContent();
    if (!data) return;
    applyFooter(data.home || {});
    var el = document.getElementById("page-body");
    if (el) {
      var html = (((data.pages || {}).projectIntro || {}).bodyHtml || "").trim();
      el.innerHTML =
        html ||
        '<p class="text-gray-500 text-sm">暂无内容，请在后台编辑「项目说明」。</p>';
    }
  }

  async function bootstrapContactPage() {
    var data = await loadContent();
    if (!data) return;
    applyFooter(data.home || {});
    var el = document.getElementById("page-body");
    if (el) {
      var html = (((data.pages || {}).contactRecovery || {}).bodyHtml || "").trim();
      el.innerHTML =
        html ||
        '<p class="text-gray-500 text-sm">暂无内容，请在后台编辑「失联找回」。</p>';
    }
  }

  async function reloadDesignerDetail() {
    var id = new URLSearchParams(location.search).get("id") || "1";
    var c = await loadContent();
    if (c) applyDesignerDetail(c, id);
  }

  async function reloadReviewGalleryPage() {
    var id = new URLSearchParams(location.search).get("id") || "1";
    var c = await loadContent();
    if (c) applyReviewGalleryPage(c, id);
  }

  function applyReviewGalleryPage(payload, designerId) {
    var id = String(designerId || "").trim();
    var d = resolveDesignerDetail(payload.designerDetails, id);
    var rgData = (d.reviewGallery && typeof d.reviewGallery === "object") ? d.reviewGallery : {};
    var rgPhotos = Array.isArray(rgData.photos) ? rgData.photos : [];
    var usableRg = rgPhotos.filter(function (p) {
      return p && ((p.full || "").trim() || (p.thumb || "").trim());
    });
    var title = ((rgData.title || "").trim() || "客人好评");
    var titleEl = document.getElementById("review-gallery-page-title");
    var subEl = document.getElementById("review-gallery-page-sub");
    var root = document.getElementById("review-gallery-page-root");
    var emptyEl = document.getElementById("review-gallery-page-empty");
    if (titleEl) titleEl.textContent = title;
    if (subEl) {
      if (usableRg.length) {
        subEl.textContent = "共 " + usableRg.length + " 张";
        subEl.classList.remove("hidden");
      } else {
        subEl.classList.add("hidden");
      }
    }
    try {
      document.title = title;
    } catch (e) {}
    if (root) {
      root.innerHTML = "";
      if (!usableRg.length) {
        root.classList.add("hidden");
        if (emptyEl) emptyEl.classList.remove("hidden");
      } else {
        root.classList.remove("hidden");
        if (emptyEl) emptyEl.classList.add("hidden");
        usableRg.forEach(function (p) {
          var full = (p.full || p.thumb || "").trim();
          var thumb = (p.thumb || p.full || "").trim();
          if (!full) return;
          var fig = document.createElement("figure");
          fig.className =
            "relative aspect-square overflow-hidden rounded-lg border border-gray-100/90 bg-gray-100 shadow-[0_1px_2px_rgba(0,0,0,0.04)]";
          var btn = document.createElement("button");
          btn.type = "button";
          btn.className = "block h-full w-full text-left outline-none ring-offset-2 focus-visible:ring-2 focus-visible:ring-rose-brand/40";
          btn.setAttribute("data-lightbox-src", full);
          var img = document.createElement("img");
          img.className = "h-full w-full object-cover";
          img.src = thumb || full;
          img.alt = "";
          img.loading = "lazy";
          img.decoding = "async";
          btn.appendChild(img);
          fig.appendChild(btn);
          root.appendChild(fig);
        });
      }
    }
  }

  function attachLiveRefresh() {
    var mode = document.body && document.body.getAttribute("data-meifa-refresh");
    if (!mode) return;
    var timer = null;
    function run() {
      if (mode === "home") reloadHome();
      else if (mode === "designer") reloadDesignerDetail();
      else if (mode === "review-gallery") reloadReviewGalleryPage();
      else if (mode === "project") bootstrapProjectPage();
      else if (mode === "contact") bootstrapContactPage();
    }
    function runDebounced() {
      clearTimeout(timer);
      timer = setTimeout(run, 200);
    }
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) runDebounced();
    });
    window.addEventListener("pageshow", function (ev) {
      if (ev.persisted) runDebounced();
    });
  }

  function resolveDesignerDetail(designerDetails, rawId) {
    var dd = designerDetails || {};
    var s = String(rawId || "").trim();
    if (dd[s]) return dd[s];
    var n = parseInt(s, 10);
    if (!isNaN(n) && Object.prototype.hasOwnProperty.call(dd, String(n))) return dd[String(n)];
    return {};
  }

  function reviewGalleryPageHref(designerId) {
    var id = encodeURIComponent(String(designerId || "").trim() || "1");
    var h = "review-gallery.html?id=" + id;
    if (window.MeifaCity && typeof MeifaCity.withCityQuery === "function") {
      h = MeifaCity.withCityQuery(h);
    }
    return h;
  }

  function applyDesignerDetail(payload, designerId) {
    var id = String(designerId || "").trim();
    var d = resolveDesignerDetail(payload.designerDetails, id);
    applyFooter(payload.home || {});

    var body = document.getElementById("cms-intro-body");
    var fb = document.getElementById("cms-intro-fallback");
    var hint = document.getElementById("designerIdHint");
    var lines = document.querySelector(".cms-intro-lines");
    var html = (d.introHtml || "").trim();
    if (body) {
      if (html) {
        body.innerHTML = html;
        body.classList.remove("hidden");
        if (fb) fb.classList.add("hidden");
      } else {
        body.innerHTML = "";
        body.classList.add("hidden");
        if (fb) fb.classList.remove("hidden");
      }
    }
    if (lines) lines.classList.toggle("hidden", !!html);
    if (hint) hint.textContent = id ? "设计师编号：" + id : "";

    var magHeadingEl = document.getElementById("designer-magazine-section-title");
    if (magHeadingEl) {
      magHeadingEl.textContent = ((d.magazineHeading || "").trim() || "美发杂志");
    }

    var rgHref = reviewGalleryPageHref(id);

    var magRoot = document.getElementById("magazine-slots-root");
    if (magRoot) {
      magRoot.innerHTML = "";
      var mag = d.magazine || [];
      var lastIdx = mag.length - 1;
      mag.forEach(function (m, idx) {
        var li = document.createElement("li");
        var thumb = m.thumb || m.full || "";
        var zoomSrc = ((m.full || m.thumb || "") + "").trim() || thumb;
        var inner =
          '<div class="aspect-[3/4] bg-gray-200">' +
          '<img class="w-full h-full object-cover" src="' +
          escapeAttr(thumb) +
          '" alt="' +
          escapeAttr(m.caption || "") +
          '" loading="lazy" />' +
          "</div>" +
          (m.caption
            ? '<p class="mt-1.5 text-[11px] text-gray-700 line-clamp-2 px-0.5">' + escapeHtml(m.caption) + "</p>"
            : "");
        var wrapClass =
          "block w-full text-left rounded-lg overflow-hidden border border-gray-100 bg-gray-50 active:scale-[0.99] transition";
        if (idx === lastIdx && lastIdx >= 0) {
          li.innerHTML =
            '<a href="' +
            escapeAttr(rgHref) +
            '" class="' +
            wrapClass +
            '" aria-label="进入客人好评图册">' +
            inner +
            "</a>";
        } else {
          li.innerHTML =
            '<button type="button" data-magazine-lightbox="' +
            escapeAttr(zoomSrc) +
            '" class="' +
            wrapClass +
            ' cursor-pointer p-0 font-[inherit]" aria-label="查看大图">' +
            inner +
            "</button>";
        }
        magRoot.appendChild(li);
      });
    }

    var openBtn = document.getElementById("openDetailVideo");
    var cover = document.getElementById("detail-video-cover");
    if (openBtn) {
      openBtn.dataset.videoSrc = d.videoSrc || "";
      openBtn.dataset.videoEmbed = d.videoEmbed || "";
    }
    if (cover && d.videoCover) cover.src = d.videoCover;
  }

  window.MeifaSite = {
    loadContent: loadContent,
    applyHome: applyHome,
    bootstrapHome: bootstrapHome,
    reloadHome: reloadHome,
    applyDesignerDetail: applyDesignerDetail,
    bootstrapProjectPage: bootstrapProjectPage,
    bootstrapContactPage: bootstrapContactPage,
    reloadDesignerDetail: reloadDesignerDetail,
    reloadReviewGalleryPage: reloadReviewGalleryPage,
  };

  attachLiveRefresh();
})();
