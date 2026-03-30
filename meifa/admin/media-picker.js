/* global $ */
(function () {
  var TOKEN_KEY = "meifa_admin_token";

  var snContext = null;
  var sn$el = null;
  var alignMode = "none";
  var urlPickCallback = null;
  var activeCatId = "__all__";
  var lastCategories = [];

  function getToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  function authJsonHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: "Bearer " + getToken(),
    };
  }

  function authUploadHeaders() {
    return { Authorization: "Bearer " + getToken() };
  }

  function escapeAttr(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/"/g, "&quot;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  }

  function buildImgHtml(url, align) {
    var style;
    switch (align) {
      case "left":
        style = "float:left;margin:0 12px 8px 0;max-width:100%;height:auto;";
        break;
      case "right":
        style = "float:right;margin:0 0 8px 12px;max-width:100%;height:auto;";
        break;
      case "center":
        style = "display:block;margin:12px auto;max-width:100%;height:auto;";
        break;
      default:
        style = "max-width:100%;height:auto;display:block;";
        break;
    }
    return '<img src="' + escapeAttr(url) + '" alt="" style="' + style + '" />';
  }

  function $modal() {
    return $("#meifa-media-modal");
  }

  function isUrlPickMode() {
    return typeof urlPickCallback === "function";
  }

  function setTab(name) {
    $modal().find("[data-meifa-tab]").addClass("hidden");
    $modal().find('[data-meifa-tab="' + name + '"]').removeClass("hidden");
    $modal().find("[data-meifa-tab-btn]").removeClass("border-emerald-600 text-emerald-700 font-semibold").addClass("border-transparent text-slate-500");
    $modal().find('[data-meifa-tab-btn="' + name + '"]').removeClass("border-transparent text-slate-500").addClass("border-emerald-600 text-emerald-700 font-semibold");
  }

  function closeModal() {
    $modal().addClass("hidden");
    snContext = null;
    sn$el = null;
    urlPickCallback = null;
  }

  function applySelection(url) {
    if (isUrlPickMode()) {
      try {
        urlPickCallback(url);
      } catch (e) {}
      closeModal();
      return;
    }
    var html = buildImgHtml(url, alignMode);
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
      } catch (e2) {
        try {
          snContext.invoke("insertImage", url);
          done = true;
        } catch (e3) {}
      }
    }
    if (!done && sn$el && sn$el.length) {
      try {
        sn$el.summernote("pasteHTML", html);
        done = true;
      } catch (e4) {
        try {
          sn$el.summernote("insertImage", url);
        } catch (e5) {}
      }
    }
    closeModal();
  }

  function fetchMedia(catId) {
    var q = catId && catId !== "__all__" ? "?categoryId=" + encodeURIComponent(catId) : "";
    return fetch("/api/media" + q, { headers: { Authorization: "Bearer " + getToken() } }).then(function (r) {
      if (r.status === 401) throw new Error("未登录");
      return r.json();
    });
  }

  function pickerSidebarRows(list) {
    var visible = (list || []).filter(function (c) {
      return c.visible !== false;
    });
    var visId = {};
    visible.forEach(function (c) {
      visId[c.id] = true;
    });
    var byParent = {};
    visible.forEach(function (c) {
      var p = c.parentId && visId[c.parentId] ? c.parentId : "";
      if (!byParent[p]) byParent[p] = [];
      byParent[p].push(c);
    });
    Object.keys(byParent).forEach(function (k) {
      byParent[k].sort(function (a, b) {
        return (a.sort || 0) - (b.sort || 0);
      });
    });
    var out = [];
    function walk(pid, depth) {
      (byParent[pid] || []).forEach(function (c) {
        out.push({ cat: c, depth: depth });
        walk(c.id, depth + 1);
      });
    }
    walk("", 0);
    return out;
  }

  function fillUploadCategorySelect(categories) {
    var sel = $("#meifa-upload-category");
    if (!sel.length) return;
    sel.empty();
    pickerSidebarRows(categories || []).forEach(function (row) {
      var c = row.cat;
      var pad = row.depth ? new Array(row.depth + 1).join("　") + " " : "";
      sel.append($("<option></option>").attr("value", c.id).text(pad + c.name));
    });
  }

  function renderCategorySidebar(categories) {
    lastCategories = categories || [];
    var list = $("#meifa-cat-list");
    if (!list.length) return;
    list.empty();
    pickerSidebarRows(lastCategories).forEach(function (row) {
      var c = row.cat;
      var btn = $(
        '<button type="button" class="meifa-cat-filter w-full rounded-lg px-2 py-1.5 text-left text-xs text-slate-600 hover:bg-slate-100"></button>'
      );
      btn.attr("data-cat-id", c.id);
      var pad = row.depth ? new Array(row.depth + 1).join("·") + " " : "";
      btn.text(pad + c.name);
      if (activeCatId === c.id) btn.addClass("bg-emerald-100 font-semibold text-emerald-900");
      list.append(btn);
    });
  }

  function setActiveCategory(catId) {
    activeCatId = catId || "__all__";
    $("#meifa-cat-all").toggleClass("bg-emerald-100 font-semibold text-emerald-900", activeCatId === "__all__");
    $("#meifa-cat-list .meifa-cat-filter").each(function () {
      var id = $(this).attr("data-cat-id");
      $(this).toggleClass("bg-emerald-100 font-semibold text-emerald-900", id === activeCatId);
    });
  }

  var assignTarget = { name: "" };

  function openAssignCat(it) {
    assignTarget.name = it.name;
    $("#meifa-assign-cat-filename").text(it.name);
    var sel = $("#meifa-assign-cat-select");
    sel.empty();
    (lastCategories || []).forEach(function (c) {
      sel.append($("<option></option>").attr("value", c.id).text(c.name + " · " + c.id));
    });
    sel.val(it.categoryId || "uncategorized");
    $("#meifa-assign-cat-modal").removeClass("hidden");
  }

  function closeAssignCat() {
    assignTarget.name = "";
    $("#meifa-assign-cat-modal").addClass("hidden");
  }

  function isVideoFilename(name) {
    return /\.(mp4|webm|ogg|mov|m4v|mkv)$/i.test(name || "");
  }

  function renderGrid(items) {
    var wrap = $("#meifa-media-grid");
    wrap.empty();
    if (!items || !items.length) {
      wrap.append('<p class="col-span-full py-8 text-center text-sm text-slate-500">此分类下暂无图片或视频</p>');
      return;
    }
    items.forEach(function (it) {
      var cap = (it.title || it.categoryName || "").trim();
      var thumb = isVideoFilename(it.name)
        ? '<video src="' +
          escapeAttr(it.url) +
          '" class="pointer-events-none h-full w-full object-cover bg-black" muted playsinline preload="metadata"></video>' +
          '<span class="pointer-events-none absolute left-1 top-1 rounded bg-black/60 px-1 py-0.5 text-[9px] text-white">视频</span>'
        : '<img src="' +
          escapeAttr(it.url) +
          '" class="h-full w-full object-cover" alt="" loading="lazy"/>';
      var card = $(
        '<div class="group relative aspect-square cursor-pointer overflow-hidden rounded-lg border border-slate-200 bg-slate-50 hover:ring-2 hover:ring-emerald-500" data-name="' +
          escapeAttr(it.name) +
          '">' +
          thumb +
          (cap
            ? '<div class="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/50 px-1 py-0.5 text-[10px] text-white">' +
              escapeAttr(cap) +
              "</div>"
            : "") +
          '<div class="absolute inset-x-0 bottom-0 flex flex-wrap justify-center gap-0.5 bg-black/55 p-1 opacity-0 transition group-hover:opacity-100">' +
          '<button type="button" class="meifa-media-cat rounded bg-white/90 px-1 py-0.5 text-[10px] text-slate-800">分类</button>' +
          '<button type="button" class="meifa-media-title rounded bg-white/90 px-1 py-0.5 text-[10px] text-slate-800">备注</button>' +
          '<button type="button" class="meifa-media-rename rounded bg-white/90 px-1 py-0.5 text-[10px] text-slate-800">改名</button>' +
          '<button type="button" class="meifa-media-del rounded bg-red-600 px-1 py-0.5 text-[10px] text-white">删除</button>' +
          "</div></div>"
      );
      card.on("click", function (e) {
        if ($(e.target).closest(".meifa-media-rename, .meifa-media-del, .meifa-media-cat, .meifa-media-title").length) return;
        applySelection(it.url);
      });
      card.find(".meifa-media-del").on("click", function (e) {
        e.stopPropagation();
        if (!confirm("确定删除该文件？")) return;
        fetch("/api/media", {
          method: "DELETE",
          headers: authJsonHeaders(),
          body: JSON.stringify({ name: it.name }),
        })
          .then(function (r) {
            return r.json().then(function (j) {
              if (!r.ok) throw new Error(j.error || "删除失败");
              return j;
            });
          })
          .then(function () {
            loadOnlineData();
          })
          .catch(function (err) {
            alert(err.message || "删除失败");
          });
      });
      card.find(".meifa-media-rename").on("click", function (e) {
        e.stopPropagation();
        var nn = prompt("新文件名（须含扩展名）", it.name);
        if (!nn || nn === it.name) return;
        fetch("/api/media", {
          method: "PUT",
          headers: authJsonHeaders(),
          body: JSON.stringify({ oldName: it.name, newName: nn.trim() }),
        })
          .then(function (r) {
            return r.json().then(function (j) {
              if (!r.ok) throw new Error(j.error || "重命名失败");
              return j;
            });
          })
          .then(function () {
            loadOnlineData();
          })
          .catch(function (err) {
            alert(err.message || "重命名失败");
          });
      });
      card.find(".meifa-media-cat").on("click", function (e) {
        e.stopPropagation();
        if (!lastCategories.length) return;
        openAssignCat(it);
      });
      card.find(".meifa-media-title").on("click", function (e) {
        e.stopPropagation();
        var t = prompt("备注（显示在缩略图底部）", it.title || "");
        if (t == null) return;
        fetch("/api/media/item", {
          method: "PATCH",
          headers: authJsonHeaders(),
          body: JSON.stringify({ name: it.name, title: t.trim() }),
        })
          .then(function (r) {
            return r.json().then(function (j) {
              if (!r.ok) throw new Error(j.error || "更新失败");
            });
          })
          .then(function () {
            loadOnlineData();
          })
          .catch(function (err) {
            alert(err.message || "更新失败");
          });
      });
      wrap.append(card);
    });
  }

  function loadOnlineData() {
    fetchMedia(activeCatId)
      .then(function (d) {
        fillUploadCategorySelect(d.categories);
        renderCategorySidebar(d.categories);
        setActiveCategory(activeCatId);
        renderGrid(d.items || []);
      })
      .catch(function () {
        $("#meifa-media-grid").html('<p class="col-span-full text-sm text-red-600">加载失败</p>');
      });
  }

  function bindOnce() {
    var m = $modal();
    if (m.data("meifa-bound")) return;
    m.data("meifa-bound", 1);

    m.find("#meifa-media-close, #meifa-media-backdrop").on("click", closeModal);
    m.find("[data-meifa-tab-btn]").on("click", function () {
      var t = $(this).attr("data-meifa-tab-btn");
      setTab(t);
      if (t === "online") loadOnlineData();
    });

    m.find("#meifa-cat-all").on("click", function () {
      activeCatId = "__all__";
      loadOnlineData();
    });

    m.on("click", ".meifa-cat-filter", function () {
      activeCatId = $(this).attr("data-cat-id");
      loadOnlineData();
    });

    m.find("#meifa-open-full-cat-admin").on("click", function () {
      closeModal();
      $(document).trigger("meifa-nav-panel", ["media-library-cats"]);
    });

    $("#meifa-assign-cat-backdrop, #meifa-assign-cat-cancel").on("click", function () {
      closeAssignCat();
    });
    $("#meifa-assign-cat-ok").on("click", function () {
      var pick = ($("#meifa-assign-cat-select").val() || "").trim();
      if (!pick || !assignTarget.name) return closeAssignCat();
      fetch("/api/media/item", {
        method: "PATCH",
        headers: authJsonHeaders(),
        body: JSON.stringify({ name: assignTarget.name, categoryId: pick }),
      })
        .then(function (r) {
          return r.json().then(function (j) {
            if (!r.ok) throw new Error(j.error || "更新失败");
          });
        })
        .then(function () {
          closeAssignCat();
          loadOnlineData();
        })
        .catch(function (err) {
          alert(err.message || "更新失败");
        });
    });

    m.find("[data-meifa-align]").on("click", function () {
      alignMode = $(this).attr("data-meifa-align") || "none";
      m.find("[data-meifa-align]").removeClass("border-emerald-500 bg-emerald-100").addClass("border-slate-200");
      $(this).addClass("border-emerald-500 bg-emerald-100").removeClass("border-slate-200");
    });

    m.find("#meifa-insert-url-btn").on("click", function () {
      var u = m.find("#meifa-img-url").val().trim();
      if (!u) return alert("请输入图片地址");
      applySelection(u);
    });

    m.find("#meifa-local-file").on("change", function () {
      var files = this.files;
      if (!files || !files.length) return;
      var cat = ($("#meifa-upload-category").val() || "").trim() || "uncategorized";
      if (isUrlPickMode()) {
        if (files.length > 1) {
          alert("此模式下请每次只选一张图片。");
          m.find("#meifa-local-file").val("");
          return;
        }
        var file = files[0];
        var fd = new FormData();
        fd.append("file", file);
        fd.append("categoryId", cat);
        fetch("/api/upload", { method: "POST", headers: authUploadHeaders(), body: fd })
          .then(function (r) {
            return r.json().then(function (j) {
              if (!r.ok) throw new Error(j.error || "fail");
              return j;
            });
          })
          .then(function (j) {
            if (j.url && urlPickCallback) {
              try {
                urlPickCallback(j.url);
              } catch (e) {}
            }
            closeModal();
          })
          .catch(function () {
            alert("上传失败，请检查是否已登录。");
          })
          .finally(function () {
            m.find("#meifa-local-file").val("");
          });
        return;
      }
      var pending = files.length;
      var failed = 0;
      function doneOne(ok) {
        if (!ok) failed++;
        pending--;
        if (pending === 0) {
          m.find("#meifa-local-file").val("");
          loadOnlineData();
          if (failed) alert("部分上传失败（" + failed + " 个）");
          else setTab("online");
        }
      }
      for (var i = 0; i < files.length; i++) {
        (function (file) {
          var fd = new FormData();
          fd.append("file", file);
          fd.append("categoryId", cat);
          fetch("/api/upload", { method: "POST", headers: authUploadHeaders(), body: fd })
            .then(function (r) {
              return r.json().then(function (j) {
                if (!r.ok) throw new Error(j.error || "fail");
                return j;
              });
            })
            .then(function () {
              doneOne(true);
            })
            .catch(function () {
              doneOne(false);
            });
        })(files[i]);
      }
    });

    $(document).on("keydown.meifaMedia", function (e) {
      if (e.key === "Escape" && !$("#meifa-assign-cat-modal").hasClass("hidden")) {
        closeAssignCat();
        return;
      }
      if (e.key === "Escape" && !$modal().hasClass("hidden")) closeModal();
    });
  }

  function openEditor($summernote, context, opts) {
    opts = opts || {};
    bindOnce();
    urlPickCallback = null;
    snContext = context;
    sn$el = $summernote;
    alignMode = "none";
    var m = $modal();
    m.find(".meifa-align-bar").removeClass("hidden");
    m.find("[data-meifa-align]").removeClass("border-emerald-500 bg-emerald-100").addClass("border-slate-200");
    m.find('[data-meifa-align="none"]').addClass("border-emerald-500 bg-emerald-100").removeClass("border-slate-200");
    m.find("#meifa-img-url").val("");
    m.removeClass("hidden");
    var tab = opts.initialTab || "url";
    if (tab !== "url" && tab !== "upload" && tab !== "online") tab = "url";
    setTab(tab);
    if (tab === "upload" || tab === "online") loadOnlineData();
  }

  function pickUrl(callback, opts) {
    opts = opts || {};
    bindOnce();
    if (typeof callback !== "function") return;
    urlPickCallback = callback;
    snContext = null;
    sn$el = null;
    alignMode = "none";
    var m = $modal();
    m.find(".meifa-align-bar").addClass("hidden");
    m.find("#meifa-img-url").val("");
    m.removeClass("hidden");
    var tab = opts.initialTab || "online";
    if (tab !== "url" && tab !== "upload" && tab !== "online") tab = "online";
    setTab(tab);
    if (tab === "upload" || tab === "online" || tab === "url") loadOnlineData();
  }

  $(document).on("click", "[data-meifa-asset-for]", function () {
    var sel = $(this).attr("data-meifa-asset-for");
    if (!sel) return;
    var $inp = $(sel);
    if (!$inp.length) return;
    pickUrl(function (url) {
      $inp.val(url).trigger("change");
    });
  });

  $(document).on("click", "[data-meifa-upload-for]", function () {
    var sel = $(this).attr("data-meifa-upload-for");
    if (!sel) return;
    var $inp = $(sel);
    if (!$inp.length) return;
    pickUrl(function (url) {
      $inp.val(url).trigger("change");
    }, { initialTab: "upload" });
  });

  window.MeifaMediaPicker = {
    open: openEditor,
    pickUrl: pickUrl,
  };
})();
