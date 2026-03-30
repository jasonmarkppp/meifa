/**
 * PM2 启动配置（宝塔 / Linux）
 * 用法：在项目根目录执行  pm2 start ecosystem.config.cjs
 * cwd 使用 __dirname，换服务器/换目录无需改本文件。
 */
const path = require("path");

module.exports = {
  apps: [
    {
      name: "meifa-show",
      script: path.join(__dirname, "server.js"),
      cwd: __dirname,
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "400M",
      env: {
        NODE_ENV: "production",
        PORT: 3840,
        /** 单文件上传上限（MB），视频大时可改为 800 等；需同步 Nginx client_max_body_size */
        UPLOAD_MAX_MB: 500,
        /** 务必改为高强度密码后再启动 */
        ADMIN_PASSWORD: "请改为强密码",
        /** 可选：前台访客密码（与 CMS「站点」里配置二选一，设了则以环境变量为准）。修改后把 FRONT_GATE_VERSION +1 可让已验证浏览器重新输入 */
        // FRONT_GATE_PASSWORD: "你的前台密码",
        // FRONT_GATE_VERSION: 1,
      },
    },
  ],
};
