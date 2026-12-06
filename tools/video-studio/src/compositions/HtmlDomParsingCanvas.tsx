import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from '@/theme';

const W = 1280;
const H = 720;
const DPR = 2;
const DURATION_SEC = 18;

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function easeInOut(sec: number, start: number, end: number): number {
    return interpolate(sec, [start, end], [0, 1], {
        ...clamp,
        easing: Easing.inOut(Easing.cubic),
    });
}

function easeOut(sec: number, start: number, end: number): number {
    return interpolate(sec, [start, end], [0, 1], {
        ...clamp,
        easing: Easing.out(Easing.cubic),
    });
}

function quadPoint(
    t: number,
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
): [number, number] {
    const u = 1 - t;
    return [
        u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0],
        u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1],
    ];
}

function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
) {
    const radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

function withAlpha(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

// 面板几何（去掉顶部大标题后，顶部整行专给流程步骤条，三栏更舒展）
const P1 = { x: 40, y: 92, w: 368, h: 482 };
const P2 = { x: 432, y: 92, w: 344, h: 482 };
const P3 = { x: 800, y: 92, w: 440, h: 482 };

const CODE_FONT = `600 20px ${theme.fonts.mono}`;
const CODE_START_X = P1.x + 56;
const LINE_Y = [194, 260, 326, 392, 458] as const;
const HTML_LINES = ['<html>', '  <body>', '    <p>Hi</p>', '  </body>', '</html>'] as const;

const STACK_X = P2.x + 28;
const STACK_W = P2.w - 56;
const STACK_H = 56;
const SLOT_Y = [472, 398, 324] as const;

const DOM_NODES = {
    document: { label: 'Document', x: P3.x + 30, y: 184, w: 148, h: 44 },
    html: { label: 'html', x: P3.x + 76, y: 258, w: 114, h: 44 },
    body: { label: 'body', x: P3.x + 122, y: 332, w: 114, h: 44 },
    p: { label: 'p', x: P3.x + 168, y: 406, w: 96, h: 44 },
    text: { label: '#text "Hi"', x: P3.x + 214, y: 480, w: 164, h: 44 },
} as const;

const HEADER_PILLS = [
    { label: '1. 扫描入栈', from: 0, to: 6.4 },
    { label: '2. 按栈顶挂载 DOM', from: 6.4, to: 9.8 },
    { label: '3. 文本直挂栈顶', from: 9.8, to: 12.6 },
    { label: '4. 闭合标签弹栈', from: 12.6, to: 18.1 },
];

function getStatusNote(sec: number): { text: string; color: string } {
    if (sec < 1.25) {
        return { text: '① 分词器扫过 <html>，产出 StartTag 并沿弧线飞入开放元素栈', color: theme.colors.accent };
    }
    if (sec < 3.0) {
        return { text: '② <html> 落入栈底，由 Document 根节点向下生长出 html 节点', color: theme.colors.accent };
    }
    if (sec < 4.25) {
        return { text: '③ 光标滑向 <body>，StartTag 飞入并压在 <html> 之上成为新栈顶', color: theme.colors.accent };
    }
    if (sec < 6.4) {
        return { text: '④ 沿前栈顶 <html> 定位 DOM 父节点，生长树枝并挂载 body', color: theme.colors.accent };
    }
    if (sec < 7.65) {
        return { text: '⑤ 光标移至第 3 行仅框选 <p>，入栈压在 <body> 之上', color: theme.colors.accent };
    }
    if (sec < 9.8) {
        return { text: '⑥ 沿前栈顶 <body> 连向 DOM 树，生长树枝挂载 p 节点', color: theme.colors.accent };
    }
    if (sec < 12.6) {
        return { text: '⑦ 扫到文本 "Hi"：文本节点不入栈，读取栈顶 <p> 后直接挂入 DOM', color: theme.colors.warn };
    }
    if (sec < 14.8) {
        return { text: '⑧ 扫到闭合标签 </p>：与栈顶 <p> 碰撞匹配并弹栈，栈顶回退到 <body>', color: theme.colors.purple };
    }
    if (sec < 16.75) {
        return { text: '⑨ 依次扫过 </body> 与 </html>，逐层匹配弹出剩余开放元素', color: theme.colors.purple };
    }
    return { text: '⑩ 开放元素栈全部弹空，整棵 DOM 树构建完成（自动循环）', color: theme.colors.ok };
}

function getScannerRowY(sec: number): number {
    if (sec < 3.0) return LINE_Y[0];
    if (sec < 3.4) return interpolate(easeInOut(sec, 3.0, 3.4), [0, 1], [LINE_Y[0], LINE_Y[1]]);
    if (sec < 6.4) return LINE_Y[1];
    if (sec < 6.8) return interpolate(easeInOut(sec, 6.4, 6.8), [0, 1], [LINE_Y[1], LINE_Y[2]]);
    if (sec < 14.8) return LINE_Y[2];
    if (sec < 15.05) return interpolate(easeInOut(sec, 14.8, 15.05), [0, 1], [LINE_Y[2], LINE_Y[3]]);
    if (sec < 15.8) return LINE_Y[3];
    if (sec < 16.05) return interpolate(easeInOut(sec, 15.8, 16.05), [0, 1], [LINE_Y[3], LINE_Y[4]]);
    return LINE_Y[4];
}

function getTopBadgeState(sec: number): { y: number; opacity: number } {
    if (sec < 1.15) return { y: SLOT_Y[0] + 15, opacity: 0 };
    if (sec < 1.42) return { y: SLOT_Y[0] + 15, opacity: easeOut(sec, 1.15, 1.42) };
    if (sec < 4.15) return { y: SLOT_Y[0] + 15, opacity: 1 };
    if (sec < 4.48) {
        return {
            y: interpolate(easeInOut(sec, 4.15, 4.48), [0, 1], [SLOT_Y[0] + 15, SLOT_Y[1] + 15]),
            opacity: 1,
        };
    }
    if (sec < 7.55) return { y: SLOT_Y[1] + 15, opacity: 1 };
    if (sec < 7.88) {
        return {
            y: interpolate(easeInOut(sec, 7.55, 7.88), [0, 1], [SLOT_Y[1] + 15, SLOT_Y[2] + 15]),
            opacity: 1,
        };
    }
    if (sec < 13.72) return { y: SLOT_Y[2] + 15, opacity: 1 };
    if (sec < 14.12) {
        return {
            y: interpolate(easeInOut(sec, 13.72, 14.12), [0, 1], [SLOT_Y[2] + 15, SLOT_Y[1] + 15]),
            opacity: 1,
        };
    }
    if (sec < 15.6) return { y: SLOT_Y[1] + 15, opacity: 1 };
    if (sec < 15.9) {
        return {
            y: interpolate(easeInOut(sec, 15.6, 15.9), [0, 1], [SLOT_Y[1] + 15, SLOT_Y[0] + 15]),
            opacity: 1,
        };
    }
    if (sec < 16.5) return { y: SLOT_Y[0] + 15, opacity: 1 };
    return { y: SLOT_Y[0] + 15, opacity: interpolate(sec, [16.5, 16.8], [1, 0], clamp) };
}

// 用 measureText 精确计算指定行某段子串的像素区间，一像素不偏
function measureTokenRect(
    ctx: CanvasRenderingContext2D,
    lineText: string,
    startChar: number,
    endChar: number,
): { x: number; w: number } {
    ctx.save();
    ctx.font = CODE_FONT;
    const prefixW = ctx.measureText(lineText.slice(0, startChar)).width;
    const tokenW = ctx.measureText(lineText.slice(startChar, endChar)).width;
    ctx.restore();
    return { x: CODE_START_X + prefixW - 6, w: tokenW + 12 };
}

function softFillFor(color: string): string {
    if (color === theme.colors.purple) return theme.colors.purpleSoft;
    if (color === theme.colors.ok) return theme.colors.okSoft;
    if (color === theme.colors.warn) return theme.colors.warnSoft;
    return theme.colors.accentSoft;
}

function drawPanel(
    ctx: CanvasRenderingContext2D,
    box: { x: number; y: number; w: number; h: number },
    title: string,
) {
    ctx.save();
    ctx.shadowColor = theme.colors.shadow;
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    drawRoundedRect(ctx, box.x, box.y, box.w, box.h, 13);
    ctx.fillStyle = theme.colors.paper;
    ctx.fill();
    ctx.restore();

    drawRoundedRect(ctx, box.x, box.y, box.w, box.h, 13);
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = theme.colors.line;
    ctx.stroke();

    // 仅保留简洁中文模块名，不堆砌英文装饰角标
    ctx.fillStyle = theme.colors.ink;
    ctx.font = `700 18px ${theme.fonts.sans}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(title, box.x + 20, box.y + 30);

    ctx.beginPath();
    ctx.moveTo(box.x + 20, box.y + 56);
    ctx.lineTo(box.x + box.w - 20, box.y + 56);
    ctx.strokeStyle = theme.colors.line;
    ctx.lineWidth = 1;
    ctx.stroke();
}

// 绘制带渐隐尾迹与光晕的贝塞尔轨迹
function drawBezierTrail(
    ctx: CanvasRenderingContext2D,
    p0: [number, number],
    p1: [number, number],
    p2: [number, number],
    tStart: number,
    tEnd: number,
    color: string,
    maxAlpha: number,
    lineWidth: number,
) {
    const steps = 28;
    for (let i = 0; i < steps; i += 1) {
        const a = tStart + ((tEnd - tStart) * i) / steps;
        const b = tStart + ((tEnd - tStart) * (i + 1)) / steps;
        const [x1, y1] = quadPoint(a, p0, p1, p2);
        const [x2, y2] = quadPoint(b, p0, p1, p2);
        const ratio = (i + 1) / steps;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = withAlpha(color, maxAlpha * ratio * ratio);
        ctx.lineWidth = lineWidth * (0.45 + 0.55 * ratio);
        ctx.lineCap = 'round';
        ctx.stroke();
    }
}

function drawPointerDot(ctx: CanvasRenderingContext2D, x: number, y: number, color: string, radius: number, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = theme.colors.paper;
    ctx.beginPath();
    ctx.arc(x, y, radius + 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
}

function renderScene(ctx: CanvasRenderingContext2D, frame: number, fps: number) {
    const sec = frame / fps;
    const note = getStatusNote(sec);
    const scannerY = getScannerRowY(sec);
    const topBadge = getTopBadgeState(sec);
    const allDone = sec >= 16.85;

    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);

    // 1. 纯净纸张底色（完全对齐 ReadingTheme.module.scss --bg: #f7f3ea，无炫光）
    ctx.fillStyle = theme.colors.canvas;
    ctx.fillRect(0, 0, W, H);

    // 2. 顶部整行专用于流程步骤条（均分排布 + 阶段连接箭头）
    const stepBarX = 40;
    const stepBarW = W - 80;
    const stepY = 26;
    const stepH = 44;
    const connectorW = 28;
    const pillW = (stepBarW - connectorW * (HEADER_PILLS.length - 1)) / HEADER_PILLS.length;

    HEADER_PILLS.forEach((pill, i) => {
        const active = sec >= pill.from && sec < pill.to;
        const passed = sec >= pill.to;
        const px = stepBarX + i * (pillW + connectorW);

        // 步骤之间的连接箭头线
        if (i < HEADER_PILLS.length - 1) {
            const lx1 = px + pillW + 4;
            const lx2 = px + pillW + connectorW - 4;
            const ly = stepY + stepH / 2;
            ctx.beginPath();
            ctx.moveTo(lx1, ly);
            ctx.lineTo(lx2, ly);
            ctx.strokeStyle = passed ? theme.colors.accent : theme.colors.lineStrong;
            ctx.lineWidth = 1.6;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(lx2 - 5, ly - 4);
            ctx.lineTo(lx2, ly);
            ctx.lineTo(lx2 - 5, ly + 4);
            ctx.stroke();
        }

        drawRoundedRect(ctx, px, stepY, pillW, stepH, 11);
        ctx.fillStyle = active ? softFillFor(note.color) : theme.colors.paper;
        ctx.fill();
        ctx.lineWidth = active ? 1.6 : 1.1;
        ctx.strokeStyle = active
            ? note.color
            : passed
              ? theme.colors.lineStrong
              : theme.colors.line;
        ctx.stroke();

        ctx.font = `${active ? 800 : 700} 16px ${theme.fonts.sans}`;
        ctx.fillStyle = active
            ? note.color
            : passed
              ? theme.colors.ink
              : theme.colors.muted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pill.label, px + pillW / 2, stepY + stepH / 2);
    });

    // 3. 三大面板骨架（仅中文标题，视觉干净克制）
    drawPanel(ctx, P1, '① HTML 源码');
    drawPanel(ctx, P2, '② 开放元素栈');
    drawPanel(ctx, P3, '③ DOM 树');

    // ================= 面板 1：源码行滑块 + measureText 精确词元高亮框 =================
    drawRoundedRect(ctx, P1.x + 18, scannerY, P1.w - 36, 44, 9);
    ctx.fillStyle = withAlpha(theme.colors.paper2, allDone ? 0.25 : 0.92);
    ctx.fill();
    ctx.strokeStyle = withAlpha(theme.colors.line, allDone ? 0.3 : 1);
    ctx.lineWidth = 1;
    ctx.stroke();

    // 精确测量各个词元的坐标
    const rHtml = measureTokenRect(ctx, HTML_LINES[0], 0, 6);
    const rBody = measureTokenRect(ctx, HTML_LINES[1], 2, 8);
    const rP = measureTokenRect(ctx, HTML_LINES[2], 4, 7);
    const rHi = measureTokenRect(ctx, HTML_LINES[2], 7, 9);
    const rPClose = measureTokenRect(ctx, HTML_LINES[2], 9, 13);
    const rBodyClose = measureTokenRect(ctx, HTML_LINES[3], 2, 9);
    const rHtmlClose = measureTokenRect(ctx, HTML_LINES[4], 0, 7);

    let boxX = rHtml.x;
    let boxW = 0;
    let boxColor: string = theme.colors.accent;
    let boxOpacity = 1;

    if (sec < 3.0) {
        boxX = rHtml.x;
        boxW = rHtml.w * easeOut(sec, 0.08, 0.52);
    } else if (sec < 6.4) {
        boxX = rBody.x;
        boxW = rBody.w * easeOut(sec, 3.25, 3.6);
        boxOpacity = sec < 3.2 ? 0 : 1;
    } else if (sec < 9.8) {
        boxX = rP.x;
        boxW = rP.w * easeOut(sec, 6.65, 6.95);
        boxOpacity = sec < 6.6 ? 0 : 1;
    } else if (sec < 12.6) {
        const t = easeInOut(sec, 9.8, 10.2);
        boxX = interpolate(t, [0, 1], [rP.x, rHi.x]);
        boxW = interpolate(t, [0, 1], [rP.w, rHi.w]);
        boxColor = theme.colors.warn;
    } else if (sec < 14.8) {
        const t = easeInOut(sec, 12.6, 12.95);
        boxX = interpolate(t, [0, 1], [rHi.x, rPClose.x]);
        boxW = interpolate(t, [0, 1], [rHi.w, rPClose.w]);
        boxColor = theme.colors.purple;
    } else if (sec < 15.8) {
        boxX = rBodyClose.x;
        boxW = rBodyClose.w * easeOut(sec, 14.95, 15.15);
        boxColor = theme.colors.purple;
        boxOpacity = sec < 14.9 ? 0 : 1;
    } else {
        boxX = rHtmlClose.x;
        boxW = rHtmlClose.w * easeOut(sec, 15.95, 16.15);
        boxColor = theme.colors.purple;
        boxOpacity = (sec < 15.9 ? 0 : 1) * interpolate(sec, [16.6, 17.0], [1, 0], clamp);
    }

    if (boxOpacity > 0.01 && boxW > 1) {
        ctx.save();
        drawRoundedRect(ctx, boxX, scannerY + 5, boxW, 34, 7);
        ctx.fillStyle = withAlpha(boxColor, 0.14 * boxOpacity);
        ctx.fill();
        ctx.strokeStyle = withAlpha(boxColor, 0.9 * boxOpacity);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
    }

    // 绘制 5 行代码与行号
    HTML_LINES.forEach((line, idx) => {
        const cy = LINE_Y[idx] + 22;
        ctx.font = `500 14px ${theme.fonts.mono}`;
        ctx.fillStyle = theme.colors.muted2;
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx + 1), P1.x + 42, cy);

        ctx.font = CODE_FONT;
        ctx.fillStyle = theme.colors.codeInk;
        ctx.textAlign = 'left';
        ctx.fillText(line, CODE_START_X, cy);
    });

    // ================= 面板 2：开放元素栈 =================
    // 虚线栈槽边界（去掉冗余文字小标签，直接靠入栈/出栈动作自解释）
    ctx.save();
    ctx.setLineDash([6, 6]);
    drawRoundedRect(ctx, STACK_X - 10, 186, STACK_W + 20, 360, 12);
    ctx.fillStyle = theme.colors.canvas;
    ctx.fill();
    ctx.strokeStyle = theme.colors.line;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();

    if (sec < 1.15) {
        ctx.font = `500 16px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.muted2;
        ctx.textAlign = 'center';
        ctx.fillText('等待首个开始标签入栈…', STACK_X + STACK_W / 2, 366);
    }

    const emptyOpacity = easeOut(sec, 16.75, 17.15);
    if (emptyOpacity > 0.01) {
        ctx.font = `800 19px ${theme.fonts.sans}`;
        ctx.fillStyle = withAlpha(theme.colors.ok, emptyOpacity);
        ctx.textAlign = 'center';
        ctx.fillText('开放元素栈已清空 ✓', STACK_X + STACK_W / 2, 366);
    }

    // 3 个栈元素物理压入与弹出
    const stackItems = [
        {
            tag: '<html>',
            slotIndex: 0,
            enterSec: 1.12,
            exitSec: 16.45,
            isTop: sec >= 1.12 && (sec < 4.15 || (sec >= 15.65 && sec < 16.5)),
            isParentPulse: sec >= 4.25 && sec <= 5.25,
        },
        {
            tag: '<body>',
            slotIndex: 1,
            enterSec: 4.08,
            exitSec: 15.5,
            isTop: (sec >= 4.08 && sec < 7.55) || (sec >= 13.8 && sec < 15.55),
            isParentPulse: sec >= 7.65 && sec <= 8.65,
        },
        {
            tag: '<p>',
            slotIndex: 2,
            enterSec: 7.48,
            exitSec: 13.58,
            isTop: sec >= 7.48 && sec < 13.65,
            isParentPulse: sec >= 10.65 && sec <= 11.4,
        },
    ];

    stackItems.forEach((item) => {
        if (sec < item.enterSec) return;
        const enterSpr = spring({
            frame: Math.max(0, frame - Math.round(item.enterSec * fps)),
            fps,
            config: { damping: 15, stiffness: 190, mass: 0.85 },
        });
        const popP = easeInOut(sec, item.exitSec, item.exitSec + 0.55);
        if (popP >= 1) return;

        const baseY = SLOT_Y[item.slotIndex];
        const y = baseY + interpolate(enterSpr, [0, 1], [-56, 0]) + interpolate(popP, [0, 1], [0, -72]);
        const alpha = interpolate(enterSpr, [0, 0.35], [0, 1], clamp) * (1 - popP);
        const scale = interpolate(popP, [0, 1], [1, 0.92]);
        const popFlash = sec >= item.exitSec - 0.1 && sec <= item.exitSec + 0.25;
        const borderColor = popFlash
            ? theme.colors.purple
            : item.isParentPulse
              ? theme.colors.accent
              : item.isTop
                ? theme.colors.purple
                : theme.colors.line;

        ctx.save();
        ctx.globalAlpha = alpha;
        const cx = STACK_X + STACK_W / 2;
        const cy = y + STACK_H / 2;
        ctx.translate(cx, cy);
        ctx.scale(scale, scale);
        ctx.translate(-cx, -cy);

        drawRoundedRect(ctx, STACK_X, y, STACK_W, STACK_H, 10);
        ctx.fillStyle = popFlash
            ? theme.colors.purpleSoft
            : item.isParentPulse
              ? theme.colors.accentSoft
              : item.isTop
                ? theme.colors.paper
                : theme.colors.paper2;
        ctx.fill();
        ctx.lineWidth = popFlash || item.isParentPulse || item.isTop ? 1.6 : 1.1;
        ctx.strokeStyle = borderColor;
        ctx.stroke();

        ctx.font = `700 20px ${theme.fonts.mono}`;
        ctx.fillStyle = theme.colors.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.tag, STACK_X + 16, y + STACK_H / 2);

        if (popFlash) {
            ctx.font = `700 13px ${theme.fonts.sans}`;
            ctx.fillStyle = theme.colors.purple;
            ctx.textAlign = 'right';
            ctx.fillText('匹配弹栈 ↑', STACK_X + STACK_W - 16, y + STACK_H / 2);
        } else if (item.isParentPulse) {
            ctx.font = `700 13px ${theme.fonts.sans}`;
            ctx.fillStyle = theme.colors.accent;
            ctx.textAlign = 'right';
            ctx.fillText('父容器 →', STACK_X + STACK_W - 16, y + STACK_H / 2);
        }
        ctx.restore();

        // 碰撞弹栈瞬间向外扩散的冲击波圆环
        const waveP = easeOut(sec, item.exitSec - 0.04, item.exitSec + 0.34);
        if (waveP > 0 && waveP < 1) {
            drawRoundedRect(
                ctx,
                STACK_X - waveP * 10,
                baseY - waveP * 8,
                STACK_W + waveP * 20,
                STACK_H + waveP * 16,
                12 + waveP * 4,
            );
            ctx.strokeStyle = withAlpha(theme.colors.purple, (1 - waveP) * 0.75);
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    });

    // 连续滑动的 "栈顶 TOP" 徽章
    if (topBadge.opacity > 0.01) {
        const bw = 76;
        const bh = 26;
        const bx = STACK_X + STACK_W - bw - 12;
        ctx.save();
        ctx.globalAlpha = topBadge.opacity;
        drawRoundedRect(ctx, bx, topBadge.y, bw, bh, 13);
        ctx.fillStyle = theme.colors.purpleSoft;
        ctx.fill();
        ctx.strokeStyle = theme.colors.purple;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.font = `700 12px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.purple;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('栈顶 TOP', bx + bw / 2, topBadge.y + bh / 2);
        ctx.restore();
    }

    // ================= 面板 3：DOM 树枝（逐像素生长）与节点 =================
    const domItems = [
        {
            key: 'html' as const,
            parent: DOM_NODES.document,
            node: DOM_NODES.html,
            branchStart: 1.8,
            branchEnd: 2.25,
            nodeStart: 2.1,
            isText: false,
            pulseStart: 4.7,
        },
        {
            key: 'body' as const,
            parent: DOM_NODES.html,
            node: DOM_NODES.body,
            branchStart: 4.85,
            branchEnd: 5.3,
            nodeStart: 5.15,
            isText: false,
            pulseStart: 8.1,
        },
        {
            key: 'p' as const,
            parent: DOM_NODES.body,
            node: DOM_NODES.p,
            branchStart: 8.25,
            branchEnd: 8.7,
            nodeStart: 8.55,
            isText: false,
            pulseStart: 11.2,
        },
        {
            key: 'text' as const,
            parent: DOM_NODES.p,
            node: DOM_NODES.text,
            branchStart: 11.35,
            branchEnd: 11.75,
            nodeStart: 11.6,
            isText: true,
            pulseStart: -1,
        },
    ];

    // 先画树枝
    domItems.forEach((item) => {
        const p = easeOut(sec, item.branchStart, item.branchEnd);
        if (p <= 0) return;

        const sx = item.parent.x + 24;
        const sy = item.parent.y + item.parent.h;
        const ex = item.node.x;
        const ey = item.node.y + item.node.h / 2;
        const cornerR = 10;
        const seg1 = ey - cornerR - sy;
        const seg2 = (Math.PI / 2) * cornerR;
        const seg3 = ex - (sx + cornerR);
        const total = seg1 + seg2 + seg3;
        const drawn = total * p;

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        if (drawn <= seg1) {
            ctx.lineTo(sx, sy + drawn);
        } else if (drawn <= seg1 + seg2) {
            ctx.lineTo(sx, ey - cornerR);
            const arcRatio = (drawn - seg1) / seg2;
            const endAngle = Math.PI - (Math.PI / 2) * arcRatio;
            ctx.arc(sx + cornerR, ey - cornerR, cornerR, Math.PI, endAngle, true);
        } else {
            ctx.lineTo(sx, ey - cornerR);
            ctx.arcTo(sx, ey, sx + cornerR, ey, cornerR);
            ctx.lineTo(sx + cornerR + (drawn - seg1 - seg2), ey);
        }
        ctx.strokeStyle = allDone
            ? theme.colors.ok
            : item.isText
              ? theme.colors.warn
              : theme.colors.accent;
        ctx.lineWidth = 2.5;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
    });

    // 绘制 DOM 节点 helper
    const drawDomNode = (
        node: { label: string; x: number; y: number; w: number; h: number },
        opts: {
            scale: number;
            opacity: number;
            offsetY?: number;
            highlight: string | null;
            isRoot?: boolean;
            isText?: boolean;
            rippleP?: number;
        },
    ) => {
        const y = node.y + (opts.offsetY ?? 0);
        ctx.save();
        ctx.globalAlpha = opts.opacity;
        const cx = node.x + node.w / 2;
        const cy = y + node.h / 2;
        ctx.translate(cx, cy);
        ctx.scale(opts.scale, opts.scale);
        ctx.translate(-cx, -cy);

        drawRoundedRect(ctx, node.x, y, node.w, node.h, 9);
        ctx.fillStyle = opts.highlight ? softFillFor(opts.highlight) : theme.colors.paper2;
        ctx.fill();
        ctx.strokeStyle = opts.highlight ?? theme.colors.lineStrong;
        ctx.lineWidth = opts.highlight ? 1.6 : 1.1;
        ctx.stroke();

        ctx.font = `${opts.isText ? 600 : 700} 18px ${theme.fonts.mono}`;
        ctx.fillStyle = opts.isText
            ? theme.colors.warn
            : opts.highlight === theme.colors.ok
              ? theme.colors.ok
              : theme.colors.ink;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const textOffset = opts.isRoot ? 6 : 0;
        ctx.fillText(node.label, cx + textOffset, cy);

        if (opts.isRoot) {
            ctx.beginPath();
            ctx.arc(node.x + 18, cy, 4, 0, Math.PI * 2);
            ctx.fillStyle = opts.highlight ?? theme.colors.accent;
            ctx.fill();
        }
        ctx.restore();

        // 父节点命中涟漪
        if (opts.rippleP && opts.rippleP > 0 && opts.rippleP < 1) {
            const rp = opts.rippleP;
            drawRoundedRect(
                ctx,
                node.x - rp * 10,
                node.y - rp * 8,
                node.w + rp * 20,
                node.h + rp * 16,
                10 + rp * 4,
            );
            ctx.strokeStyle = withAlpha(theme.colors.accent, (1 - rp) * 0.7);
            ctx.lineWidth = 2;
            ctx.stroke();
        }
    };

    const docRipple = easeOut(sec, 1.72, 2.2);
    drawDomNode(DOM_NODES.document, {
        scale: 1,
        opacity: 1,
        highlight: sec >= 1.65 && sec <= 2.35 ? theme.colors.accent : allDone ? theme.colors.ok : null,
        isRoot: true,
        rippleP: docRipple,
    });

    domItems.forEach((item) => {
        if (sec < item.nodeStart) return;
        const spr = spring({
            frame: Math.max(0, frame - Math.round(item.nodeStart * fps)),
            fps,
            config: { damping: 14, stiffness: 185, mass: 0.75 },
        });
        const justBorn = sec >= item.nodeStart && sec <= item.nodeStart + 0.9;
        const pulsing = item.pulseStart > 0 && sec >= item.pulseStart && sec <= item.pulseStart + 0.7;
        const rippleP = item.pulseStart > 0 ? easeOut(sec, item.pulseStart, item.pulseStart + 0.5) : 0;

        drawDomNode(item.node, {
            scale: interpolate(spr, [0, 1], [0.78, 1]),
            opacity: interpolate(spr, [0, 0.45], [0, 1], clamp),
            offsetY: interpolate(spr, [0, 1], [-12, 0]),
            highlight: allDone
                ? theme.colors.ok
                : pulsing
                  ? theme.colors.accent
                  : justBorn
                    ? item.isText
                        ? theme.colors.warn
                        : theme.colors.accent
                    : null,
            isText: item.isText,
            rippleP,
        });
    });

    // ================= 跨栏发光因果弧线（栈父容器 → DOM 父节点） =================
    const causalLinks = [
        {
            start: 1.35,
            end: 2.35,
            from: [STACK_X + STACK_W, SLOT_Y[0] + 28] as [number, number],
            ctrl: [792, 290] as [number, number],
            to: [DOM_NODES.document.x, DOM_NODES.document.y + 22] as [number, number],
            color: theme.colors.accent,
        },
        {
            start: 4.3,
            end: 5.45,
            from: [STACK_X + STACK_W, SLOT_Y[0] + 28] as [number, number],
            ctrl: [795, 330] as [number, number],
            to: [DOM_NODES.html.x, DOM_NODES.html.y + 22] as [number, number],
            color: theme.colors.accent,
        },
        {
            start: 7.7,
            end: 8.85,
            from: [STACK_X + STACK_W, SLOT_Y[1] + 28] as [number, number],
            ctrl: [818, 360] as [number, number],
            to: [DOM_NODES.body.x, DOM_NODES.body.y + 22] as [number, number],
            color: theme.colors.accent,
        },
    ];

    causalLinks.forEach((link) => {
        if (sec < link.start || sec > link.end + 0.35) return;
        const drawP = easeOut(sec, link.start, link.start + 0.45);
        const fadeOut = interpolate(sec, [link.end, link.end + 0.32], [1, 0], clamp);

        // 背景虚线轨道
        ctx.save();
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(link.from[0], link.from[1]);
        ctx.quadraticCurveTo(link.ctrl[0], link.ctrl[1], link.to[0], link.to[1]);
        ctx.strokeStyle = withAlpha(link.color, 0.28 * fadeOut);
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();

        // 纸墨风格实线生长 + 清晰端点圆点（无霓虹光晕）
        drawBezierTrail(ctx, link.from, link.ctrl, link.to, 0, drawP, link.color, 0.9 * fadeOut, 2.8);
        const [ox, oy] = quadPoint(drawP, link.from, link.ctrl, link.to);
        drawPointerDot(ctx, ox, oy, link.color, 4.5, fadeOut);
    });

    // ================= 跨栏飞行 Token 胶囊（带彗星光尾） =================
    const flights = [
        {
            label: '<html>',
            color: theme.colors.accent,
            start: 0.55,
            end: 1.2,
            from: [rHtml.x + rHtml.w / 2, LINE_Y[0] + 22] as [number, number],
            ctrl: [430, 148] as [number, number],
            to: [STACK_X + STACK_W / 2, SLOT_Y[0] + 10] as [number, number],
        },
        {
            label: '<body>',
            color: theme.colors.accent,
            start: 3.45,
            end: 4.15,
            from: [rBody.x + rBody.w / 2, LINE_Y[1] + 22] as [number, number],
            ctrl: [445, 200] as [number, number],
            to: [STACK_X + STACK_W / 2, SLOT_Y[1] + 10] as [number, number],
        },
        {
            label: '<p>',
            color: theme.colors.accent,
            start: 6.85,
            end: 7.55,
            from: [rP.x + rP.w / 2, LINE_Y[2] + 22] as [number, number],
            ctrl: [435, 210] as [number, number],
            to: [STACK_X + STACK_W / 2, SLOT_Y[2] + 10] as [number, number],
        },
        {
            label: '"Hi"',
            color: theme.colors.warn,
            start: 10.25,
            end: 10.75,
            from: [rHi.x + rHi.w / 2, LINE_Y[2] + 22] as [number, number],
            ctrl: [430, 260] as [number, number],
            to: [STACK_X + STACK_W / 2, SLOT_Y[2] + 26] as [number, number],
        },
        {
            label: '#text "Hi"',
            color: theme.colors.warn,
            start: 10.75,
            end: 11.35,
            from: [STACK_X + STACK_W / 2, SLOT_Y[2] + 26] as [number, number],
            ctrl: [810, 310] as [number, number],
            to: [DOM_NODES.p.x + 48, DOM_NODES.p.y + 22] as [number, number],
        },
        {
            label: '</p>',
            color: theme.colors.purple,
            start: 13.0,
            end: 13.55,
            from: [rPClose.x + rPClose.w / 2, LINE_Y[2] + 22] as [number, number],
            ctrl: [460, 240] as [number, number],
            to: [STACK_X + STACK_W / 2, SLOT_Y[2] + 28] as [number, number],
        },
        {
            label: '</body>',
            color: theme.colors.purple,
            start: 15.05,
            end: 15.5,
            from: [rBodyClose.x + rBodyClose.w / 2, LINE_Y[3] + 22] as [number, number],
            ctrl: [450, 310] as [number, number],
            to: [STACK_X + STACK_W / 2, SLOT_Y[1] + 28] as [number, number],
        },
        {
            label: '</html>',
            color: theme.colors.purple,
            start: 16.05,
            end: 16.45,
            from: [rHtmlClose.x + rHtmlClose.w / 2, LINE_Y[4] + 22] as [number, number],
            ctrl: [445, 385] as [number, number],
            to: [STACK_X + STACK_W / 2, SLOT_Y[0] + 28] as [number, number],
        },
    ];

    flights.forEach((flight) => {
        if (sec < flight.start || sec > flight.end) return;
        const t = easeInOut(sec, flight.start, flight.end);
        const alpha =
            interpolate(t, [0, 0.12], [0, 1], clamp) * interpolate(t, [0.88, 1], [1, 0], clamp);

        // 克制的柔和轨迹线
        drawBezierTrail(
            ctx,
            flight.from,
            flight.ctrl,
            flight.to,
            Math.max(0, t - 0.28),
            t,
            flight.color,
            0.55 * alpha,
            3,
        );

        const [fx, fy] = quadPoint(t, flight.from, flight.ctrl, flight.to);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `700 17px ${theme.fonts.mono}`;
        const pw = ctx.measureText(flight.label).width + 26;
        const ph = 34;
        ctx.shadowColor = 'rgba(25, 22, 18, 0.14)';
        ctx.shadowBlur = 12;
        ctx.shadowOffsetY = 3;
        drawRoundedRect(ctx, fx - pw / 2, fy - ph / 2, pw, ph, 17);
        ctx.fillStyle = theme.colors.paper;
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.shadowOffsetY = 0;
        ctx.strokeStyle = flight.color;
        ctx.lineWidth = 1.8;
        ctx.stroke();

        ctx.fillStyle = flight.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(flight.label, fx, fy);
        ctx.restore();
    });

    // ================= 底部单句因果解说 + 内嵌循环进度细条 =================
    const barX = 40;
    const barY = 594;
    const barW = W - 80;
    const barH = 52;
    drawRoundedRect(ctx, barX, barY, barW, barH, 11);
    ctx.fillStyle = theme.colors.paper;
    ctx.fill();
    ctx.strokeStyle = allDone ? theme.colors.ok : theme.colors.line;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 底部 2px 进度细线（方便无声循环时直观感知进度）
    const progressW = barW * Math.min(1, sec / DURATION_SEC);
    ctx.save();
    drawRoundedRect(ctx, barX, barY, barW, barH, 11);
    ctx.clip();
    ctx.fillStyle = withAlpha(note.color, 0.75);
    ctx.fillRect(barX, barY + barH - 2.5, progressW, 2.5);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(barX + 24, barY + barH / 2, 5, 0, Math.PI * 2);
    ctx.fillStyle = note.color;
    ctx.fill();

    ctx.font = `600 18px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(note.text, barX + 40, barY + barH / 2);
}

export const HtmlDomParsingCanvas = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const frame = useCurrentFrame();
    const { fps } = useVideoConfig();

    // 使用 useLayoutEffect 确保在 Remotion 截帧前同步完成本帧绘制，零丢帧、零延迟。
    useLayoutEffect(() => {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (!canvas || !ctx) return;

        renderScene(ctx, frame, fps);
    }, [frame, fps]);

    return (
        <AbsoluteFill style={{ backgroundColor: theme.colors.canvas }}>
            <canvas
                ref={canvasRef}
                width={W * DPR}
                height={H * DPR}
                style={{ width: W, height: H, display: 'block' }}
            />
        </AbsoluteFill>
    );
};
