// ==UserScript==
// @name         Instagram 方向键优先切换帖子内照片
// @name:en      Instagram Arrow Keys: Next Photo Before Next Post
// @namespace    https://github.com/Ouyang-Yu/ig-carousel-arrow-keys
// @version      1.2.0
// @description  浏览 Instagram 网页版多图帖子时，按左右方向键优先切换当前帖子内的上一张/下一张照片；仅在第一张或最后一张照片时才切换上/下一个帖子。
// @description:en On Instagram Web, the Left/Right arrow keys step through the photos of a multi-photo (carousel) post first, and only move to the previous/next post at the first/last photo.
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

    const NEXT_LABEL_RE = /^(next|下一步|下一页|下一张|下一頁|下一張|次へ|다음|suivant|siguiente|weiter|avanti|próximo|далее)$/i;
    const PREV_LABEL_RE = /^(go back|back|previous|返回|上一步|上一页|上一张|上一頁|上一張|戻る|이전|뒤로|précédent|anterior|zurück|indietro|назад)$/i;
    const NEXT_CLASS = '._afxw, ._9zm2, .coreSpriteRightChevron';
    const PREV_CLASS = '._afxv, ._9zm0, .coreSpriteLeftChevron';

    let lastHandledAt = 0;   // 上次由脚本切换照片的时间
    let swallowKeyUp = false; // 是否需要吞掉对应的 keyup

    console.log('[IG方向键] 脚本已加载 v1.2.0');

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

    /** 当前帖子：优先最上层弹窗里的 article，否则取视口中最居中的 article */
    function getActiveArticle() {
        const dialogs = [...document.querySelectorAll('div[role="dialog"]')].reverse();
        for (const dlg of dialogs) {
            const r = dlg.getBoundingClientRect();
            if (r.width < 200 || r.height < 200) continue;
            const article = dlg.querySelector('article');
            // 最上层大弹窗里没有 article（设置/分享等弹窗）时不干预
            return article && hasSize(article) ? article : null;
        }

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

    function swallow(event) {
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
    }

    function onKeyDown(event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        swallowKeyUp = false;
        if (event.isComposing || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
        if (isEditingText(event.target)) return;
        if (/^\/(stories|direct)(\/|$)/.test(location.pathname)) return;

        const article = getActiveArticle();
        if (!article) return;

        const btn = findCarouselButton(article, event.key === 'ArrowRight');
        if (btn) {
            swallow(event);
            swallowKeyUp = true;
            lastHandledAt = Date.now();
            btn.click();
            return;
        }

        // 长按方向键刚切到最后一张时，避免惯性直接冲到下一个帖子
        if (event.repeat && Date.now() - lastHandledAt < 600) {
            swallow(event);
            swallowKeyUp = true;
        }
    }

    function onKeyUp(event) {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        if (swallowKeyUp) {
            swallowKeyUp = false;
            swallow(event);
        }
    }

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
})();
