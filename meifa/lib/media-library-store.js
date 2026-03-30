const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const STORE_FILE = path.join(ROOT, "data", "media-library.json");

const DEFAULT_CAT = "uncategorized";

function defaultStore() {
  return {
    version: 1,
    categories: [
      { id: DEFAULT_CAT, name: "未分类", sort: -1, parentId: null, visible: true },
    ],
    assets: {},
  };
}

function normalizeCategory(c) {
  return {
    id: c.id,
    name: c.name || "",
    sort: Number(c.sort) || 0,
    parentId: c.parentId && String(c.parentId).trim() ? String(c.parentId).trim() : null,
    visible: c.visible !== false,
  };
}

function readStore() {
  try {
    if (!fs.existsSync(STORE_FILE)) {
      const d = defaultStore();
      writeStore(d);
      return d;
    }
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    if (!raw.categories || !Array.isArray(raw.categories)) raw.categories = defaultStore().categories;
    if (!raw.assets || typeof raw.assets !== "object") raw.assets = {};
    raw.categories = raw.categories.map((c) => normalizeCategory(c));
    const hasUncat = raw.categories.some((c) => c.id === DEFAULT_CAT);
    if (!hasUncat) {
      raw.categories.unshift({
        id: DEFAULT_CAT,
        name: "未分类",
        sort: -1,
        parentId: null,
        visible: true,
      });
    } else {
      const u = raw.categories.find((x) => x.id === DEFAULT_CAT);
      if (u) {
        u.visible = true;
        u.parentId = null;
      }
    }
    return raw;
  } catch (e) {
    return defaultStore();
  }
}

function writeStore(data) {
  const dir = path.dirname(STORE_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  const tmp = STORE_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, STORE_FILE);
}

function getAssetMeta(store, filename) {
  const a = store.assets[filename];
  if (a) {
    return {
      categoryId: a.categoryId || DEFAULT_CAT,
      title: a.title || "",
      sort: a.sort || 0,
    };
  }
  return { categoryId: DEFAULT_CAT, title: "", sort: 0 };
}

function ensureAssetRecord(store, filename) {
  if (!store.assets[filename]) {
    store.assets[filename] = { categoryId: DEFAULT_CAT, title: "", sort: 0 };
  }
  return store.assets[filename];
}

function listCategoriesSorted(store) {
  return [...store.categories].sort((a, b) => (a.sort || 0) - (b.sort || 0));
}

function getCategory(store, id) {
  return store.categories.find((c) => c.id === id);
}

function wouldCreateCycle(store, catId, newParentId) {
  if (!newParentId || newParentId === catId) return true;
  let cur = newParentId;
  for (let n = 0; n < 99 && cur; n++) {
    if (cur === catId) return true;
    const x = getCategory(store, cur);
    cur = x && x.parentId;
  }
  return false;
}

function addCategory(store, name, sort, parentId, visible) {
  let p = parentId && String(parentId).trim() ? String(parentId).trim() : null;
  if (p && !getCategory(store, p)) p = null;
  const id = "c_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
  store.categories.push({
    id,
    name: String(name || "新分类").trim() || "新分类",
    sort: sort != null ? Number(sort) : store.categories.length,
    parentId: p,
    visible: visible !== false,
  });
  writeStore(store);
  return id;
}

function addCategoriesBulk(store, names, parentId, visible) {
  const list = Array.isArray(names)
    ? names.map((s) => String(s || "").trim())
    : String(names || "")
        .split(/[,，;；\n\r]+/)
        .map((s) => s.trim())
        .filter(Boolean);
  let p = parentId && String(parentId).trim() ? String(parentId).trim() : null;
  if (p && !getCategory(store, p)) p = null;
  const vis = visible !== false;
  const baseSort = store.categories.length;
  const ids = [];
  let i = 0;
  for (const name of list) {
    if (!name) continue;
    const id = "c_" + Date.now() + "_" + (++i) + "_" + Math.random().toString(36).slice(2, 12);
    store.categories.push({
      id,
      name,
      sort: baseSort + i,
      parentId: p,
      visible: vis,
    });
    ids.push(id);
  }
  if (ids.length) writeStore(store);
  return ids;
}

function updateCategory(store, id, patch) {
  const c = store.categories.find((x) => x.id === id);
  if (!c) return false;
  if (id === DEFAULT_CAT && patch.name != null) {
    c.name = String(patch.name).trim() || "未分类";
    if (patch.sort != null) c.sort = patch.sort;
    c.parentId = null;
    c.visible = true;
    writeStore(store);
    return true;
  }
  if (patch.name != null) c.name = String(patch.name).trim() || c.name;
  if (patch.sort != null) c.sort = Number(patch.sort) || 0;
  if (patch.parentId !== undefined) {
    let np = patch.parentId && String(patch.parentId).trim() ? String(patch.parentId).trim() : null;
    if (np === id || (np && !getCategory(store, np))) np = null;
    if (np && wouldCreateCycle(store, id, np)) return false;
    c.parentId = np;
  }
  if (patch.visible !== undefined && id !== DEFAULT_CAT) {
    c.visible = patch.visible !== false;
  }
  writeStore(store);
  return true;
}

function deleteCategory(store, id) {
  if (id === DEFAULT_CAT) return { ok: false, error: "不能删除默认分类" };
  const node = getCategory(store, id);
  if (!node) return { ok: false, error: "分类不存在" };
  const newParentForChildren = node.parentId || null;
  store.categories.forEach((ch) => {
    if (ch.parentId === id) ch.parentId = newParentForChildren;
  });
  store.categories = store.categories.filter((c) => c.id !== id);
  Object.keys(store.assets).forEach((fn) => {
    if (store.assets[fn].categoryId === id) store.assets[fn].categoryId = DEFAULT_CAT;
  });
  writeStore(store);
  return { ok: true };
}

function setAssetMeta(store, filename, patch) {
  const a = ensureAssetRecord(store, filename);
  if (patch.categoryId != null) {
    const cat = getCategory(store, patch.categoryId);
    if (cat) a.categoryId = patch.categoryId;
  }
  if (patch.title != null) a.title = String(patch.title).trim();
  if (patch.sort != null) a.sort = patch.sort;
  writeStore(store);
}

function removeAsset(store, filename) {
  delete store.assets[filename];
  writeStore(store);
}

function renameAssetKey(store, oldName, newName) {
  if (!store.assets[oldName]) return;
  store.assets[newName] = store.assets[oldName];
  delete store.assets[oldName];
  writeStore(store);
}

module.exports = {
  STORE_FILE,
  DEFAULT_CAT,
  readStore,
  writeStore,
  getAssetMeta,
  ensureAssetRecord,
  listCategoriesSorted,
  getCategory,
  addCategory,
  addCategoriesBulk,
  updateCategory,
  deleteCategory,
  setAssetMeta,
  removeAsset,
  renameAssetKey,
};
