const path = require("path");
const fs = require("fs");

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg", ".bmp", ".ico"]);
/** 与后台上传、视频直链一致，用于图库列表与重命名校验 */
const VIDEO_EXT = new Set([".mp4", ".webm", ".ogg", ".mov", ".m4v", ".mkv"]);

function isSafeUploadBasename(name) {
  if (!name || typeof name !== "string") return false;
  const base = path.basename(name);
  if (base !== name) return false;
  if (name.includes("..")) return false;
  return /^[\w.\u4e00-\u9fff-]+$/.test(name) && name.length <= 200;
}

function isImageFile(filename) {
  const ext = path.extname(filename).toLowerCase();
  return IMAGE_EXT.has(ext);
}

function isVideoFile(filename) {
  const ext = path.extname(filename).toLowerCase();
  return VIDEO_EXT.has(ext);
}

function isListableMediaFile(filename) {
  return isImageFile(filename) || isVideoFile(filename);
}

function resolveUploadPath(uploadDir, name) {
  if (!isSafeUploadBasename(name)) return null;
  const full = path.join(uploadDir, name);
  const resolved = path.resolve(full);
  const root = path.resolve(uploadDir);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) return null;
  return resolved;
}

function listMediaFiles(uploadDir) {
  if (!fs.existsSync(uploadDir)) return [];
  const names = fs.readdirSync(uploadDir);
  const items = [];
  for (const name of names) {
    if (!isSafeUploadBasename(name)) continue;
    const full = path.join(uploadDir, name);
    let st;
    try {
      st = fs.statSync(full);
    } catch (e) {
      continue;
    }
    if (!st.isFile() || !isListableMediaFile(name)) continue;
    items.push({
      name,
      url: "/uploads/" + encodeURI(name),
      size: st.size,
      mtime: st.mtimeMs,
    });
  }
  items.sort((a, b) => b.mtime - a.mtime);
  return items;
}

module.exports = {
  isSafeUploadBasename,
  isImageFile,
  isVideoFile,
  isListableMediaFile,
  resolveUploadPath,
  listMediaFiles,
  IMAGE_EXT,
  VIDEO_EXT,
};
