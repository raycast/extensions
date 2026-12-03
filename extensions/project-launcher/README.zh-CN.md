# Project Launcher

简体中文 | [English](README.md)

一个搜索框，找到机器上的所有项目。Project Launcher 把 **VS Code**、**Cursor**、**Windsurf**、**VSCodium** 和 **Winc** 的最近打开项目，与你选择索引的目录合并成一份列表，按 frecency 排序，再在你想要的地方打开。

## 功能

- **一份统一的列表。** 同一个文件夹在三个编辑器里打开过，只显示一行，三个来源作为徽章并列 —— 每个徽章是编辑器自己的图标，打包在 `assets/` 里，不依赖编辑器是否安装。
- **单个文件也算。** 索引目录里散落的脚本、笔记本或笔记同样是项目，和文件夹一样在编辑器里打开。隐藏文件会跳过。
- **包含远程工作区。** SSH、WSL 和 dev container 项目与本地项目并列，通过编辑器的 URL scheme 重新打开。
- **只读你启用的来源。** 每个编辑器在扩展设置里各有一个开关；只要配置了至少一个目录，目录扫描就会运行。未启用的来源永远不会被读取。
- **Frecency 排序。** 最近打开和经常打开的权重都计入，与 Quick Open Project 的排序方式一致。
- **按名称和路径模糊搜索。** `winc` 能找到 `~/dev/winc-vscode-project`；`dev/winc` 也能找到，得分略低。
- **置顶项目** 始终在最上方，单独分组。
- **编辑器、备用编辑器、终端、Finder / 资源管理器** —— 另有 _Open With_、复制路径、复制名称。
- **已删除的项目会被告知**，不会静默失败：打开一个已不存在的目录会弹出 toast，而不是毫无反应。
- **可删除历史。** 项目可以从某个编辑器的最近列表里真正删掉：条目是从该编辑器自己的存储中删除，而不是在这里隐藏。扫描出来的目录没有这个动作，因为它们本来就没有被记录过。

## 数据来源

| 来源     | 读取位置                                                         |
| -------- | ---------------------------------------------------------------- |
| VS Code  | `~/Library/Application Support/Code/User/globalStorage`          |
| Cursor   | `~/Library/Application Support/Cursor/User/globalStorage`        |
| Windsurf | `~/Library/Application Support/Windsurf/User/globalStorage`      |
| VSCodium | `~/Library/Application Support/VSCodium/User/globalStorage`      |
| Winc     | `~/Library/Application Support/winc/state.json`（`recent` 数组） |
| Scan     | 你所配置目录的直接子项：文件夹**和**文件                         |

Windows 上同样的路径位于 `%APPDATA%\<editor>\User\globalStorage`。若某个 build 在多个安装之间共享状态，最近列表会改放在 `~/.<build>-shared/sharedStorage/state.vscdb`，这个位置会被优先检查。

Raycast 本身只提供 macOS 与 Windows 版本，`platforms` 声明的就是这两个。Windows 上通过 `node:sqlite` 读取状态数据库；`sqlite3` 命令行只是 macOS 的兜底，Windows 上不会使用。

### 最近列表到底是怎么读的

VS Code 家族把同一份信息存在三个不同位置，取决于 build：

1. **`globalStorage/state.vscdb`** —— 表 `ItemTable`，键为 `recently.opened`（当前 build）或 `history.recentlyOpenedPathsList`（较旧的 build）。条目有序，最近的在最前。通过 `node:sqlite` 读取，失败时退回 `sqlite3` 命令行。
2. **`~/<sharedDataFolder>/sharedStorage/state.vscdb`** —— 启用了 shared data 的 build（`product.json` → `sharedDataFolderName`；VS Code 用的是 `.vscode-shared`）把列表放在这里，`globalStorage` 里那份是过期副本。这一处**优先检查**，`ItemTable` 结构相同。目录名由 `storageFolder` 推导，所以新增一个 fork 不需要额外配置。
3. **`globalStorage/storage.json`** —— 当没有任何数据库存有这个键时使用（VS Code 1.9x 就是这样）。列表由 `profileAssociations.workspaces` 隐含（按打开顺序追加，所以最后一个 key 是最新的）和 `backupWorkspaces`（当前打开的窗口）推导出来。

只有前两处可以**写回**：从 `storage.json` 推导出来的条目由编辑器根据自己的 profile 重建，因此删除会返回“不支持”，并且不会碰那个文件。

