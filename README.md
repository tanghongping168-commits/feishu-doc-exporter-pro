# Feishu Doc Exporter Pro · 飞书云文档侧边栏批量导出 Markdown 扩展

![License: All Rights Reserved](https://img.shields.io/badge/License-All%20Rights%20Reserved%20(Non--Open--Source)-d93025.svg) ![Vue 3](https://img.shields.io/badge/Vue-3-4FC08D?logo=vue.js) ![TypeScript](https://img.shields.io/badge/TypeScript-Monorepo-3178C6?logo=typescript) ![Turborepo](https://img.shields.io/badge/Turborepo-pnpm-EF4444?logo=turborepo)

## 一、项目定位与核心痛点

在知识库迁移、本地 Obsidian/AI 知识库构建过程中，单篇导出飞书/Lark 云文档耗时费力，且大批量下载时一旦页面刷新或网络抖动就得从头再来。

基于模块化 Monorepo 架构，我重点开发了增强型 **Side Panel 侧边栏批量导出工作台**、**本地文件系统直写**、**断点续传检查点**与**导出历史管理**能力，让飞书云文档批量转存 Markdown 变得稳定高效。

## 二、核心功能与技术亮点

- **Side Panel 沉浸式批量导出工作台**：独立侧边栏实时展示知识库树形结构（`WikiTreeNode`）、导出进度、成功/失败计数与任务控制（开始 / 暂停 / 重试 / 清理）。
- **本地目录直写（File System Access API）**：支持直接授权本地文件夹批量落盘 Markdown 与关联资源，摆脱浏览器海量零散弹窗下载。
- **断点续传与导出历史追踪**：持久化记录批次检查点（Checkpoint），中断后可继续导出；内置历史记录面板便于回溯核对。
- **单篇极速转换与打包下载**：同时支持一键下载/复制 Markdown、保留完整图片/表格/代码块解析，以及基于 `@zip.js/zip.js` 的流式压缩打包。
- **多包 Monorepo 工程规范**：采用 pnpm + Turborepo 管理，分离核心解析包、公共工具包与浏览器扩展应用，配套 Vitest 与 Playwright E2E 测试。

## 三、系统架构与实现思路

```text
feishu-doc-exporter-pro/
├── apps/
│   ├── chrome-extension/      # Vue 3 + Tailwind MV3 扩展（含自定义 Side Panel 与 Batch Workbench）
│   └── chrome-extension-e2e/  # Playwright 端到端测试套件
└── packages/
    ├── lark/                  # 飞书 Doc/Docx/Wiki → Markdown 核心转换引擎
    ├── common/                # 跨包通用工具与类型契约
    └── typescript-config/     # 统一 TS 编译配置预设
```

## 四、本地运行与环境配置

**环境要求**：Node.js `22.12.0+`、pnpm。

```powershell
# 1. 安装依赖
pnpm install

# 2. 全量构建与校验
pnpm run build
pnpm run type-check
pnpm run test
```

构建完成后，在 Chrome / Edge 扩展管理页面开启「开发者模式」，加载 `apps/chrome-extension/dist` 即可体验侧边栏批量导出功能。

## 五、效果展示

> *待补充界面截图（推荐补充：Side Panel 知识库树与批量导出进度面板、本地目录直写授权与导出历史视图）。*

<!-- ![侧边栏批量导出](docs/screenshots/sidepanel-batch.png) -->

---

## 版权与非开源声明（All Rights Reserved）

**Copyright © 2026 tanghongping168-commits. All Rights Reserved.**

本项目整体源码仅供**公开展示与个人作品集浏览**，**不构成任何形式的开源授权**。

- 未经作者书面授权，严禁任何个人或组织以任何形式对本项目原创代码、扩展模块、架构设计、文档及衍生内容进行复制、修改、商用、集成、外包交付或二次分发。
- 详情请参阅根目录 [`LICENSE`](LICENSE) 文件。
- 项目中涉及的少量第三方基础组件/字体许可归属已于 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md) 中单独列明，相关第三方部分保留其原权利声明。
- 如需商业使用、技术交流或定制授权，请通过 GitHub 主页联系作者获取书面许可。
