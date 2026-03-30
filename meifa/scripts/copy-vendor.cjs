/**
 * 将 Alpine、Swiper 拷到 vendor/，并下载 Tailwind Play CDN 脚本到本地（失败时可走 HTML 里的 onerror 回退）。
 * 后台 Summernote：jquery + summernote 从 node_modules 拷贝，图标字体从 jsdelivr 拉取（npm 包内不含 woff2 等）。
 * 在仓库根目录执行: node scripts/copy-vendor.cjs
 * Summernote 的 npm postinstall 含 husky，安装请用: npm install --ignore-scripts
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..");
const VENDOR = path.join(ROOT, "vendor");
const ADMIN_VENDOR = path.join(ROOT, "admin", "vendor");
const SUMMERNOTE_VER = "0.8.20";

function copy(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

async function downloadTailwind(dest) {
  const res = await fetch("https://cdn.tailwindcss.com");
  if (!res.ok) throw new Error("HTTP " + res.status);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(dest, buf);
}

async function downloadFile(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(url + " → HTTP " + res.status);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
}

async function downloadFileMirrors(urls, dest) {
  let lastErr;
  for (const url of urls) {
    try {
      await downloadFile(url, dest);
      return;
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr;
}

async function copyAdminVendor() {
  const jq = path.join(ROOT, "node_modules", "jquery", "dist", "jquery.min.js");
  const snCss = path.join(ROOT, "node_modules", "summernote", "dist", "summernote-lite.min.css");
  const snJs = path.join(ROOT, "node_modules", "summernote", "dist", "summernote-lite.min.js");
  if (!fs.existsSync(jq) || !fs.existsSync(snJs)) {
    console.warn("跳过 admin/vendor：未安装 jquery 或 summernote（npm install --ignore-scripts）");
    return;
  }
  fs.mkdirSync(ADMIN_VENDOR, { recursive: true });
  copy(jq, path.join(ADMIN_VENDOR, "jquery.min.js"));
  copy(snCss, path.join(ADMIN_VENDOR, "summernote-lite.min.css"));
  copy(snJs, path.join(ADMIN_VENDOR, "summernote-lite.min.js"));
  const fontDir = path.join(ADMIN_VENDOR, "font");
  const fontFiles = ["summernote.eot", "summernote.woff2", "summernote.woff", "summernote.ttf"];
  for (const fname of fontFiles) {
    try {
      await downloadFileMirrors(
        [
          `https://cdn.jsdelivr.net/npm/summernote@${SUMMERNOTE_VER}/dist/font/${fname}`,
          `https://unpkg.com/summernote@${SUMMERNOTE_VER}/dist/font/${fname}`,
        ],
        path.join(fontDir, fname)
      );
    } catch (err) {
      console.warn("Summernote 字体 " + fname + ":", err.message);
    }
  }
  console.log("OK: admin/vendor（jquery + summernote + font）");
}

async function main() {
  fs.mkdirSync(VENDOR, { recursive: true });

  const alpineFrom = path.join(ROOT, "node_modules", "alpinejs", "dist", "cdn.min.js");
  const swiperJs = path.join(ROOT, "node_modules", "swiper", "swiper-bundle.min.js");
  const swiperCss = path.join(ROOT, "node_modules", "swiper", "swiper-bundle.min.css");

  if (!fs.existsSync(alpineFrom)) {
    console.error("请先执行 npm install（需要 alpinejs）");
    process.exit(1);
  }
  copy(alpineFrom, path.join(VENDOR, "alpine.min.js"));
  copy(swiperJs, path.join(VENDOR, "swiper-bundle.min.js"));
  copy(swiperCss, path.join(VENDOR, "swiper-bundle.min.css"));

  const twDest = path.join(VENDOR, "tailwind.cdn.js");
  try {
    await downloadTailwind(twDest);
    console.log("OK: vendor/tailwind.cdn.js");
  } catch (e) {
    console.warn("Tailwind 下载失败（将使用页面里的 CDN 回退）:", e.message);
  }
  console.log("OK: vendor alpine + swiper");

  await copyAdminVendor();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
