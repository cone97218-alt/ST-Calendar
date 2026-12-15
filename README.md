# ST-Calendar（剧情日历 & 环境天气独立酒馆助手脚本）

从 [ST-TwoMoreThings](https://github.com/cone97218-alt/ST-TwoMoreThings) 抽离并重构的独立 SillyTavern 酒馆助手脚本。

## 功能特性
- **魔法棒菜单入口**：点击酒馆输入框左侧魔法棒（`#extensionsMenu`）中的「剧情日历」即可打开。
- **历法与节日**：内置公历、全球国家/地区 Nager.Date 节假日库、完全自定义历法（月数、每月天数、周循环、纪年）与预设保存。
- **环境天气系统**：支持二十四节气、现代气温/古代物候双文风、古地名映射、天气连续性、剧情锁天气与重新随机。
- **作息与节假日感知**：可配置工作日/休息日、节日重合策略与 24h 时段细化提示词。
- **柏宝书 / 柏宝绘深度联动**：
  - 自动从 `STBaiBaiBook` / `bbs_leaf` 读取剧情时间、地点与压缩剧情记忆；
  - 自动发现柏宝书 / 柏宝绘已保存的副 API 渠道，一键复用；
  - 也支持在「设置 → 接口与注入」中填写**独立副 API**（含拉取模型列表与连通性测试）或跟随主接口。
- **上下文自动注入**：通过 SillyTavern 原生 `setExtensionPrompt`，按开关自动将日历线索、作息与天气注入主对话。
- **IndexedDB 存储**：按角色/群聊隔离存储日历数据，不占用 `localStorage`。

## 使用方式
1. **直接本地使用**：将构建产物 `dist/st-calendar.bundle.js` 的内容直接粘贴到酒馆助手新建脚本中保存并启用。
2. **GitHub 远程热更新**：将本目录推送至 `cone97218-alt/ST-Calendar` 仓库后，把 `loader.js` 粘贴到酒馆助手中即可自动热更新。

## 本地构建
```bash
node scripts/build.mjs
```
