# personal-plugins

个人的 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 插件仓库，一个目录 = 一个可独立安装的
bundle。所有插件都满足：目标 **DSH 0.2.x**、**只由你手动触发**（不会自动激活）、**无构建步骤、运行时不依赖
`@deepseek-ai/*`**。

[English](README.md)

## 插件

| 插件 | 命令 | 作用 |
| --- | --- | --- |
| [grill-me](plugins/grill/README.zh.md) | `/grill-me` | 以「轮」为单位审问你的方案——每轮一张 `ask_user_question` 卡片问完整条前沿——直到计划完全确定，再通过 plan mode 交出决策记录。 |
| [handoff](plugins/handoff/README.zh.md) | `/handoff` | 把下一段会话要用的交接文档写进系统临时目录：时间戳、工作目录、git 状态、已定决策、未决问题、坑、以及该先读哪些产物。 |

```text
/grill-me <目标>   →  先问清楚，再写代码
/handoff <焦点>    →  给下一段会话留好上下文
```

两个命令都刻意做成手动触发：它们不主动介入，因为「现在该不该被审问」「现在是不是交接的好时机」是你的判断，
不是模型的判断。

## 安装

每个目录都是完整 bundle。不发布 npm，也不进插件市场——这是个人工具。

1. 打开 Web UI → **Settings** → **Plugins** → **Add plugin**。
2. 粘贴某个插件目录的绝对路径，例如 `<checkout>/plugins/handoff`。
3. 新开会话，按该插件 README 试一下命令。

安装一个插件不会连带安装其他插件：它们是彼此独立的 bundle，有各自的行。

## 目录结构

```text
personal-plugins/
├── plugins/
│   ├── grill-me/             dsh-plugin-grill
│   │   ├── lib/index.js      插件本体（无构建）
│   │   ├── cordis.patch.yml  插入的 Host 行
│   │   ├── locale/           展示元数据，中英各一份
│   │   ├── docs/             详情图、设计说明
│   │   ├── test/             基于假 Host 的行为测试
│   │   └── package.json      dsh.bundle 契约
│   └── handoff/              dsh-plugin-handoff，同样的形状
├── scripts/                  仓库级检查（零依赖）
└── .github/workflows/        ci（矩阵）+ release（按插件打 tag）
```

每个插件目录都是自包含的：可以单独拷走、单独安装。共享的只有许可证、检查脚本和发布流水线。

## 共同规则

- **只支持 0.2.x**：每个插件的 `dsh.compatibility.dsh` 都是 `>=0.2.0-0 <0.3.0-0`。
- **运行时不 import Harness 包**：profile 里的解析可能命中 `@deepseek-ai/*` 的旧副本，`scripts/check.mjs` 会强制检查。
- **无构建步骤**：`lib/index.js` 就是发布源。
- **只由用户触发**：不允许自动激活、不允许无命令注入引导、不允许自己发起模型请求。
- **展示元数据属于交付物**：标题、描述、详情图、原创图标，中英双份。

## 开发

```sh
npm test        # 所有插件的行为测试
npm run check   # 清单、patch、locale、详情文档、图标、导入规则
npm run pack:dry # 逐个打包并校验 tarball 内容
npm run plugins # 输出插件目录名 JSON（CI 用）
```

单个插件可以只跑自己的测试：`node --test plugins/<name>/test/*.test.mjs`。

## 发布

tag 带插件名，因为各插件版本独立演进：

```sh
git tag -a handoff-v0.1.0 -m "handoff v0.1.0"
git push origin handoff-v0.1.0
```

`.github/workflows/release.yml` 会校验 tag 与 `plugins/<plugin>/package.json` 的版本一致、跑该插件的测试、
打包，并把 tarball 挂到对应的 GitHub Release。没有插件前缀的旧 tag（`v0.1.0`）属于历史，不会触发。

## 许可

[MIT](LICENSE) © 2026 minh
