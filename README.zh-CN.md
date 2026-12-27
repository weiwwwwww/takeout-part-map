# Takeout Part Map · 谷歌相册分包查询

**照片在第一个 ZIP，拍摄时间等信息可能在另一个 ZIP。** 一次选中 Google Takeout 导出的多个压缩包，输入相册名或文件名，就能查到该看哪几个包。全程在本机核对，无需解压、安装或登录。

[打开中文示例](https://weiwwwwww.github.io/takeout-part-map/#zh) · [下载单文件离线版](https://github.com/weiwwwwww/takeout-part-map/releases/latest/download/takeout-part-map.html) · [English](README.md)

## 先用示例找一张照片

1. [打开示例](https://weiwwwwww.github.io/takeout-part-map/#zh)。首行已选中 `Tidepool.jpg`。照片在 `S1·001`，配套的 JSON 候选在 `S1·002`。
2. 点 **查看这个目录用到的包**。第一个系列的 `Coast` 目录里有 4 个媒体文件，对应第 001、002、004 包。第 003 包没出现在示例中，实际使用时需要回到导出清单核对。
3. 点 **对照重名路径**。另一个系列里也有一张同名照片，照片和 JSON 都在 `S2·001`。两个系列可能装着不同的照片，请分开保存。

![示例中照片和 JSON 分别位于第 001 和 002 包，另一个系列还有相同路径](assets/overview-zh.png)

## 换成自己的导出文件

- **选择 ZIP 文件**。把同一批导出的独立 ZIP 一起选中或拖进页面。新选择会替换上次结果。展开 **查看压缩包**，检查未读到的包、跳过的条目、重复和断开的编号。工具无法推断尾包是否齐全。
- **搜索相册或文件名**。输入部分路径即可模糊查找，忽略大小写。输入 `=Takeout/Google Photos/Coast/` 可精确查询该目录，区分大小写且不含子目录。也可以直接在选中的照片下点 **查看这个目录用到的包**。
- **检查候选**。点 **跨包配对** 查看分散在不同 ZIP 的文件，点 **多个候选** 查看需要人工核对的条目。只见一方时，可能还有别的包，或文件采用了不同命名规则。展开 **对应压缩包** 可查看当前结果涉及的 ZIP 原名。
- **导出报告**。汇总只有编号和统计，详细清单含 ZIP 文件名和包内路径，适合自己留存。两种报告都按当前筛选导出，并保留整批文件的读取提醒。分享前请检查内容。

请保留原件，解压时给各包单独建目录。仅凭文件名无法证明照片相同、元数据正确或备份完整。

## 配对规则

| 遇到的情况 | 处理方式 |
| --- | --- |
| `takeout-20260309T091500Z-1-002.zip` | 按时间戳和系列分组，最后一段代表包号。旧版 `…Z-002.zip` 单独归组。`S1`、`S2` 是本次选择分配的代号。 |
| 文件改过名，或同一包号出现两次 | 每个受影响的 ZIP 只在包内配对，其他可识别的包仍可互相查找。 |
| `sea.jpg` | 查找同系列同目录的 `sea.jpg.json`、`sea.jpg.supplemental-metadata.json` 或后缀缩短至 `sea.jpg.sup.json` 的文件。媒体路径须完全一致。 |
| `Jetty(1).mp4` | 也识别 `Jetty.mp4.supplemental-meta(1).json`。媒体扩展名已被截断时保留给用户核对。 |
| 路径重叠 | 全部已选包里的媒体和可识别 JSON 都参与检查。将路径按 Unicode NFC 规范化并转成小写后，发现重名仅作提醒。 |

[支持的扩展名](src/map.mjs)涵盖常用图片、RAW 和视频。其他文件包括普通相册说明，单独统计。工具只读 ZIP 目录和结尾定位信息，遇到 ZIP 注释时会在有限范围内回查文件尾部。不会解压、解析照片、JSON 或 EXIF。页面不上传文件，也不把结果写入浏览器存储。下载 HTML 后可以断网打开。

每次最多选择 400 个使用 UTF-8 文件名的常规单盘 ZIP 或 ZIP64。目录记录共计不超过 25 万条，目录数据每包 48 MiB 以内、总计 96 MiB 以内。大量文件建议用电脑打开。跳过加密条目、无法识别的名称及超过 4,096 字节的路径。不支持分卷压缩和 TAR。

## 命令行与构建

在仓库根目录用 Node.js 24 运行，无需安装依赖。

```sh
node cli.mjs --demo --series S1 --find "=Takeout/Google Photos/Coast/"
node cli.mjs --view split --json ./downloads
node cli.mjs --help

node build.mjs
node --test test/*.test.mjs
```

命令行只读取指定目录下的第一层 ZIP。普通输出和 `--json` 省略文件名，需要私密明细时再加 `--paths`。退出码 `0` 代表示例或未出现读取范围提醒，`2` 表示部分结果有缺口或有包被分开处理，`1` 表示参数有误或没有可读取的包。退出码不能证明文件完整。

浏览器和命令行共用[目录读取](src/directory.mjs)和[比对规则](src/map.mjs)。构建后生成[独立网页](docs/index.html)。测试使用虚构路径、小型模拟 ZIP 和虚拟大文件偏移。反馈问题时，建议只附虚构的 ZIP 名、媒体名和 JSON 名，避免上传真实照片或私人清单。

## 问题来源

可参考 [Google 导出说明](https://support.google.com/accounts/answer/3024190?hl=zh-Hans)、[不同系列出现同名路径的案例](https://github.com/simulot/immich-go/issues/1473)和[副本序号出现在不同位置的案例](https://github.com/immich-app/immich/issues/30319)。

本工具为独立项目，与 Google 和 Immich 均无隶属关系。
