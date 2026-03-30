/**
 * Meifa CMS：多城市内容 + 上传 + 管理端鉴权
 * 环境变量：PORT、ADMIN_PASSWORD（默认 meifa2024）
 * 首次运行会将 data/content.json 迁移为 data/cms.json
 *
 * 宝塔 Nginx 反代时建议在对应 location 中对 /api 关闭代理缓存，例如：
 *   proxy_no_cache 1; proxy_cache_bypass 1; add_header Cache-Control "no-store";
 */
const express = require("express");
const http = require("http");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const cmsStore = require("./lib/cms-store");
const uploadUtils = require("./lib/upload-utils");
const mediaLib = require("./lib/media-library-store");
const visitStatsStore = require("./lib/visit-stats-store");

const ROOT = __dirname;
const PREFERRED_PORT = Number(process.env.PORT) || 3840;
const UPLOAD_DIR = path.join(ROOT, "uploads");
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "meifa2024";
/** 若设置，与后台「前台访问密码」二选一生效（优先用本变量，便于宝塔上一眼配好）。改密码时递增 FRONT_GATE_VERSION 可令已验证浏览器重新输入 */
const FRONT_GATE_PASSWORD = String(process.env.FRONT_GATE_PASSWORD || "").trim();
const FRONT_GATE_VERSION = Number(process.env.FRONT_GATE_VERSION);
/** 单文件上传上限（MB），视频建议 ≥200；可用环境变量 UPLOAD_MAX_MB 覆盖，最大 2000 */
let uploadMaxMb = parseInt(process.env.UPLOAD_MAX_MB, 10);
if (!Number.isFinite(uploadMaxMb) || uploadMaxMb < 1) uploadMaxMb = 500;
if (uploadMaxMb > 2000) uploadMaxMb = 2000;
const UPLOAD_MAX_BYTES = uploadMaxMb * 1024 * 1024;

if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const sessions = new Set();

const pvLastByIp = new Map();
const PV_MIN_INTERVAL_MS = 2500;

function needAuth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  if (!token || !sessions.has(token)) {
    return res.status(401).json({ error: "需要登录后台", code: "AUTH" });
  }
  next();
}

const app = express();
/** 经宝塔 Nginx 反向代理时识别客户端 IP（一层代理写 1 即可） */
app.set("trust proxy", 1);
/** JSON 接口禁用 CDN/浏览器缓存，后台保存后前台立即读到新数据 */
app.use("/api", (_req, res, next) => {
  res.set({
    "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
  });
  next();
});
app.use(express.json({ limit: "20mb" }));

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || "") || "";
    const safe = Date.now() + "-" + Math.random().toString(36).slice(2, 10) + ext;
    cb(null, safe);
  },
});
const upload = multer({
  storage,
  limits: { fileSize: UPLOAD_MAX_BYTES },
});

app.post("/api/upload", needAuth, upload.single("file"), (req, res) => {
  if (!req.file) return res.status(400).json({ error: "未收到文件" });
  try {
    const store = mediaLib.readStore();
    const cid = ((req.body && req.body.categoryId) || "").trim() || mediaLib.DEFAULT_CAT;
    const catOk = mediaLib.getCategory(store, cid);
    mediaLib.setAssetMeta(store, req.file.filename, { categoryId: catOk ? cid : mediaLib.DEFAULT_CAT });
  } catch (e) {
    /* 元数据失败不影响上传 */
  }
  res.json({ url: "/uploads/" + encodeURI(req.file.filename), name: req.file.filename });
});

function buildMediaPayload(queryCategoryId) {
  const store = mediaLib.readStore();
  const files = uploadUtils.listMediaFiles(UPLOAD_DIR);
  const catFilter = (queryCategoryId || "").trim();
  const categories = mediaLib.listCategoriesSorted(store).map((c) => ({
    id: c.id,
    name: c.name,
    sort: c.sort,
    parentId: c.parentId || null,
    visible: c.visible !== false,
  }));
  let items = files.map((f) => {
    const meta = mediaLib.getAssetMeta(store, f.name);
    const cat = mediaLib.getCategory(store, meta.categoryId);
    return {
      name: f.name,
      url: f.url,
      size: f.size,
      mtime: f.mtime,
      categoryId: meta.categoryId,
      categoryName: cat ? cat.name : "未分类",
      title: meta.title || "",
    };
  });
  if (catFilter && catFilter !== "__all__") {
    items = items.filter((it) => it.categoryId === catFilter);
  }
  items.sort((a, b) => b.mtime - a.mtime);
  return { items, categories };
}

