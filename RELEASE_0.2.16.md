# Wendaflow 0.2.16

## 新内容

- **Pi 图形化登录**：不用再打开命令行。没登录时，行动模式的输入框里会出现“登录 Pi”，可以用 ChatGPT、Claude Pro/Max、GitHub Copilot、Kimi、SuperGrok、Meta 等订阅账号登录，也可以粘贴 API 密钥。在 设置 → 行动模式 → 账号与用量 里管理账号。Google AI Ultra 仍需在 Pi 的终端窗口里登录。
- **内置 Pi 升级到 1.11.0**。
- **桌面版去掉了系统边框**：窗口按钮融入应用顶栏；按住顶栏拖动窗口，双击最大化或还原。

## 修复

- 桌面版从访达或启动器打开时，可能找不到已经安装的 Antigravity、Codex、Claude Code、Grok Build 等命令行工具。
- Mac 上只装了 Antigravity 应用、没装命令行版 `agy` 时，会明确提示并给出安装命令。