`file://` URI 会转换成绝对路径。`vscode-remote://` URI 会变成远程项目：authority 会被解码（`ssh-remote+7b2268…` 这类十六进制载荷变成 `ssh://user@host`），条目通过 `<scheme>://vscode-remote/<authority>/<path>` 重新打开，其中 `<scheme>` 是你用来打开它的那个编辑器的 URL scheme，没有时退回发现它的那个编辑器。

来源只提供**顺序**，不提供时间戳。所以列表排序用的是基于名次的“新近”加成，而真正的时间戳来自你自己的使用记录：每个通过 Project Launcher 打开的项目都会在本地记下来。

## 排序

```
score = frecency(own openings) + 120 / (1 + rank / 3)
```

`frecency` 累加每一次记录的打开权重 —— 一小时内 100、一天内 70、一周内 50、一个月内 30、一年内 10 —— 再加上打开总次数的一点小加成。搜索过程中匹配分数占主导，frecency 只作同分时的排序依据，所以一个天天在用、名称匹配得好的项目，仍然会赢过同样匹配但你从没打开过的项目。

## 快捷键

| 动作                     | 快捷键  |
| ------------------------ | ------- |
| 在编辑器中打开           | `⌘ E`   |
| 在备用编辑器中打开       | `⌘ ⇧ E` |
| 在终端中打开             | `⌘ T`   |
| 在编辑器和终端中打开     | `⌘ ⇧ O` |
| 在 Finder / 资源管理器中显示 | `⌘ F` |
| Open With…               | `⌘ O`   |
| 复制路径                 | `⌘ ⇧ C` |
| 复制名称                 | `⌘ ⇧ .` |
| 复制远程 URI（远程项目） | `⌘ ⇧ U` |
| 置顶 / 取消置顶          | `⌘ ⇧ P` |
| 刷新                     | `⌘ R`   |

快捷键沿用了 Quick Open Project，肌肉记忆可以直接迁移。Windows 上表中 `⌘` 一律换成 `Ctrl`（如 `⌘ ⇧ C` → `Ctrl + Shift + C`）。

_Remove from &lt;editor&gt;_ 在本表中没有固定条目：它会为每个能写历史的来源各生成一条。只有当选中项目恰好只有一个可删除来源时，才借用 `Keyboard.Shortcut.Common.Remove` —— 两个及以上时，动作面板每个编辑器一项且不带快捷键，这样就不会有“到底删的是哪份历史”的歧义。

## 设置项

- **数据来源**：VS Code、Cursor、Windsurf、VSCodium、Winc —— 各一个勾选框。前四个读取其 `state.vscdb` / `storage.json` 历史（或共享数据副本，见上文）；Winc 读取 `~/Library/Application Support/winc/state.json`（Windows 上为 `%APPDATA%\winc\state.json`）里的 `recent`。
- **要扫描的目录**：逗号分隔，`~` 会展开。扫描始终可用，一旦填了这个字段就参与发现。目录只索引一层，文件夹和散落文件都算；含 `.git`、`package.json`、`Cargo.toml`、`go.mod`、`pyproject.toml` 等的文件夹会按技术栈打标签。对于单个文件，“在终端中打开”和“在编辑器和终端中打开”作用于它所在的目录。
- **默认编辑器**（`⌘E`）、**备用编辑器**（`⌘⇧E`）、**终端**（`⌘T`）：可以是任意应用。选 `Visual Studio Code`、`Cursor`…… 决定“在编辑器中打开”启动哪个应用，与项目是从哪里发现的无关。

## 项目结构

```
src/
├── project-launcher.tsx     # 命令入口：列表、分组、动作面板
├── core/
│   ├── project.ts           # 统一的 Project 模型、路径标识
│   ├── discovery.ts         # 并行运行所有启用的来源
│   ├── deduplication.ts     # 合并共享同一路径的项目
│   ├── ranking.ts           # frecency、模糊打分、排序
│   └── usage.ts             # 本地打开历史 + 置顶
├── sources/
│   ├── index.ts             # 注册表 —— SOURCES 决定存在哪些来源
│   ├── types.ts             # SourceDefinition 契约
│   ├── vscode-family.ts     # 历史 → 项目，由 VS Code 各分支共用
│   ├── vscode.ts
│   ├── cursor.ts
│   ├── windsurf.ts
│   ├── vscodium.ts
│   ├── winc.ts              # state.json 的读与写（不是 VS Code 分支）
│   └── filesystem.ts        # 目录扫描 + 技术栈识别
├── actions/
│   ├── open-editor.ts
│   ├── open-terminal.ts
│   └── reveal-finder.ts
└── lib/
    ├── editor-paths.ts      # globalStorage 与共享数据位置、URI scheme
    ├── recent-entries.ts    # 最近列表的读取与写回
    ├── scan-directories.ts  # “要扫描的目录”字段的解析
    └── preferences.ts       # 带类型的设置读取
```

