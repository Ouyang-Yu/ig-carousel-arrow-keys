// ==UserScript==
// @name         Instagram 方向键优先切换帖子内照片
// @name:en      Instagram Arrow Keys: Next Photo Before Next Post
// @namespace    https://github.com/Ouyang-Yu/ig-carousel-arrow-keys
// @version      1.4.0
// @description  浏览 Instagram 网页版多图帖子时，按左右方向键优先切换当前帖子内的上一张/下一张照片，仅在第一张或最后一张时才切换帖子；点开帖子时照片自动全屏铺满，并显示作者和正文（F 开关全屏看图，I 开关帖子信息，双击切换窗口全屏）。
// @description:en On Instagram Web, the Left/Right arrow keys step through the photos of a carousel post first and only switch posts at the first/last photo. Opened posts are shown fullscreen with the author and caption (F: toggle viewer, I: toggle info, double-click: toggle window fullscreen).
// @author       Ouyang-Yu
// @license      MIT
// @homepageURL  https://github.com/Ouyang-Yu/ig-carousel-arrow-keys
// @supportURL   https://github.com/Ouyang-Yu/ig-carousel-arrow-keys/issues
// @icon         https://www.instagram.com/favicon.ico
// @match        https://www.instagram.com/*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(() => {
    'use strict';

    const VERSION = '1.4.0';
    const NEXT_LABEL_RE = /^(next|下一步|下一页|下一张|下一頁|下一張|次へ|다음|suivant|siguiente|weiter|avanti|próximo|далее)$/i;
    const PREV_LABEL_RE = /^(go back|back|previous|返回|上一步|上一页|上一张|上一頁|上一張|戻る|이전|뒤로|précédent|anterior|zurück|indietro|назад)$/i;
    const NEXT_CLASS = '._afxw, ._9zm2, .coreSpriteRightChevron';
    const PREV_CLASS = '._afxv, ._9zm0, .coreSpriteLeftChevron';
    const VIEWER_KEY = 'igak:fullscreen';
    const INFO_KEY = 'igak:info';
    const MIN_MEDIA = 150; // 小于这个尺寸的图（头像等）不算帖子照片

    let lastHandledAt = 0;    // 上次由脚本切换照片的时间
    let swallowKeyUp = false; // 是否需要吞掉对应的 keyup

    // 看图层状态
    let viewerEnabled = localStorage.getItem(VIEWER_KEY) !== '0';
    let infoEnabled = localStorage.getItem(INFO_KEY) !== '0';
    let currentPostKey = null;   // 当前弹窗帖子（用 URL 区分）
    let dismissedPostKey = null; // 用户按 Esc / 点击退出看图层的帖子
    let overlay = null;
    let overlayImg = null;
    let hintEl = null;
    let infoEl = null;
    let infoSignature = '';
    let hintTimer = 0;
    let clickTimer = 0;
    let wantedSrc = '';

    // 窗口全屏状态
    let fsByScript = false;    // 当前全屏是不是脚本打开的
    let fsUserExited = false;  // 用户在本次看帖过程中主动退出过全屏
    let fsTriedKey = null;     // 不支持 userActivation 的浏览器：每个帖子只尝试一次

    console.log(`[IG方向键] 脚本已加载 v${VERSION}`);

    // ---------- 通用工具 ----------

    function isEditingText(target) {
        for (const el of [document.activeElement, target]) {
            if (!(el instanceof Element)) continue;
            const tag = el.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
            if (el.isContentEditable) return true;
            if (el.closest('[contenteditable="true"], [role="textbox"]')) return true;
        }
        return false;
    }

    function hasSize(el) {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    }

    function getLabels(btn) {
        const list = [btn.getAttribute('aria-label')];
        btn.querySelectorAll('[aria-label]').forEach((e) => list.push(e.getAttribute('aria-label')));
        return list.filter(Boolean).map((s) => s.trim());
    }

    function swallow(event) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
    }

    function isPlainKey(event) {
        return !event.ctrlKey && !event.altKey && !event.metaKey && !event.isComposing &&
            !isEditingText(event.target);
    }

    // ---------- 定位帖子和按钮 ----------

    /** 最上层的帖子弹窗里的 article；最上层大弹窗不是帖子时返回 null */
    function getDialogArticle() {
        const dialogs = [...document.querySelectorAll('div[role="dialog"]')].reverse();
        for (const dlg of dialogs) {
            const r = dlg.getBoundingClientRect();
            if (r.width < 200 || r.height < 200) continue;
            const article = dlg.querySelector('article');
            return article && hasSize(article) ? article : null;
        }
        return null;
    }

    /** 当前帖子：优先弹窗，否则取视口中最居中的 article（首页信息流） */
    function getActiveArticle() {
        const hasBigDialog = [...document.querySelectorAll('div[role="dialog"]')].some((d) => {
            const r = d.getBoundingClientRect();
            return r.width >= 200 && r.height >= 200;
        });
        if (hasBigDialog) return getDialogArticle();

        const centerY = window.innerHeight / 2;
        let best = null;
        let bestDist = Infinity;
        for (const a of document.querySelectorAll('article')) {
            const r = a.getBoundingClientRect();
            if (r.height <= 0 || r.bottom <= 0 || r.top >= window.innerHeight) continue;
            const d = Math.abs(r.top + r.height / 2 - centerY);
            if (d < bestDist) {
                bestDist = d;
                best = a;
            }
        }
        return best;
    }

    /** 在帖子内找轮播的上一张/下一张按钮（外层切帖按钮不在 article 内，不会被选中） */
    function findCarouselButton(article, isNext) {
        const labelRe = isNext ? NEXT_LABEL_RE : PREV_LABEL_RE;
        const classSel = isNext ? NEXT_CLASS : PREV_CLASS;
        const buttons = [...article.querySelectorAll('button')].filter(hasSize);
        return (
            buttons.find((b) => getLabels(b).some((l) => labelRe.test(l))) ||
            buttons.find((b) => b.matches(classSel) || b.querySelector(classSel)) ||
            null
        );
    }

    /** 弹窗外层切换帖子的按钮（不在 article 内） */
    function findPostButton(article, isNext) {
        const dlg = article.closest('div[role="dialog"]');
        if (!dlg) return null;
        const labelRe = isNext ? NEXT_LABEL_RE : PREV_LABEL_RE;
        return [...dlg.querySelectorAll('button')].find(
            (b) => !article.contains(b) && hasSize(b) && getLabels(b).some((l) => labelRe.test(l)),
        ) || null;
    }

    // ---------- 找当前显示的照片和帖子信息 ----------

    function isBigMedia(el) {
        const r = el.getBoundingClientRect();
        return r.width >= MIN_MEDIA && r.height >= MIN_MEDIA;
    }

    /** 轮播的可视窗口：从轮播列表往上找第一个裁切内容（overflow hidden）的容器 */
    function getCarouselWindow(article) {
        const lists = [...article.querySelectorAll('ul')].filter((ul) =>
            [...ul.querySelectorAll('img, video')].some(isBigMedia),
        );
        for (const ul of lists) {
            let el = ul.parentElement;
            while (el && el !== article) {
                const style = getComputedStyle(el);
                const clips = /(hidden|clip)/.test(style.overflowX) || /(hidden|clip)/.test(style.overflow);
                if (clips && isBigMedia(el)) return el.getBoundingClientRect();
                el = el.parentElement;
            }
        }
        return null;
    }

    function intersectArea(a, b) {
        const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        return w > 0 && h > 0 ? w * h : 0;
    }

    /** 当前正在显示的照片/视频：与轮播可视窗口（或视口）重叠面积最大的那个 */
    function getCurrentMedia(article) {
        const viewport = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
        const win = getCarouselWindow(article) || viewport;
        let best = null;
        let bestArea = 0;
        for (const el of article.querySelectorAll('img, video')) {
            if (!isBigMedia(el)) continue;
            const r = el.getBoundingClientRect();
            const area = Math.min(intersectArea(r, win), intersectArea(r, viewport));
            if (area > bestArea) {
                bestArea = area;
                best = el;
            }
        }
        return best;
    }

    /** 从 srcset 里挑分辨率最高的地址 */
    function getBestSrc(img) {
        const srcset = img.getAttribute('srcset');
        let best = '';
        let bestW = 0;
        if (srcset) {
            for (const part of srcset.split(',')) {
                const [url, w] = part.trim().split(/\s+/);
                const width = parseInt(w, 10) || 0;
                if (url && width >= bestW) {
                    bestW = width;
                    best = url;
                }
            }
        }
        return best || img.currentSrc || img.src;
    }

    /** 作者、发布时间、正文 */
    function getPostInfo(article) {
        const header = article.querySelector('header');
        const authorLink = header &&
            [...header.querySelectorAll('a[href^="/"]')].find((a) => a.textContent.trim());
        const captionEl = article.querySelector('h1');
        const timeEl = article.querySelector('time[datetime]');
        let time = '';
        if (timeEl) {
            const dt = new Date(timeEl.getAttribute('datetime'));
            time = timeEl.getAttribute('title') ||
                (isNaN(dt) ? timeEl.textContent.trim() : dt.toLocaleString());
        }
        return {
            author: authorLink ? authorLink.textContent.trim() : '',
            time,
            caption: captionEl ? captionEl.innerText.trim() : '',
        };
    }

    // ---------- 窗口全屏 ----------

    function isFullscreen() {
        return !!document.fullscreenElement;
    }

    function enterFullscreen() {
        if (isFullscreen() || !document.documentElement.requestFullscreen) return;
        document.documentElement.requestFullscreen({ navigationUI: 'hide' })
            .then(() => { fsByScript = true; })
            .catch(() => { /* 没有用户操作时浏览器会拒绝，下次按键再试 */ });
    }

    function exitFullscreen() {
        if (isFullscreen()) document.exitFullscreen().catch(() => {});
    }

    /** 当前是否处在一次用户操作的有效期内（浏览器只允许这时进入全屏） */
    function canRequestFullscreen() {
        if (navigator.userActivation) return navigator.userActivation.isActive;
        if (fsTriedKey === currentPostKey) return false;
        fsTriedKey = currentPostKey;
        return true;
    }

    document.addEventListener('fullscreenchange', () => {
        if (isFullscreen()) return;
        // 帖子还开着时退出全屏，说明是用户按 Esc 等主动退出的
        if (fsByScript && getDialogArticle()) fsUserExited = true;
        fsByScript = false;
    });

    // ---------- 看图层 ----------

    function ensureOverlay() {
        if (overlay || !document.body) return !!overlay;

        const style = document.createElement('style');
        style.textContent = `
            #igak-overlay { position: fixed; inset: 0; z-index: 2147483000; background: #000;
                display: none; align-items: center; justify-content: center; }
            #igak-overlay.igak-show { display: flex; }
            #igak-overlay > img { width: 100vw; height: 100vh; object-fit: contain;
                user-select: none; -webkit-user-drag: none; }
            #igak-hint { position: fixed; left: 50%; top: 20px; transform: translateX(-50%);
                padding: 6px 14px; border-radius: 16px; background: rgba(0,0,0,.6); color: #fff;
                font: 13px/1.4 -apple-system, system-ui, sans-serif; pointer-events: none;
                opacity: 0; transition: opacity .3s; white-space: nowrap; }
            #igak-hint.igak-show { opacity: 1; }
            #igak-info { position: fixed; left: 24px; bottom: 24px;
                width: max-content; max-width: min(420px, 38vw); max-height: 45vh; overflow-y: auto;
                padding: 12px 14px; border-radius: 12px; box-sizing: border-box;
                background: rgba(0,0,0,.55); -webkit-backdrop-filter: blur(10px); backdrop-filter: blur(10px);
                color: #fff; font: 14px/1.5 -apple-system, system-ui, sans-serif;
                user-select: text; cursor: auto; }
            #igak-info[hidden] { display: none; }
            #igak-info .igak-meta { margin-bottom: 6px; opacity: .85; }
            #igak-info .igak-author { font-weight: 600; opacity: 1; }
            #igak-info .igak-caption { white-space: pre-wrap; word-break: break-word; }
        `;
        document.head.appendChild(style);

        overlay = document.createElement('div');
        overlay.id = 'igak-overlay';
        overlayImg = document.createElement('img');
        overlayImg.alt = '';
        hintEl = document.createElement('div');
        hintEl.id = 'igak-hint';
        hintEl.textContent = '← / → 切换 · 双击全屏 · I 帖子信息 · Esc 退出 · F 关闭看图';
        infoEl = document.createElement('div');
        infoEl.id = 'igak-info';
        infoEl.hidden = true;
        overlay.append(overlayImg, infoEl, hintEl);
        document.body.appendChild(overlay);

        // 不让事件冒泡出去，避免被 Instagram 当成点击弹窗外部而关闭帖子
        for (const type of ['pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
            overlay.addEventListener(type, (e) => e.stopPropagation());
        }
        // 帖子信息卡片里可以选中文字、滚动，不触发切换
        infoEl.addEventListener('click', (e) => e.stopPropagation());
        infoEl.addEventListener('dblclick', (e) => e.stopPropagation());

        // 点左侧 30% 上一张，右侧 30% 下一张；中间单击退出看图层，中间双击切换窗口全屏
        overlay.addEventListener('click', (e) => {
            e.stopPropagation();
            const ratio = e.clientX / window.innerWidth;
            if (ratio < 0.3) {
                navigate(false);
            } else if (ratio > 0.7) {
                navigate(true);
            } else {
                clearTimeout(clickTimer);
                clickTimer = setTimeout(dismissCurrent, 260);
            }
        });
        overlay.addEventListener('dblclick', (e) => {
            e.stopPropagation();
            const ratio = e.clientX / window.innerWidth;
            if (ratio < 0.3 || ratio > 0.7) return;
            clearTimeout(clickTimer);
            if (isFullscreen()) {
                fsUserExited = true;
                exitFullscreen();
            } else {
                fsUserExited = false;
                enterFullscreen();
            }
        });
        return true;
    }

    function isOverlayShown() {
        return !!overlay && overlay.classList.contains('igak-show');
    }

    function showHint() {
        if (!hintEl) return;
        hintEl.classList.add('igak-show');
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => hintEl.classList.remove('igak-show'), 3000);
    }

    function hideOverlay() {
        if (overlay) overlay.classList.remove('igak-show');
    }

    function renderInfo(article) {
        if (!infoEl) return;
        const info = getPostInfo(article);
        const empty = !info.author && !info.caption;
        infoEl.hidden = !infoEnabled || empty;
        if (infoEl.hidden) return;

        const signature = `${info.author}\n${info.time}\n${info.caption}`;
        if (signature === infoSignature) return; // 内容没变就不重绘，保留滚动位置
        infoSignature = signature;

        infoEl.textContent = '';
        const meta = document.createElement('div');
        meta.className = 'igak-meta';
        const author = document.createElement('span');
        author.className = 'igak-author';
        author.textContent = info.author;
        meta.append(author);
        if (info.time) meta.append(` · ${info.time}`);
        const caption = document.createElement('div');
        caption.className = 'igak-caption';
        caption.textContent = info.caption;
        infoEl.append(meta);
        if (info.caption) infoEl.append(caption);
        infoEl.scrollTop = 0;
    }

    function showImage(img) {
        if (!ensureOverlay()) return;
        const quick = img.currentSrc || img.src;
        const best = getBestSrc(img);

        if (wantedSrc !== best) {
            wantedSrc = best;
            // 先用已加载的图立即显示，高清图加载好再替换，避免闪白
            if (quick) overlayImg.src = quick;
            if (best && best !== quick) {
                const loader = new Image();
                loader.onload = () => {
                    if (wantedSrc === best) overlayImg.src = best;
                };
                loader.src = best;
            }
        }

        if (!isOverlayShown()) {
            overlay.classList.add('igak-show');
            showHint();
        }
    }

    function dismissCurrent() {
        dismissedPostKey = currentPostKey;
        hideOverlay();
    }

    /** 定时同步看图层和 Instagram 弹窗里当前显示的照片 */
    function syncViewer() {
        const article = getDialogArticle();
        if (!article) {
            if (currentPostKey !== null && fsByScript) exitFullscreen(); // 关掉帖子时退出全屏
            currentPostKey = null;
            fsUserExited = false;
            hideOverlay();
            return;
        }

        const key = location.pathname;
        if (key !== currentPostKey) {
            currentPostKey = key;
            dismissedPostKey = null;
        }
        if (!viewerEnabled || dismissedPostKey === key) {
            hideOverlay();
            return;
        }

        const media = getCurrentMedia(article);
        if (media) {
            if (media.tagName === 'VIDEO') {
                hideOverlay(); // 视频交给 Instagram 原生播放器（页面仍保持全屏）
            } else {
                showImage(media);
                renderInfo(article);
            }
        }

        if (!isFullscreen() && !fsUserExited && canRequestFullscreen()) {
            enterFullscreen();
        }
    }

    function syncSoon() {
        setTimeout(syncViewer, 60);
        setTimeout(syncViewer, 350);
    }

    // ---------- 切换 ----------

    /** 鼠标点击看图层时使用：有下一张就切照片，否则切帖子 */
    function navigate(isNext) {
        const article = getDialogArticle();
        if (!article) return;
        const btn = findCarouselButton(article, isNext) || findPostButton(article, isNext);
        if (btn) {
            btn.click();
            syncSoon();
        }
    }

    function onKeyDown(event) {
        const key = event.key;

        if (key === 'Escape' && isOverlayShown()) {
            swallow(event);
            swallowKeyUp = true;
            dismissCurrent();
            return;
        }

        if ((key === 'f' || key === 'F') && isPlainKey(event) && getDialogArticle()) {
            swallow(event);
            viewerEnabled = !viewerEnabled;
            localStorage.setItem(VIEWER_KEY, viewerEnabled ? '1' : '0');
            dismissedPostKey = null;
            if (viewerEnabled) {
                fsUserExited = false;
            } else if (fsByScript) {
                exitFullscreen();
            }
            syncViewer();
            return;
        }

        if ((key === 'i' || key === 'I') && isPlainKey(event) && isOverlayShown()) {
            swallow(event);
            infoEnabled = !infoEnabled;
            localStorage.setItem(INFO_KEY, infoEnabled ? '1' : '0');
            infoSignature = '';
            syncViewer();
            return;
        }

        if (key !== 'ArrowLeft' && key !== 'ArrowRight') return;
        swallowKeyUp = false;
        if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        if (isEditingText(event.target)) return;
        if (/^\/(stories|direct)(\/|$)/.test(location.pathname)) return;

        const article = getActiveArticle();
        if (!article) return;

        const btn = findCarouselButton(article, key === 'ArrowRight');
        if (btn) {
            swallow(event);
            swallowKeyUp = true;
            lastHandledAt = Date.now();
            btn.click();
            syncSoon();
            return;
        }

        // 长按方向键刚切到最后一张时，避免惯性直接冲到下一个帖子
        if (event.repeat && Date.now() - lastHandledAt < 600) {
            swallow(event);
            swallowKeyUp = true;
            return;
        }

        // 交给 Instagram 切换帖子，看图层随后自动更新
        syncSoon();
    }

    function onKeyUp(event) {
        if (!['ArrowLeft', 'ArrowRight', 'Escape'].includes(event.key)) return;
        if (swallowKeyUp) {
            swallowKeyUp = false;
            swallow(event);
        }
    }

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    setInterval(syncViewer, 150);
})();
