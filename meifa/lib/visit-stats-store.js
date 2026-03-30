const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");
const STATS_FILE = path.join(DATA_DIR, "visit-stats.json");
/** 单次查询最多包含的日历天数（含首尾），防止恶意超大区间 */
const MAX_RANGE_DAYS = 400;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
}

function readRaw() {
  ensureDir();
  if (!fs.existsSync(STATS_FILE)) {
    return { total: 0, byDay: {} };
  }
  try {
    return JSON.parse(fs.readFileSync(STATS_FILE, "utf8"));
  } catch (e) {
    return { total: 0, byDay: {} };
  }
}

function writeRaw(data) {
  ensureDir();
  const tmp = STATS_FILE + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmp, STATS_FILE);
}

function formatKeyFromDate(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return y + "-" + m + "-" + day;
}

function parseKeyToDate(key) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || "").trim());
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

function isValidDateKey(s) {
  return !!parseKeyToDate(s);
}

function todayKey() {
  return formatKeyFromDate(new Date());
}

/** 枚举 [fromKey, toKey] 每一天（含），字符串 YYYY-MM-DD 比较 */
function enumerateDays(fromKey, toKey) {
  const a = parseKeyToDate(fromKey);
  const b = parseKeyToDate(toKey);
  if (!a || !b) return [];
  if (a > b) return enumerateDays(toKey, fromKey);
  const out = [];
  const cur = new Date(a);
  const end = new Date(b);
  while (cur <= end) {
    out.push(formatKeyFromDate(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return out;
}

function incrementPv() {
  const data = readRaw();
  data.total = (data.total || 0) + 1;
  data.byDay = data.byDay && typeof data.byDay === "object" ? data.byDay : {};
  const k = todayKey();
  data.byDay[k] = (data.byDay[k] || 0) + 1;
  writeRaw(data);
}

/**
 * @param {{ from?: string, to?: string }} opts - 均为 YYYY-MM-DD；缺省则最近 30 天（含今日）
 */
function getSummary(opts) {
  const data = readRaw();
  const byDay = data.byDay && typeof data.byDay === "object" ? data.byDay : {};
  const allTimeTotal = data.total || 0;
  const kToday = todayKey();
  const todayCount = byDay[kToday] || 0;

  let from = (opts && opts.from) || "";
  let to = (opts && opts.to) || "";
  if (!from || !to || !isValidDateKey(from) || !isValidDateKey(to)) {
    const end = new Date();
    const start = new Date();
    start.setDate(start.getDate() - 29);
    from = formatKeyFromDate(start);
    to = formatKeyFromDate(end);
  }
  if (from > to) {
    const t = from;
    from = to;
    to = t;
  }

  let days = enumerateDays(from, to);
  if (days.length > MAX_RANGE_DAYS) {
    const err = new Error("日期区间过长（最多 " + MAX_RANGE_DAYS + " 天），请缩小范围");
    err.code = "RANGE_TOO_LARGE";
    throw err;
  }

  let rangeTotal = 0;
  const daily = days.map((d) => {
    const c = byDay[d] || 0;
    rangeTotal += c;
    return { date: d, count: c };
  });

  const rangeDayCount = days.length;
  const avgPerDay =
    rangeDayCount > 0 ? Math.round((rangeTotal / rangeDayCount) * 100) / 100 : 0;

  return {
    allTimeTotal,
    today: todayCount,
    rangeFrom: from,
    rangeTo: to,
    rangeTotal,
    rangeDayCount,
    avgPerDay,
    daily,
  };
}

module.exports = {
  incrementPv,
  getSummary,
};
