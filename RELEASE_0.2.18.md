# Wendaflow 0.2.18

## 新内容

- **Linux 桌面版更流畅**：电脑上装有 Chrome、Chromium、Edge、Brave 或 Vivaldi 时，Wendaflow 会用它打开一个独立窗口，平移和缩放画布明显更顺。没有这些浏览器时，仍使用系统自带的网页组件。
  - 使用单独的用户数据，不影响平时浏览器里的书签和登录。
  - 第一次打开时，原来的画布、设置和模型密钥会自动搬过去。
  - 在 niri、Sway、Hyprland 等平铺桌面上没有标题栏；GNOME、KDE 上保留浏览器的细标题栏。
  - 想继续使用系统自带组件，启动时设置 `WENDAFLOW_WEBVIEW=1`。

Windows 和 Mac 的功能与 0.2.17 相同。
