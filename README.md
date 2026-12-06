# Instagram 方向键优先切换帖子内照片

[![Greasy Fork](https://img.shields.io/greasyfork/v/609305?label=Greasy%20Fork)](https://greasyfork.org/scripts/609305)

[English](#english)

Instagram 网页版默认按 `←` / `→` 会直接切到上一个/下一个**帖子**。帖子里有多张照片时，就得用鼠标去点图片上的小箭头。

这个油猴脚本把方向键改成：

- 多图帖子里，`←` / `→` 先切换**当前帖子内**的上一张/下一张照片；
- 到第一张再按 `←`、到最后一张再按 `→`，才切换到上一个/下一个帖子；
- 单图或视频帖子保持 Instagram 原来的行为。

## 安装

1. 安装用户脚本管理器：[Tampermonkey](https://www.tampermonkey.net/) 或 [Violentmonkey](https://violentmonkey.github.io/)。
2. 安装脚本：
   - Greasy Fork（推荐，可自动更新）：[https://greasyfork.org/scripts/609305](https://greasyfork.org/scripts/609305)
   - 或直接安装 GitHub 版本：[ig-carousel-arrow-keys.user.js](https://raw.githubusercontent.com/Ouyang-Yu/ig-carousel-arrow-keys/main/ig-carousel-arrow-keys.user.js)
3. 刷新 Instagram 页面。

> 新版 Chrome 需要在 `chrome://extensions` → Tampermonkey「详细信息」里打开「允许用户脚本」，脚本才会运行。打开控制台能看到 `[IG方向键] 脚本已加载` 就说明在运行。

## 细节

- 在帖子弹窗（个人主页、探索页点开）和首页信息流（视口中最居中的帖子）里都可用。
- 在评论框、搜索框等输入状态下不拦截方向键；快拍（Stories）和私信页面不生效。
- 按住 `Shift` / `Ctrl` / `Alt` / `Cmd` 时不拦截，交给 Instagram 和浏览器原本的处理。
- 长按方向键连续翻到最后一张时会停一下，不会惯性冲到下一个帖子；松手再按一次就切帖。
- 通过轮播按钮的 `aria-label`（中、英、日、韩、法、西、德等界面语言）和 Instagram 的按钮类名识别按钮。

## 反馈

Instagram 改版后脚本可能失效，欢迎在 [Issues](https://github.com/Ouyang-Yu/ig-carousel-arrow-keys/issues) 反馈，附上浏览器、界面语言和出问题的页面类型。

## 协议

[MIT](LICENSE)

---

## English

On Instagram Web, the Left/Right arrow keys jump straight to the previous/next **post**, even when the current post has several photos.

With this userscript:

- In a multi-photo (carousel) post, `←` / `→` step through the photos of the **current post** first.
- Only at the first photo (`←`) or the last photo (`→`) do they move to the previous/next post.
- Single-photo and video posts keep Instagram's default behavior.

### Install

1. Install a userscript manager such as [Tampermonkey](https://www.tampermonkey.net/) or [Violentmonkey](https://violentmonkey.github.io/).
2. Install the script from [Greasy Fork](https://greasyfork.org/scripts/609305) (recommended) or from [GitHub](https://raw.githubusercontent.com/Ouyang-Yu/ig-carousel-arrow-keys/main/ig-carousel-arrow-keys.user.js).
3. Reload Instagram.

On recent Chrome versions, enable **Allow User Scripts** for Tampermonkey in `chrome://extensions`.

### Notes

- Works in the post dialog and in the home feed (the post closest to the center of the screen).
- Does nothing while you type in an input, or on Stories and Direct messages.
- Arrow keys with `Shift` / `Ctrl` / `Alt` / `Cmd` are left to Instagram and the browser.
- Holding an arrow key stops at the last photo instead of overshooting into the next post.

License: [MIT](LICENSE)