/** 媒体库：列表 + 分类（图片，需登录） */
app.get("/api/media", needAuth, (req, res) => {
  try {
    const q = (req.query.categoryId || "").trim();
    res.json(buildMediaPayload(q));
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 图库分类列表（轻量，供后台分类页） */
app.get("/api/media/categories", needAuth, (req, res) => {
  try {
    const store = mediaLib.readStore();
    const categories = mediaLib.listCategoriesSorted(store).map((c) => ({
      id: c.id,
      name: c.name,
      sort: c.sort,
      parentId: c.parentId || null,
      visible: c.visible !== false,
    }));
    res.json({ categories });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 图库分类：增 */
app.post("/api/media/categories", needAuth, (req, res) => {
  try {
    const store = mediaLib.readStore();
    const name = (req.body && req.body.name) || "";
    const sort = req.body && req.body.sort != null ? req.body.sort : undefined;
    const parentId = (req.body && req.body.parentId) || null;
    const visible = !(req.body && req.body.visible === false);
    const id = mediaLib.addCategory(store, name, sort, parentId, visible);
    res.json({ ok: true, id, categories: mediaLib.listCategoriesSorted(mediaLib.readStore()) });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 图库分类：批量增 */
app.post("/api/media/categories/bulk", needAuth, (req, res) => {
  try {
    const store = mediaLib.readStore();
    const names = req.body && req.body.names;
    const parentId = (req.body && req.body.parentId) || null;
    const visible = !(req.body && req.body.visible === false);
    const ids = mediaLib.addCategoriesBulk(store, names, parentId, visible);
    res.json({ ok: true, ids, categories: mediaLib.listCategoriesSorted(mediaLib.readStore()) });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 图库分类：改 */
app.put("/api/media/categories", needAuth, (req, res) => {
  try {
    const store = mediaLib.readStore();
    const id = (req.body && req.body.id) || "";
    if (!id) return res.status(400).json({ error: "缺少 id" });
    const ok = mediaLib.updateCategory(store, id, {
      name: req.body.name,
      sort: req.body.sort,
      parentId: req.body.parentId,
      visible: req.body.visible,
    });
    if (!ok) return res.status(404).json({ error: "分类不存在或上级设置无效" });
    res.json({ ok: true, categories: mediaLib.listCategoriesSorted(mediaLib.readStore()) });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 图库分类：删 */
app.delete("/api/media/categories", needAuth, (req, res) => {
  try {
    const store = mediaLib.readStore();
    const id = (req.body && req.body.id) || "";
    const r = mediaLib.deleteCategory(store, id);
    if (!r.ok) return res.status(400).json({ error: r.error });
    res.json({ ok: true, categories: mediaLib.listCategoriesSorted(mediaLib.readStore()) });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 单张图片：改分类 / 备注标题 */
app.patch("/api/media/item", needAuth, (req, res) => {
  try {
    const name = (req.body && req.body.name) || "";
    if (!uploadUtils.isSafeUploadBasename(name)) {
      return res.status(400).json({ error: "非法文件名" });
    }
    const full = uploadUtils.resolveUploadPath(UPLOAD_DIR, name);
    if (!full || !fs.existsSync(full)) return res.status(404).json({ error: "文件不存在" });
    const store = mediaLib.readStore();
    mediaLib.setAssetMeta(store, name, {
      categoryId: req.body.categoryId,
      title: req.body.title,
    });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 媒体库：删除文件 */
app.delete("/api/media", needAuth, (req, res) => {
  try {
    const name = (req.body && req.body.name) || "";
    if (!uploadUtils.isSafeUploadBasename(name)) {
      return res.status(400).json({ error: "非法文件名" });
    }
    const full = uploadUtils.resolveUploadPath(UPLOAD_DIR, name);
    if (!full || !fs.existsSync(full)) return res.status(404).json({ error: "文件不存在" });
    fs.unlinkSync(full);
    const store = mediaLib.readStore();
    mediaLib.removeAsset(store, name);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 媒体库：重命名文件 */
app.put("/api/media", needAuth, (req, res) => {
  try {
    const oldName = (req.body && req.body.oldName) || "";
    const newName = (req.body && req.body.newName) || "";
    if (!uploadUtils.isSafeUploadBasename(oldName) || !uploadUtils.isSafeUploadBasename(newName)) {
      return res.status(400).json({ error: "非法文件名" });
    }
    if (!uploadUtils.isImageFile(newName) && !uploadUtils.isVideoFile(newName)) {
      return res.status(400).json({ error: "新文件名须为常见图片或视频扩展名" });
    }
    const oldPath = uploadUtils.resolveUploadPath(UPLOAD_DIR, oldName);
    const newPath = uploadUtils.resolveUploadPath(UPLOAD_DIR, newName);
    if (!oldPath || !fs.existsSync(oldPath)) return res.status(404).json({ error: "原文件不存在" });
    if (fs.existsSync(newPath)) return res.status(409).json({ error: "目标文件名已存在" });
    fs.renameSync(oldPath, newPath);
    const store = mediaLib.readStore();
    mediaLib.renameAssetKey(store, oldName, newName);
    res.json({ ok: true, name: newName, url: "/uploads/" + encodeURI(newName) });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

function mergeSiteFooter(cms, slice) {
  const home = cmsStore.deepClone(slice.home);
  const site = cms.site || {};
  home.footer = home.footer || {};
  if (site.copyrightText) home.footer.line1 = site.copyrightText;
  if (site.supportLine) home.footer.line2 = site.supportLine;
  if (site.icp) home.footer.line3 = site.icp;
  return home;
}

app.get("/api/cities", (_req, res) => {
  try {
    const cms = cmsStore.readCms();
    const cities = [...(cms.cities || [])].sort((a, b) => (a.sort || 0) - (b.sort || 0));
    res.json({
      cities,
      defaultCityId: cms.defaultCityId || "hangzhou",
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 前台：按城市取内容（与旧版 content.json 结构兼容 + cityId） */
app.get("/api/content", (req, res) => {
  try {
    const cms = cmsStore.readCms();
    const q = (req.query.city || "").trim();
    const resolvedCityId = q && cms.cityContent[q] ? q : cms.defaultCityId;
    const sliceRaw = cmsStore.getSlice(cms, q || cms.defaultCityId);
    const slice = cmsStore.mergeReviewGalleryFallback(cms, sliceRaw, resolvedCityId);
    const home = mergeSiteFooter(cms, slice);
    res.json({
      version: cms.version || 2,
      cityId: resolvedCityId,
      home,
      designerDetails: slice.designerDetails,
      pages: slice.pages,
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 旧版兼容：无 cms 时读 content.json（迁移后会走 cms） */
app.get("/api/site-meta", (_req, res) => {
  try {
    const cms = cmsStore.readCms();
    res.json({ site: cms.site || {}, defaultCityId: cms.defaultCityId });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 前台访问密码：是否开启 + 版本号（改密后版本变，已存 session 需重验） */
app.get("/api/site-gate", (_req, res) => {
  try {
    const cms = cmsStore.readCms();
    const site = cms.site || {};
    const cmsPwd = String(site.frontAccessPassword || "").trim();
    const effective = FRONT_GATE_PASSWORD || cmsPwd;
    const version = FRONT_GATE_PASSWORD
      ? Number.isFinite(FRONT_GATE_VERSION) && FRONT_GATE_VERSION > 0
        ? FRONT_GATE_VERSION
        : 1
      : Number(site.frontGateVersion) || 0;
    res.json({
      enabled: !!effective,
      version: effective ? version : 0,
    });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.post("/api/site-gate/verify", (req, res) => {
  try {
    const cms = cmsStore.readCms();
    const site = cms.site || {};
    const cmsPwd = String(site.frontAccessPassword || "").trim();
    const expected = FRONT_GATE_PASSWORD || cmsPwd;
    if (!expected) {
      return res.json({ ok: true, version: 0 });
    }
    const input = String((req.body && req.body.password) || "").trim();
    if (input !== expected) {
      return res.status(401).json({ error: "密码错误" });
    }
    const version = FRONT_GATE_PASSWORD
      ? Number.isFinite(FRONT_GATE_VERSION) && FRONT_GATE_VERSION > 0
        ? FRONT_GATE_VERSION
        : 1
      : Number(site.frontGateVersion) || 0;
    res.json({ ok: true, version });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.post("/api/auth/login", (req, res) => {
  const pwd = (req.body && req.body.password) || "";
  if (pwd !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "密码错误" });
  }
  const token = "t_" + Date.now() + "_" + Math.random().toString(36).slice(2, 12);
  sessions.add(token);
  res.json({ token, expiresIn: 86400 });
});

app.post("/api/auth/logout", needAuth, (req, res) => {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7).trim() : "";
  sessions.delete(token);
  res.json({ ok: true });
});

app.post("/api/stats/pv", (req, res) => {
  try {
    const ip = req.ip || req.socket.remoteAddress || "";
    const now = Date.now();
    const last = pvLastByIp.get(ip) || 0;
    if (now - last < PV_MIN_INTERVAL_MS) {
      return res.json({ ok: true, skipped: true });
    }
    pvLastByIp.set(ip, now);
    if (pvLastByIp.size > 30000) pvLastByIp.clear();
    visitStatsStore.incrementPv();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.get("/api/stats/summary", needAuth, (req, res) => {
  try {
    const from = (req.query.from || "").trim();
    const to = (req.query.to || "").trim();
    res.json(visitStatsStore.getSummary({ from, to }));
  } catch (e) {
    const code = e && e.code === "RANGE_TOO_LARGE" ? 400 : 500;
    res.status(code).json({ error: String(e.message) });
  }
});

app.get("/api/cms", needAuth, (_req, res) => {
  try {
    res.json(cmsStore.readCms());
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

app.put("/api/cms", needAuth, (req, res) => {
  try {
    const body = req.body;
    if (!body || typeof body !== "object") return res.status(400).json({ error: "无效 JSON" });
    if (!body.cityContent || typeof body.cityContent !== "object") {
      return res.status(400).json({ error: "缺少 cityContent" });
    }
    delete body.members;
    cmsStore.writeCms(body);
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 兼容旧 PUT /api/content：写入默认城市切片（不推荐） */
app.put("/api/content", needAuth, (req, res) => {
  try {
    const cms = cmsStore.readCms();
    const cid = cms.defaultCityId;
    cms.cityContent[cid] = {
      home: req.body.home || {},
      designerDetails: req.body.designerDetails || {},
      pages: req.body.pages || {},
    };
    cmsStore.writeCms(cms);
    res.json({ ok: true, note: "已写入默认城市 " + cid + "，请改用 PUT /api/cms" });
  } catch (e) {
    res.status(500).json({ error: String(e.message) });
  }
});

/** 上传文件可能被同名覆盖，避免强缓存旧图；仍可用 ETag 做协商缓存 */
app.use(
  "/uploads",
  express.static(UPLOAD_DIR, {
    maxAge: 0,
    etag: true,
    lastModified: true,
    setHeaders: (res) => {
      res.setHeader("Cache-Control", "public, max-age=0, must-revalidate");
    },
  })
);
app.use(
  express.static(ROOT, {
    etag: true,
    lastModified: true,
    setHeaders: (res, filePath) => {
      const fp = String(filePath).replace(/\\/g, "/");
      if (fp.endsWith(".html") || fp.includes("/js/")) {
        res.setHeader("Cache-Control", "no-cache, must-revalidate");
      }
    },
  })
);

function listenWithFallback(port, attemptsLeft) {
  const server = http.createServer(app);
  server.once("error", (err) => {
    if (err.code === "EADDRINUSE" && attemptsLeft > 1) {
      console.warn("端口 " + port + " 已被占用，尝试 " + (port + 1) + " …");
      listenWithFallback(port + 1, attemptsLeft - 1);
    } else if (err.code === "EADDRINUSE") {
      console.error("连续多个端口被占用。");
      process.exit(1);
    } else {
      console.error(err);
      process.exit(1);
    }
  });
  server.listen(port, () => {
    cmsStore.migrateIfNeeded();
    console.log("Meifa site + CMS: http://localhost:" + port + "/");
    console.log("Admin:          http://localhost:" + port + "/admin/login.html");
    console.log("单文件上传上限: " + uploadMaxMb + "MB（环境变量 UPLOAD_MAX_MB 可调）");
    console.log("默认后台密码: 环境变量 ADMIN_PASSWORD 未设置时为 meifa2024");
  });
}

listenWithFallback(PREFERRED_PORT, 30);
