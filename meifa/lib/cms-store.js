const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const CMS_FILE = path.join(ROOT, "data", "cms.json");
const LEGACY_FILE = path.join(ROOT, "data", "content.json");

function deepClone(o) {
  return JSON.parse(JSON.stringify(o));
}

function normalizeBanner(b) {
  return {
    src: b.src || "",
    alt: b.alt || "",
    href: b.href || "",
    openInNewTab: b.openInNewTab !== false,
  };
}

function normalizeCitySlice(slice) {
  const s = deepClone(slice || { home: {}, designerDetails: {}, pages: {} });
  if (!s.home) s.home = {};
  if (!s.designerDetails) s.designerDetails = {};
  if (!s.pages) s.pages = {};
  if (!s.pages.projectIntro) s.pages.projectIntro = { bodyHtml: "" };
  if (!s.pages.contactRecovery) s.pages.contactRecovery = { bodyHtml: "" };
  if (s.home.banners && Array.isArray(s.home.banners)) {
    s.home.banners = s.home.banners.map(normalizeBanner);
  } else {
    s.home.banners = [];
  }
  if (!s.home.recommend || typeof s.home.recommend !== "object") {
    s.home.recommend = { cover: "", videoSrc: "", videoEmbed: "", showRecommendSection: true };
  } else {
    if (s.home.recommend.videoEmbed == null) s.home.recommend.videoEmbed = "";
    if (typeof s.home.recommend.showRecommendSection !== "boolean") {
      s.home.recommend.showRecommendSection = true;
    }
  }
  if (!s.home.studio) s.home.studio = { slides: [] };
  else {
    const st = s.home.studio;
    if (!Array.isArray(st.slides)) st.slides = [];
    if (!st.slides.length && (st.image || "").trim()) {
      st.slides = [{ image: String(st.image).trim(), caption: st.caption || "" }];
    }
  }
  if (s.home.designersHeading === undefined || s.home.designersHeading === null) {
    s.home.designersHeading = "设计师";
  }
  Object.keys(s.designerDetails || {}).forEach((kid) => {
    const det = s.designerDetails[kid];
    if (det && typeof det === "object" && det.magazineHeading === undefined) {
      det.magazineHeading = "美发杂志";
    }
  });
  return s;
}

function legacyToSlice(legacy) {
  return {
    home: deepClone(legacy.home),
    designerDetails: deepClone(legacy.designerDetails),
    pages: deepClone(legacy.pages),
  };
}

function createDefaultCmsFromLegacy(legacy) {
  const base = normalizeCitySlice(legacyToSlice(legacy));
  const cities = [
    { id: "yiwu", name: "义乌", sort: 1 },
    { id: "jinhua", name: "金华", sort: 2 },
    { id: "hangzhou", name: "杭州", sort: 3 },
  ];
  const cityContent = {};
  cities.forEach((c) => {
    cityContent[c.id] = normalizeCitySlice(base);
  });
  if (cityContent.hangzhou && cityContent.hangzhou.home && cityContent.hangzhou.home.banners[0]) {
    cityContent.hangzhou.home.banners[0].alt = cityContent.hangzhou.home.banners[0].alt || "杭州站";
  }
  if (cityContent.yiwu && cityContent.yiwu.home && cityContent.yiwu.home.banners[0]) {
    cityContent.yiwu.home.banners[0].alt = "义乌站 · " + (cityContent.yiwu.home.banners[0].alt || "轮播");
  }
  const foot = base.home.footer || {};
  return {
    version: 2,
    site: {
      siteName: "美发展示",
      companyName: "",
      companyAddress: "",
      companyPhone: "",
      copyrightText: foot.line1 || "©2019 版权所有",
      supportLine: foot.line2 || "",
      icp: foot.line3 || "",
      frontAccessPassword: "",
      frontGateVersion: 0,
    },
    cities,
    defaultCityId: "hangzhou",
    cityContent,
  };
}

function migrateIfNeeded() {
  if (fs.existsSync(CMS_FILE)) return;
  if (!fs.existsSync(LEGACY_FILE)) {
    fs.writeFileSync(
      CMS_FILE,
      JSON.stringify(createDefaultCmsFromLegacy({ home: {}, designerDetails: {}, pages: {} }), null, 2),
      "utf8"
    );
    return;
  }
  const legacy = JSON.parse(fs.readFileSync(LEGACY_FILE, "utf8"));
  const cms = createDefaultCmsFromLegacy(legacy);
  fs.writeFileSync(CMS_FILE, JSON.stringify(cms, null, 2), "utf8");
}

