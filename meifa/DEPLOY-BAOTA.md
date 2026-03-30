# 宝塔面板部署说明

你的项目放在宝塔「网站根目录」后，需要 **Node 进程跑 `server.js`**，再用 **Nginx 反向代理** 到本机端口（默认 **3840**）。不能只上传 HTML，否则 `/api/*`、后台保存、上传都不会工作。

站点目录以你在宝塔里创建的为准，例如 **`/www/wwwroot/47.242.164.190/`** 或绑定域名后的目录；下文用 **`/www/wwwroot/你的站点/`** 表示。

---

## 1. 上传哪些文件

- 上传 **整个项目文件夹内容** 到 **`/www/wwwroot/你的站点/`**。
- **不要上传** 本机 `node_modules`（体积大，且 Windows 与 Linux 二进制可能不兼容）。
- **必须上传**：`server.js`、`package.json`、`package-lock.json`、`lib/`、`admin/`、`js/`、`data/`（至少要有 `cms.json` 或让它自动生成）、各 `.html` 等。
- 首次部署若无 `uploads` 文件夹，程序会自动创建；本地若有上传的图片，请一并上传 `uploads/`。
- 目录里已有的 **`.user.ini`** 是 PHP 相关配置，可保留，一般不影响 Node；若整站走反代到 Node，最终以 Nginx 配置为准。

---

## 2. 宝塔安装 Node.js

1. 宝塔面板 → **软件商店** → 搜索 **Node 版本管理器**（或 **PM2 管理器**）并安装。
2. 安装 **Node 20 LTS**（或 18 LTS），终端执行 `node -v`、`npm -v` 确认可用。

---

## 3. 安装依赖（在服务器上）

**方式 A：宝塔「终端」**

```bash
cd /www/wwwroot/你的站点/
npm install --production
```

**方式 B：SSH 同上。**

---

## 4. 修改 PM2 配置里的密码

编辑项目内的 **`ecosystem.config.cjs`**：

1. **`cwd` / `script`**：已使用 **`__dirname`**，与项目所在目录无关，**换服务器一般不必改路径**。
2. **`env.ADMIN_PASSWORD`**：改成 **高强度后台密码**（不要用默认演示密码）。

保存后上传到服务器覆盖原文件（或直接在服务器文件管理里编辑）。

---

## 5. 用 PM2 启动（推荐）

PM2 需用 **npm 全局安装**：`npm install -g pm2`（不要用 `apt install pm2`，多数发行版无此包）。

在终端进入项目目录：

```bash
cd /www/wwwroot/你的站点/
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

按 `pm2 startup` 提示再执行一条命令，实现**开机自启**。

常用命令：

- `pm2 list` — 查看状态  
- `pm2 logs meifa-show` — 看日志  
- `pm2 restart meifa-show` — 改代码或改密码后重启  

若你改动了 `ecosystem.config.cjs` 里的环境变量，可：

```bash
pm2 delete meifa-show
pm2 start ecosystem.config.cjs
pm2 save
```

---

## 6. Nginx 反向代理（必须）

否则浏览器访问 80 端口只会走默认静态站，`/api/cities` 等请求到不了 Node。

1. 宝塔 → **网站** → 选中该站点（IP 或域名）→ **设置**。
2. **配置文件** 或 **反向代理**（不同版本界面略有差异）：
   - 添加反向代理：**目标 URL** 填 `http://127.0.0.1:3840`（与 `PORT`/ecosystem 里一致）。
   - **整站** 流量都应转到 Node（不要只代理 `/api`，因为前台页面也由 Express 提供；若只代理 `/api` 需额外精细规则，新手易错）。
3. 仓库 `deploy/` 下有按 IP 命名的 **示例配置**（如 `baota-site-47.242.164.190.conf`），其中 `server_name`、`root`、`include`、日志路径须与 **宝塔为该站点生成的路径一致**；建议以面板当前配置为准，只合并 `location /` 反代与 `client_max_body_size`。
4. 在宝塔 **安全** / 云厂商安全组中放行 **80**、**443**（若启用 SSL）。

配置保存后重载 Nginx。访问：

- 前台：`http://你的IP或域名/`  
- 后台：`http://你的IP或域名/admin/login.html`  

---

## 7. HTTPS（可选）

宝塔该站点 → **SSL** → Let's Encrypt 申请证书并开启强制 HTTPS。

---

## 8. 验证与排错

| 现象 | 可能原因 |
|------|----------|
| 首页能开，城市/设计师无数据 | Nginx 仍走静态文件，未反代到 Node；或 PM2 未启动 |
| 后台登录成功但保存失败 | 反代未包含 PUT/大请求体；检查 Nginx `client_max_body_size`（宝塔默认一般够用，若图很大可调到 20m+） |
| `502 Bad Gateway` | Node 未监听 3840 / 端口与反代不一致 / 防火墙拦了本机回环（少见） |
| 改密码不生效 | 未 `pm2 restart`，或仍在用旧进程 |
| PM2 报 `Script not found` 旧路径 | 服务器上仍是旧版 `ecosystem.config.cjs`；应使用当前仓库版本（`cwd: __dirname`） |

---

## 9. 备份

定期备份 **`data/`** 与 **`uploads/`**，这是客户内容与上传资源。
