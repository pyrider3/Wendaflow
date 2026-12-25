# 构建 Wendaflow

## 环境

- Node.js 22.19+（内置的 Pi 需要这个版本；也满足 Vite 的要求）
- npm

安装依赖并验证：

```bash
npm ci
npm run test:quick-thought
npm run build
```

开发模式：

```bash
npm run app
```

## 部署

`npm run build` 生成 `dist/` 静态文件。公开部署见 [deployment/PUBLIC_WEB.md](../deployment/PUBLIC_WEB.md)，个人云存储见 [deployment/PERSONAL_CLOUD.md](../deployment/PERSONAL_CLOUD.md)。

## 桌面安装包

`desktop/` 用 Tauri 把网页端和本地后端装进一个窗口。它使用系统自带的网页组件，所以安装包只有几 MB。电脑上没有 Node.js 22.19+ 时，第一次打开会下载一份官方 Node.js（约 30 MB，校验 SHA-256），只给 Wendaflow 用。

```bash
npm ci && npm run build
cd desktop && npm ci && npm run icons
npm run build -- --bundles deb,rpm   # Windows 用 nsis；Mac 用 --target universal-apple-darwin --bundles app,dmg
node collect.mjs                     # 整理到 release/desktop/
```

每种安装包要在对应的系统上构建。`.github/workflows/desktop.yml` 会在 GitHub 上构建三个系统的安装包，并各安装、打开一次做检查；推送 `v*` 标签时还会生成发布草稿。Mac 版没有 Apple 开发者签名，第一次打开要在“系统设置 → 隐私与安全性”里允许。

## 服务端与管理端

- `notification-server/`：通知服务端。
- `notification-manager/`：服务端管理桌面应用及 PostgreSQL 部署文件。

部署前复制 `.env.example` 并生成新的随机密钥。不要使用示例值，也不要把 `.env` 提交到仓库。
