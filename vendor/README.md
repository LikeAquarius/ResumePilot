# 本地文档解析依赖

运行时只加载扩展包中的静态资源，不访问 CDN。以下文件来自 npm 发布包，按原许可证分发，未修改上游代码。

| 包 | 上游文件 | 本地文件 | 许可 |
| --- | --- | --- | --- |
| pdfjs-dist 6.5.438 | build/pdf.min.mjs、build/pdf.worker.min.mjs、cmaps | 同名文件及目录 | LICENSE-pdfjs.txt、cmaps/LICENSE |
| fflate 0.8.4 | esm/browser.js | fflate.mjs | LICENSE-fflate.txt |

更新时固定版本，使用 npm 的完整性校验，保留许可证并复测文字 PDF、DOCX 与错误分支。
