/* global $ */
(function () {
  var TOKEN_KEY = "meifa_admin_token";

  function getToken() {
    try {
      return sessionStorage.getItem(TOKEN_KEY) || "";
    } catch (e) {
      return "";
    }
  }

  var categoryList = [];
  var editingId = null;

  function authHeaders() {
    return { "Content-Type": "application/json", Authorization: "Bearer " + getToken() };
  }

  function fetchCategories() {
    return fetch("/api/media/categories", { headers: { Authorization: "Bearer " + getToken() } }).then(function (r) {
      if (r.status === 401) throw new Error("未登录");
      return r.json();
    });
  }

  function descendantSet(categories, rootId) {
    var childrenOf = {};
    categories.forEach(function (c) {
      var p = c.parentId || "";
      if (!childrenOf[p]) childrenOf[p] = [];
      childrenOf[p].push(c.id);
    });
    var out = new Set();
    var stack = [].concat(childrenOf[rootId] || []);
    while (stack.length) {
      var id = stack.pop();
      if (out.has(id)) continue;
      out.add(id);
      (childrenOf[id] || []).forEach(function (cid) {
        stack.push(cid);
      });
    }
    return out;
  }

  function excludedForParentPicker(editing) {
    if (!editing) return new Set();
    var ex = descendantSet(categoryList, editing);
    ex.add(editing);
    return ex;
  }

  function fillParentSelect($sel, excludeEditingId) {
    var ex = excludedForParentPicker(excludeEditingId);
    $sel.empty();
    $sel.append($("<option></option>").attr("value", "").text("— 无（顶级栏目）—"));
    categoryList.forEach(function (c) {
      if (ex.has(c.id)) return;
      var depth = 0;
      var cur = c;
      var guard = 0;
      while (cur && cur.parentId && guard++ < 30) {
        depth++;
        cur = categoryList.find(function (x) {
          return x.id === cur.parentId;
        });
      }
      var pad = depth ? new Array(depth + 1).join("　") : "";
      $sel.append($("<option></option>").attr("value", c.id).text(pad + c.name + " (" + c.id + ")"));
    });
  }

  function setCatTab(name) {
    var tabs = $("#meifa-cat-admin-tabs");
    var shell = $("#panel-media-library-cats");
    tabs
      .find("[data-cat-admin-tab]")
      .removeClass("border-emerald-600 text-emerald-700 font-semibold")
      .addClass("border-transparent text-slate-500");
    tabs
      .find('[data-cat-admin-tab="' + name + '"]')
      .removeClass("border-transparent text-slate-500")
      .addClass("border-emerald-600 text-emerald-700 font-semibold");
    shell.find("[data-cat-admin-panel]").addClass("hidden");
    shell.find('[data-cat-admin-panel="' + name + '"]').removeClass("hidden");
  }

  function resetAddForm() {
    editingId = null;
    $("#meifa-cat-edit-hint").addClass("hidden");
    $("#meifa-cat-single-name").val("");
    $("#meifa-cat-single-sort").val("");
    $("#meifa-cat-single-visible-show").prop("checked", true);
    fillParentSelect($("#meifa-cat-single-parent"), null);
    $("#meifa-cat-single-submit").text("立即提交");
  }

  function renderTable() {
    var tb = $("#meifa-cat-admin-tbody");
    tb.empty();
    if (!categoryList.length) {
      tb.append('<tr><td colspan="6" class="px-4 py-8 text-center text-sm text-slate-500">暂无数据</td></tr>');
      return;
    }
    var nameById = {};
    categoryList.forEach(function (c) {
      nameById[c.id] = c.name;
    });
    categoryList.forEach(function (c) {
      var pLabel = c.parentId ? (nameById[c.parentId] || c.parentId) : "—";
      var vis = c.visible !== false ? "显示" : "隐藏";
      var tr = $(
        "<tr class='border-b border-slate-100 text-sm'>" +
          "<td class='px-4 py-3 font-medium text-slate-800'>" +
          escapeHtml(c.name) +
          "</td>" +
          "<td class='px-4 py-3 text-slate-600'>" +
          escapeHtml(pLabel) +
          "</td>" +
          "<td class='px-4 py-3 tabular-nums text-slate-600'>" +
          (c.sort != null ? c.sort : 0) +
          "</td>" +
          "<td class='px-4 py-3'>" +
          (c.visible !== false
            ? "<span class='rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-800'>显示</span>"
            : "<span class='rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-600'>隐藏</span>") +
          "</td>" +
          "<td class='px-4 py-3 font-mono text-[11px] text-slate-400'>" +
          escapeHtml(c.id) +
          "</td>" +
          "<td class='px-4 py-3 text-right'>" +
          (c.id === "uncategorized"
            ? "<span class='text-xs text-slate-400'>系统默认</span>"
            : '<button type="button" class="btn-cat-edit mr-2 text-emerald-600 hover:underline">编辑</button><button type="button" class="btn-cat-del text-red-600 hover:underline">删除</button>') +
          "</td></tr>"
      );
      tr.find(".btn-cat-edit").on("click", function () {
        beginEdit(c.id);
      });
      tr.find(".btn-cat-del").on("click", function () {
        if (!confirm("确定删除分类「" + c.name + "」？素材将归入「未分类」。")) return;
        fetch("/api/media/categories", {
          method: "DELETE",
          headers: authHeaders(),
          body: JSON.stringify({ id: c.id }),
        })
          .then(function (r) {
            return r.json().then(function (j) {
              if (!r.ok) throw new Error(j.error || "删除失败");
            });
          })
          .then(function () {
            refresh();
          })
          .catch(function (e) {
            alert(e.message || "删除失败");
          });
      });
      tb.append(tr);
    });
  }

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function beginEdit(id) {
    var c = categoryList.find(function (x) {
      return x.id === id;
    });
    if (!c || id === "uncategorized") return;
    editingId = id;
    setCatTab("add");
    $("#meifa-cat-edit-hint").removeClass("hidden").text("正在编辑：" + c.name);
    $("#meifa-cat-single-name").val(c.name);
    $("#meifa-cat-single-sort").val(c.sort != null ? c.sort : "");
    if (c.visible !== false) $("#meifa-cat-single-visible-show").prop("checked", true);
    else $("#meifa-cat-single-visible-hide").prop("checked", true);
    fillParentSelect($("#meifa-cat-single-parent"), id);
    $("#meifa-cat-single-parent").val(c.parentId || "");
    $("#meifa-cat-single-submit").text("保存修改");
    document.getElementById("meifa-cat-single-name").scrollIntoView({ block: "nearest" });
  }

  function submitSingle() {
    var name = $("#meifa-cat-single-name").val().trim();
    if (!name) return alert("请填写栏目名称");
    var sortRaw = $("#meifa-cat-single-sort").val().trim();
    var sort = sortRaw === "" ? undefined : parseInt(sortRaw, 10);
    var parentId = ($("#meifa-cat-single-parent").val() || "").trim() || null;
    var visible = $("#meifa-cat-single-visible-show").prop("checked");

    if (editingId) {
      fetch("/api/media/categories", {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify({
          id: editingId,
          name: name,
          sort: sort,
          parentId: parentId,
          visible: visible,
        }),
      })
        .then(function (r) {
          return r.json().then(function (j) {
            if (!r.ok) throw new Error(j.error || "保存失败");
          });
        })
        .then(function () {
          resetAddForm();
          refresh();
        })
        .catch(function (e) {
          alert(e.message || "保存失败");
        });
    } else {
      fetch("/api/media/categories", {
        method: "POST",
        headers: authHeaders(),
        body: JSON.stringify({
          name: name,
          sort: sort,
          parentId: parentId,
          visible: visible,
        }),
      })
        .then(function (r) {
          return r.json().then(function (j) {
            if (!r.ok) throw new Error(j.error || "添加失败");
          });
        })
        .then(function () {
          resetAddForm();
          refresh();
        })
        .catch(function (e) {
          alert(e.message || "添加失败");
        });
    }
  }

  function submitBulk() {
    var raw = $("#meifa-cat-bulk-names").val().trim();
    if (!raw) return alert("请填写栏目名称，多个用中文/英文逗号或换行隔开");
    var parentId = ($("#meifa-cat-bulk-parent").val() || "").trim() || null;
    var visible = $("#meifa-cat-bulk-visible-show").prop("checked");
    fetch("/api/media/categories/bulk", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ names: raw, parentId: parentId, visible: visible }),
    })
      .then(function (r) {
        return r.json().then(function (j) {
          if (!r.ok) throw new Error(j.error || "提交失败");
          if (!j.ids || !j.ids.length) throw new Error("没有解析到有效名称");
        });
      })
      .then(function () {
        $("#meifa-cat-bulk-names").val("");
        refresh();
        setCatTab("list");
      })
      .catch(function (e) {
        alert(e.message || "提交失败");
      });
  }

  function refresh() {
    return fetchCategories()
      .then(function (d) {
        categoryList = d.categories || [];
        categoryList.sort(function (a, b) {
          return (a.sort || 0) - (b.sort || 0);
        });
        renderTable();
        fillParentSelect($("#meifa-cat-single-parent"), editingId);
        fillParentSelect($("#meifa-cat-bulk-parent"), null);
        $("#meifa-cat-admin-status").text("已加载 " + categoryList.length + " 个栏目");
      })
      .catch(function () {
        $("#meifa-cat-admin-status").text("加载失败");
      });
  }

  function onShow() {
    resetAddForm();
    setCatTab("list");
    refresh();
  }

  $(function () {
    $("#meifa-cat-admin-tabs").on("click", "[data-cat-admin-tab]", function () {
      setCatTab($(this).attr("data-cat-admin-tab"));
      if ($(this).attr("data-cat-admin-tab") === "add" && !editingId) resetAddForm();
    });
    $("#meifa-cat-single-reset").on("click", function () {
      resetAddForm();
    });
    $("#meifa-cat-single-submit").on("click", submitSingle);
    $("#meifa-cat-bulk-submit").on("click", submitBulk);
    $("#meifa-cat-bulk-reset").on("click", function () {
      $("#meifa-cat-bulk-names").val("");
    });
  });

  window.MeifaMediaCategoriesPanel = {
    refresh: refresh,
    onShow: onShow,
  };
})();