### 新增一个来源

来源自带身份、徽章、设置键和加载器，所以新增一个编辑器只需 **一个新文件、`SOURCES` 里一行、一个勾选框** —— 再加一张 `assets/` 里的徽章图标。其余全部 —— `SourceId`、徽章顺序、标签、颜色、图标、设置接线 —— 都由 `sources/index.ts` 里的 `SOURCES` 数组推导。

删除属于同一份契约，但是**可选的**：写在同一个来源文件里（不新增文件、不改注册表），或者干脆不写，那个编辑器就没有 _Remove from …_ 这个动作。

#### 1. 编写来源文件

**VS Code 及其分支**共用一种历史格式，所以它们只需要声明自己的身份。复制 `sources/cursor.ts` 改掉值即可：

```ts
import { Color } from "@raycast/api";
import { vscodeFamilySource } from "./vscode-family";

export const traeSource = vscodeFamilySource({
  id: "trae", // 稳定且小写；会成为 SourceId 的一部分
  label: "Trae", // 徽章标签，工厂同时拿它当 app.name
  icon: "trae.png", // 打包为 assets/trae.png
  color: Color.Orange, // 没有图标时的徽章颜色
  preferenceKey: "sourceTrae", // 必须与 package.json 里的勾选框 name 一致
  storageFolder: "Trae", // Application Support 下的目录名
  bundleId: "com.trae.app", // 把 ⌘E 的目标应用映射回这个 build
  urlScheme: "trae", // 用正确的 build 重新打开远程工作区
});
```

这里删除是免费的：工厂会从同一个 `storageFolder` 删除，如果存在共享数据目录，也从那里删。不需要写别的东西。

这些值请从机器上读，而不是猜：

