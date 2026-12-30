# 宝塔路由修复（待生产管理员批准）
现有静态站 GitHub Actions 仅部署文件，不控制 Nginx。网页 PR 不会修改生产 Nginx。线上未知 URL 目前返回首页 200；必须单独修复实际服务器配置。
1. 在宝塔网站设置 / 配置文件中，先确认 aladincw.cn 的实际 HTTPS server 块、站点根目录、已有 include/伪静态规则和 SSL、ACME 配置。备份实际配置及相关 include 文件；不要覆盖整份 vhost。
2. 检查并移除仅针对本网站的错误首页回退（常见为 `try_files $uri $uri/ /index.html` 或等价 rewrite），将 `nginx-site-routing.conf` 片段的精确旧英文 URL 转向、404 与 `location /` 合并到现有 HTTPS server。如果已有相同 location / error_page，替换而非重复。保留所有 SSL、证书续期、HTTP 跳转、安全访问策略、日志、其它应用配置。
3. 先部署含 `404.html` 的静态站文件。再执行 `nginx -t` 或宝塔实际 Nginx 二进制的同等命令；不成功则不重载、恢复备份。成功后使用宝塔重载或已验证的 `nginx -s reload`。不关闭服务器或扩大权限。
4. 验证 `/`、`/robots.txt`、`/sitemap.xml`、两个核心服务页及已核实的百度/Bing验证文件仍为预期状态，新未知 URL 必须 404；`/en/` 与已知六个旧英文页必须 301 到对应中文 URL，中文目标200，不形成循环。若异常，恢复配置备份，重新 `nginx -t` 后重载。旧英文静态页内建无索引转向兜底，不能替代真实HTTP重定向。
5. 现有百度有效验证文件、真实验证 meta、ICP备案、站点证书、域名与 DNS 不改；本次清理仅删除原首页假占位字符串，真实验证需在百度站长后台另行核实。
