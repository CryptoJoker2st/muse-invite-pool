# 黑猫码池 · Muse 邀请码共享池

免费领取 Muse 邀请码，有多的也留一个给下一位。独立社区项目，与 Meta 无关。

- 领取：优先发被领次数最少的码，一键复制
- 反馈：兑换成功 / 已失效，坏码自动少发或移出
- 分享：提交 6 位邀请码，或粘贴完整邀请链接自动提取
- 无账号系统，不收集个人信息；提交和领取按 IP 限流

## 技术

Cloudflare Workers（静态前端 `public/` + API `src/`，`wrangler.toml` 已配好）+ D1 数据库。
也兼容 Pages Functions（`functions/api/`）。全部在 Cloudflare 免费额度内。

## 部署

1. 在 Cloudflare 控制台 **Storage & databases → D1 SQL Database** 创建数据库
   `muse-invite-pool`，打开它的 **Console**，把 `schema.sql` 里的三条语句逐条执行
   （不要整段粘贴，注释会吞掉后面的语句）。
2. **Workers & Pages → Create application → From Git repository**，授权 GitHub
   （只选这个仓库），选 `muse-invite-pool` 部署。`wrangler.toml` 会被自动识别，
   不用填构建命令。
3. 部署后进项目 **Settings → Bindings**，添加 D1 绑定：
   变量名 `DB`，选刚建的数据库。然后重新部署一次。
4. （可选）**Settings → Domains & Routes** 添加自定义域名 `muse.smellycat0222.xyz`，
   按提示到 Porkbun 加 DNS 记录。

## 本地自检

```bash
node test/test.mjs
```