| 字段            | 从哪里来                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `storageFolder` | `ls ~/Library/Application\ Support` —— 就是 build 的 `product.nameShort`：`Code`、`Cursor`、`VSCodium` |
| `bundleId`      | `plutil -p /Applications/Trae.app/Contents/Info.plist \| grep CFBundleIdentifier`                      |
| `urlScheme`     | 同一个 plist，键 `CFBundleURLSchemes`                                                                  |
| `icon`          | 见 [图标](#图标)                                                                                       |

**有自己存储格式的编辑器**（Zed 的 SQLite 数据库、JetBrains 的 XML、Sublime 的 session 文件）直接实现 `SourceDefinition`，在 `load()` 里解析。`sources/winc.ts` 是完整参考 —— 形状如下：

```ts
export const zedSource: SourceDefinition<"zed"> = {
  id: "zed",
  label: "Zed",
  icon: "zed.png",
  color: Color.Blue,
  preferenceKey: "sourceZed",
  app: { name: "Zed", bundleId: "dev.zed.Zed", urlScheme: "zed" },
  async load() {
    const entries = await readZedDatabase(); // 你自己的解析
    return {
      projects: entries.map((entry, rank) => createProject({ path: entry.path, source: "zed", rank })),
    };
  },
};
```

`load()` 返回 `{ projects, warnings? }`。每个项目都要通过 `createProject()` 构造 —— 它负责解析路径、推导名称和 `kind`、计算去重 id。不要手工拼一个 `Project`。

#### 1b. 删除（可选）

`remove?(project): Promise<RemoveOutcome>` 是可选的，而且**不写是有意义的**：没有这个方法的来源永远不会出现 _Remove from …_ 动作。扫描来源正是靠这一点保持只读 —— 它没有历史可删。

有自己格式的来源返回三种结果之一，而不是抛异常（`Project` 来自 `core/project`，`RemoveOutcome` 来自 `sources/types`）：

```ts
async remove(project: Project): Promise<RemoveOutcome> {
  const state = await readState(); // 重新读取：不要基于缓存的列表操作
  const remaining = state.recent.filter((entry) => projectId(entry) !== project.id);

  if (remaining.length === state.recent.length) {
    return "not-found"; // 已经不在了，什么都没写
  }

  await writeState({ ...state, recent: remaining });
  return "removed";
}
```

| 返回值        | 含义                                             |
| ------------- | ------------------------------------------------ |
| `removed`     | 条目已删除；列表刷新，该行消失。                 |
| `not-found`   | 该来源已不再列出这个项目；什么都没改。           |
| `unsupported` | 存储不可写（派生出来的或只读）：只提示，不写入。 |

三条规则，每条都是承重的：

- **写之前重新读。** 文件归编辑器所有，`load()` 看到的那份可能已经是几分钟前的。先在磁盘上定位到条目，再写。
- **只写自己那个键。** `state.json` 是编辑器的完整状态：读出整个对象、替换 `recent`、整体写回 —— 绝不能 `JSON.stringify({ recent })`，那会把其他所有设置抹掉。`state.vscdb` 同理：在现有 JSON 值里替换 `entries`。
- **匹配存下的 URI，而不是重新拼路径。** 路径是有损的（`/tmp` 与 `/private/tmp`、符号链接、大小写）。`RecentEntry.storedUri` 存在的意义，就是让删除能精确指向编辑器写下的那一行。

无法完成的删除必须抛异常 —— 命令会把它转成失败的 toast —— 而“没有可删的”是返回值，不是错误。

#### 2. 注册

```ts
// src/sources/index.ts
import { traeSource } from "./trae";

export const SOURCES = [
  vscodeSource,
  cursorSource,
  windsurfSource,
  vscodiumSource,
  wincSource,
  traeSource,
  filesystemSource,
] as const;
```

在这个数组里的位置就是**徽章优先级**：一个在三个编辑器里打开过的文件夹，徽章按这个顺序显示。它不是“新近程度” —— 来源只报告顺序，从不报告时间戳。

#### 3. 声明勾选框

```json
{
  "name": "sourceTrae",
  "type": "checkbox",
  "label": "Trae Recent Projects",
  "required": false,
  "default": false,
  "description": "Read the recently opened projects of Trae."
}
```

`name` 必须**严格等于** `preferenceKey`。`enabledSources()` 判断的是 `preferences[key] === true`，所以写错或漏写会让这个来源永久关闭 —— 而且是静默的，日志里什么都没有。如果某个来源应该始终运行，就不要在定义里写 `preferenceKey`，也不要声明勾选框。

#### 图标

把 512×512 的 PNG 放进 `assets/`，用裸文件名引用即可；Raycast 会到 `assets/` 里解析，和 manifest 的 `icon` 一样。

- 徽章槽位大约 16 pt。**先裁掉透明边距**：从 `.icns` 里取出应用图标（`iconutil -c iconset`），保留 1024 那一帧，`magick … -trim +repage`，再缩放到填满 512 画布。Apple 的图标自带约 20% 内边距，不裁会显得比旁边的小。
- 优先用 `rsvg-convert` 渲染矢量源，而不是放大 favicon；48 px 的 favicon 拉到 128 就是徽章发虚的原因。
- 没有品牌素材？省略 `icon` —— 徽章会退化成带标签的色块。

## 已知限制

- 远程工作区没有本地目录，所以终端、Finder 和 _Open With_ 对它们隐藏，改为在编辑器中重新打开。
- _Remove from &lt;editor&gt;_ 改的是那个编辑器自己的历史。编辑器只在启动时读它，所以它自己的窗口列表要重启后才会变化。Winc 会在退出时重写 `state.json`，这可能会撤销它在运行期间做的删除。
- 只存在于 `storage.json`（`profileAssociations`）里的项目无法删除：那张 profile 映射归编辑器管，动作只做提示，不去编辑它。
- 项目按路径去重，所以同一个仓库的两份 checkout 仍是两个条目。

## 开发

```bash
npm install
npm run dev        # ray develop
npm run build      # ray build -e dist
npm run lint       # ray lint --relaxed（本地开发）
npm run typecheck  # tsc --noEmit
```

## 致谢

基于两个已有的 Raycast 扩展，均为 MIT 许可：

- **[Quick Open Project](https://github.com/raycast/extensions/tree/main/extensions/quick-open-project)**，作者 [Nathan Witmer](https://github.com/zerowidth) —— 动作集合、它的键盘快捷键，以及 frecency 排序。
- **[Visual Studio Code](https://github.com/raycast/extensions/tree/main/extensions/visual-studio-code-recent-projects)**，作者 [Thomas Paul Mann](https://github.com/thomaspaulmann) —— `state.vscdb` / `storage.json` 历史读取，以及 `INSERT OR REPLACE` + 事务写回，移植在 `src/lib/recent-entries.ts`。
