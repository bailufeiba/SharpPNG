# SharpPNG 图片压缩工具

基于 [sharp](https://github.com/lovell/sharp) 的图片批量压缩命令行工具。递归压缩指定目录下的所有图片，输出到 `OUT_PNG` 并写回源目录，同时通过 md5 记录避免重复压缩。

## 功能简介

- 递归压缩源目录下的所有图片，**保持原格式与目录结构**
- 压缩结果写入 `OUT_PNG`，并复制回源目录（覆盖原文件）
- 通过 `FilesCompressData.json` 中的 md5 记录**跳过已压缩过的文件**
- 通过 `FilesSetting.json` 按文件单独指定压缩参数（未指定则用默认参数）
- 通过 `-ignore <文件>` 指定忽略列表，跳过指定文件的压缩
- 支持 `-clearAll` / `-clear` 清理输出与压缩记录

## 环境要求

- Node.js（CommonJS）
- 依赖：[sharp](https://github.com/lovell/sharp)

```bash
npm install
```

## 目录结构

```
SharpPNG/
├── config/                      # 配置目录（固定在项目根目录）
│   ├── FilesCompressData.json   # 压缩记录（src/out 的 md5）
│   └── FilesSetting.json        # 按文件的压缩参数
├── script/
│   ├── index.js                 # 入口：参数解析、遍历、md5 判断、并发压缩、日志
│   ├── config.js                # 配置读写（宽松解析 JSON）
│   ├── compress.js              # 格式映射、默认参数、md5、压缩
│   └── *.js                     # 其它分析/调试脚本（非主流程）
├── OUT_PNG/                     # 压缩输出目录（自动生成，保持源目录相对结构）
├── package.json
└── node_modules/
```

## 使用方法

```bash
# 压缩源目录下所有图片（可用 -ignore 指定忽略列表）
node script/index.js <资源目录> [-ignore <忽略配置文件>]

# 清空 OUT_PNG 下所有文件，并将压缩记录重置为空数组
node script/index.js -clearAll

# 删除 OUT_PNG 中对应文件（级联删除空的父目录），并移除对应压缩记录
node script/index.js -clear <相对路径>
```

示例：

```bash
node script/index.js ./assets
node script/index.js ./assets -ignore ignore.json
node script/index.js -clear GameFramework/Res/FairyGui/GameConfig_atlas0.png
```

> `-clear <相对路径>` 中的路径是相对 `OUT_PNG` 的路径，与压缩记录里的 `path` 字段一致，可使用 `/` 或 `\` 分隔。
> `-ignore` 指定的配置文件相对**源目录**解析（`-ignore ignore.json` 即源目录下的 `ignore.json`）。

## 配置文件

### `config/FilesCompressData.json` —— 压缩记录

由工具自动维护，记录每个文件的压缩前后内容 md5：

```json
[
    {
        "path": "GameFramework/Res/FairyGui/GameConfig_atlas0.png",
        "src_md5": "1120647b9e2f7fa1863a6c6826aa945b",
        "out_md5": "1120647b9e2f7fa1863a6c6826aa945b"
    }
]
```

| 字段 | 含义 |
|------|------|
| `path` | 源文件相对路径（相对源目录，使用正斜杠 `/`） |
| `src_md5` | 源文件**压缩前**的内容 md5 |
| `out_md5` | 源文件**压缩后**的内容 md5 |

### `config/FilesSetting.json` —— 压缩参数

按文件指定压缩参数（仅 PNG 生效）：

```json
[
    {
        "path": "GameFramework/Res/FairyGui/GameConfig_atlas0.png",
        "comparess": {
            "compressionLevel": 9,
            "adaptiveFiltering": false,
            "effort": 10
        }
    }
]
```

找不到对应 `path` 时使用默认参数：

```json
{
    "compressionLevel": 9,
    "adaptiveFiltering": false,
    "effort": 10
}
```

### `-ignore` 忽略配置文件

通过 `-ignore <文件>` 指定，格式为 `{"ignore": [...]}`，列出需要跳过压缩的文件（相对源目录的正斜杠路径）：

```json
{
    "ignore": [
        "GameFramework/Res/FairyGui/Chat_atlas10.png",
        "GameFramework/Res/FairyGui/ResCommon_atlas10.png"
    ]
}
```

命中列表的文件会被**静默跳过**：不压缩、不写 `OUT_PNG`、不更新记录、不计入压缩总数。

## 运行流程

1. 读取 `config/FilesCompressData.json`（压缩记录）与 `config/FilesSetting.json`（压缩参数）；若指定了 `-ignore`，同时读取忽略列表。
2. 递归遍历源目录，收集所有支持的图片（跳过 `OUT_PNG`，避免二次压缩自己）。
3. 过滤掉忽略列表中的文件，再逐个计算源文件 md5，与压缩记录比对，得出需要压缩的文件清单。
4. 并发压缩：按索引打印 `正在压缩: i/N <路径>`，成功后写 `OUT_PNG`、复制回源目录、更新记录，打印 `压缩完成: i/N <路径>`；失败打印 `压缩失败: <路径>`。
5. 全部完成后把压缩记录写回 `FilesCompressData.json`，打印完成日志。

## 压缩判断逻辑

对每个源文件，取其相对路径 `path` 与内容 md5：

| 情况 | 处理 |
|------|------|
| 记录中找不到该 `path` | **压缩** |
| md5 等于记录的 `src_md5` 或 `out_md5` | **跳过**（已处理过） |
| md5 与 `src_md5`、`out_md5` 都不同 | **压缩**（源文件已变化） |

压缩成功后更新记录：`src_md5` = 压缩前 md5，`out_md5` = 压缩后 md5。

## 支持的格式与默认压缩参数

| 扩展名 | 输出格式 | 默认压缩参数 |
|--------|----------|--------------|
| `.png` | png | `compressionLevel: 9, adaptiveFiltering: false, effort: 10` |
| `.jpg` / `.jpeg` | jpeg | `quality: 80, mozjpeg: true` |
| `.webp` | webp | `quality: 80` |
| `.avif` | avif | `quality: 50` |
| `.gif` | gif | （无，多帧自动保留动画） |
| `.tif` / `.tiff` | tiff | `compression: lzw` |

> 多帧动图（PNG/GIF 等）会自动保留动画。只有 PNG 会应用 `FilesSetting.json` 中的 `comparess`，其它格式使用上表默认值。

## 日志输出

```
---------- Readed FilesCompressData.json ----------
---------- 开始压缩 ----------
正在压缩: 1/30 GameFramework/Res/FairyGui/GameConfig_atlas0.png
压缩完成: 1/30 GameFramework/Res/FairyGui/GameConfig_atlas0.png
...
======= All Files Compress Completed =======
```

- 无文件需要压缩时打印：`---------- 没有需要压缩的文件 ----------`
- 压缩失败打印：`压缩失败: <路径>`（跳过该文件，继续处理其它文件）
- 清空/清除：`---------- 已清空 OUT_PNG 与压缩记录 ----------` / `---------- 已清除: <路径> ----------`

## 注意事项

- `config/` 与 `OUT_PNG/` 固定在**项目根目录**（`script/` 的上一级），与当前工作目录无关。
- 配置里的 `path` 使用正斜杠 `/`，是相对源目录的路径；`OUT_PNG` 会保持同样的相对目录结构。
- `FilesCompressData.json` 由工具写出（4 空格缩进、无尾逗号）；读取时容忍手工编辑残留的尾逗号。
- 并发数取 `min(4, CPU 核心数)`，避免大图同时解码撑爆内存。
- 压缩会**写回源目录**（覆盖原文件），请确保源目录可写，必要时先备份。
