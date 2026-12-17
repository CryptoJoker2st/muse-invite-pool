# 黑猫码池 · Muse 邀请码共享池

免费领取 Muse 邀请码，有多的也留一个给下一位。独立社区项目，与 Meta 无关。

- 领取：优先发被领次数最少的码，一键复制
- 反馈：兑换成功 / 已失效，坏码自动少发或移出
- 分享：提交 6 位邀请码，或粘贴完整邀请链接自动提取
- 无账号系统，不收集个人信息；提交和领取按 IP 限流

## 技术

Cloudflare Pages（静态前端 `public/`）+ Pages Functions（`functions/api/`）+ D1 数据库。
全部在 Cloudflare 免费额度内。

## 部署

1. 在 Cloudflare 控制台 **Storage & Databases → D1** 创建数据库 `muse-invite-pool`，
   打开它的 **Console**，把 `schema.sql` 整段粘贴执行。
2. **Workers & Pages → Create → Pages → Connect to Git**，选这个仓库；
   构建命令留空，输出目录填 `public`。
3. 部署后进项目 **Settings → Bindings**，添加 D1 绑定：
   变量名 `DB`，选刚建的数据库。然后在 **Deployments** 里重新部署一次。
4. （可选）**Custom domains** 添加 `muse.smellycat0222.xyz`，
   再到 Porkbun 给域名加一条 CNAME：主机名 `muse`，指向 `<项目名>.pages.dev`。

## 本地自检

```bash
node test/test.mjs
```
