# 网页字体

字体样式集中在 `src/styles/typography.css`。网页只请求本地 WOFF2，原始字体及其许可来自下列项目。每份子集对应的许可文件保存在 `public/fonts/hy/`。

| 字体文件 | 来源 | 用途和收录范围 |
| --- | --- | --- |
| HYBrush | [Ma Shan Zheng](https://github.com/google/fonts/tree/main/ofl/mashanzheng) | 首页和栏目名，共 18 个汉字 |
| HYNote | [霞鹜文楷 Regular](https://github.com/lxgw/LxgwWenKai) | 首屏打字文案、栏目简介、侧栏小标题和页脚题记 |
| HYRound | [Nunito](https://github.com/google/fonts/tree/main/ofl/nunito) | 站名的英文字母、日期和统计数字，保留可变字重和可打印 ASCII |
| HYSerif | [Noto Serif SC](https://github.com/google/fonts/tree/main/ofl/notoserifsc) | 文章标题和正文小标题，字重 700 |

文章标题优先使用设备上的 Noto Serif SC 或思源宋体，再加载 HYSerif。新增文字超出子集时，浏览器会按样式表中的顺序选用后备字体。正文、评论和控件使用系统无衬线体，行内代码和代码块使用原有的 Maple Mono。

## 更新子集

当前文件用 FontTools 和 Brotli 生成。更新题记或栏目名时，可把对应 WOFF2 的现有字符集和新增文案合并，再从原版字体提取字形。文章子集收录 `src/content/blog` 下的文章标题、一级到四级 Markdown 标题、常用标点和可打印 ASCII，跳过代码围栏。仅网页字形发生变化时才需要更新子集，日常构建无需下载字体或安装额外工具。

重新生成时保留原版权和许可信息，内部名称使用上表中的子集名。若升级原字体版本，同时核对并更新同名的 `-OFL.txt` 文件。