function stripLegacyOtherCity(cms) {
  if (!cms || !Array.isArray(cms.cities)) return;
  if (!cms.cities.some((c) => c && c.id === "other")) return;
  cms.cities = cms.cities.filter((c) => c && c.id !== "other");
  if (cms.cityContent && cms.cityContent.other) delete cms.cityContent.other;
  if (cms.defaultCityId === "other") {
    cms.defaultCityId = (cms.cities[0] && cms.cities[0].id) || "";
  }
}

function stripLegacyMembers(cms) {
  if (cms && Object.prototype.hasOwnProperty.call(cms, "members")) delete cms.members;
}

/** defaultCityId 不在 cities 列表里时，读到首页会「像缓存」一样错乱；纠正为排序后的首城 */
function ensureDefaultCityInList(cms) {
  if (!cms || !Array.isArray(cms.cities) || !cms.cities.length) return;
  const sorted = [...cms.cities].sort((a, b) => (a.sort || 0) - (b.sort || 0));
  const ids = new Set(sorted.map((c) => c && c.id).filter(Boolean));
  if (!cms.defaultCityId || !ids.has(cms.defaultCityId)) {
    cms.defaultCityId = sorted[0].id;
  }
}

function readCms() {
  migrateIfNeeded();
  const cms = JSON.parse(fs.readFileSync(CMS_FILE, "utf8"));
  const raw = JSON.stringify(cms);
  stripLegacyOtherCity(cms);
  stripLegacyMembers(cms);
  ensureDefaultCityInList(cms);
  if (JSON.stringify(cms) !== raw) writeCms(cms);
  return cms;
}

function writeCms(cms) {
  const tmp = CMS_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(cms, null, 2), "utf8");
  fs.renameSync(tmp, CMS_FILE);
}

function getSlice(cms, cityId) {
  const id = cityId && cms.cityContent[cityId] ? cityId : cms.defaultCityId || "hangzhou";
  const raw = cms.cityContent[id] || cms.cityContent[cms.defaultCityId];
  return normalizeCitySlice(raw);
}

/** 至少有一张缩略或大图 URL 视为有效好评图册 */
function hasUsableReviewPhotos(rg) {
  if (!rg || typeof rg !== "object") return false;
  const photos = Array.isArray(rg.photos) ? rg.photos : [];
  return photos.some((p) => {
    if (!p || typeof p !== "object") return false;
    return !!(String(p.full || "").trim() || String(p.thumb || "").trim());
  });
}

/**
 * 多城市下若当前城市某设计师未配置好评截图，则用默认城市同 ID 的 reviewGallery 补齐，
 * 避免后台只改了默认城、前台切到另一城时杂志点击仍是单张预览。
 */
function mergeReviewGalleryFallback(cms, slice, resolvedCityId) {
  if (!slice || !slice.designerDetails) return slice;
  const defId = cms.defaultCityId || "hangzhou";
  if (!resolvedCityId || resolvedCityId === defId) return slice;
  const defSlice = getSlice(cms, defId);
  const defDd = (defSlice && defSlice.designerDetails) || {};
  const out = deepClone(slice);
  const dd = out.designerDetails || {};
  Object.keys(dd).forEach((kid) => {
    const d = dd[kid];
    if (!d) return;
    if (hasUsableReviewPhotos(d.reviewGallery)) return;
    const fb = defDd[kid] && defDd[kid].reviewGallery;
    if (hasUsableReviewPhotos(fb)) {
      d.reviewGallery = deepClone(fb);
    }
  });
  return out;
}

function publicPayload(cms, cityId) {
  const slice = getSlice(cms, cityId);
  return {
    version: cms.version || 2,
    cityId: cityId && cms.cityContent[cityId] ? cityId : cms.defaultCityId,
    home: slice.home,
    designerDetails: slice.designerDetails,
    pages: slice.pages,
  };
}

module.exports = {
  CMS_FILE,
  LEGACY_FILE,
  migrateIfNeeded,
  readCms,
  writeCms,
  getSlice,
  publicPayload,
  deepClone,
  normalizeCitySlice,
  mergeReviewGalleryFallback,
  hasUsableReviewPhotos,
};
