import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, Easing, interpolate, useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from '@/theme';
import {
    DPR,
    H,
    W,
    clamp,
    drawBezierTrail,
    drawPaperPanel,
    drawPointerDot,
    drawRoundedRect,
    drawStatusBar,
    drawStepHeader,
    initPaperCanvas,
    quadPoint,
    softFillFor,
    withAlpha,
    type StepPill,
} from '@/lib/canvasKit';

const DURATION_SEC = 15;
const TOTAL_ITEMS = 10000;
const ROW_H = 40;
const WIN_SIZE = 7;

const HEADER_PILLS: readonly StepPill[] = [
    { label: '1. 仅挂首屏切片', from: 0, to: 2.6 },
    { label: '2. 滚动回收顶底节点', from: 2.6, to: 6.4 },
    { label: '3. 跨万行高速滑行', from: 6.4, to: 11.4 },
    { label: '4. DOM 规模恒定', from: 11.4, to: 15.2 },
];

// 平滑且带呼吸停顿的 scrollIndex 曲线（连续滚动，不跳切）
function getScrollIndex(sec: number): number {
    if (sec < 1.4) return 0;
    if (sec < 3.6) {
        return interpolate(sec, [1.4, 3.6], [0, 12], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    }
    if (sec < 4.8) return 12;
    if (sec < 7.6) {
        return interpolate(sec, [4.8, 7.6], [12, 1850], { ...clamp, easing: Easing.inOut(Easing.cubic) });
    }
    if (sec < 8.8) return 1850;
    if (sec < 12.6) {
        return interpolate(sec, [8.8, 12.6], [1850, TOTAL_ITEMS - WIN_SIZE], {
            ...clamp,
            easing: Easing.inOut(Easing.cubic),
        });
    }
    return TOTAL_ITEMS - WIN_SIZE;
}

function getStatusNote(sec: number): { text: string; color: string } {
    if (sec < 2.6) {
        return { text: '① 初始态：10,000 条数据只挂载 [0..6] 共 7 个真实 DOM 节点，上下空区由容器总高度撑开', color: theme.colors.accent };
    }
    if (sec < 6.4) {
        return { text: '② 向下滚动：移出视口顶部的节点立刻回收复用，改写内容与 translateY 补入底部', color: theme.colors.warn };
    }
    if (sec < 11.4) {
        return { text: '③ 拖拽滚动条跨越数千行：rAF 按帧重算起止索引，Blink 真实 DOM 数量纹丝不动', color: theme.colors.accent };
    }
    return { text: '④ 滚至万条底部：全程真实 DOM 恒定 7 个（削减 99.9%），彻底消除大 DOM 重排与内存暴涨', color: theme.colors.ok };
}

function renderScene(ctx: CanvasRenderingContext2D, frame: number, fps: number) {
    const sec = frame / fps;
    const scrollIdx = getScrollIndex(sec);
    const startIdx = Math.floor(scrollIdx);
    const frac = scrollIdx - startIdx; // 0..1 连续子像素微位移，制造丝滑滚动手感
    const endIdx = startIdx + WIN_SIZE - 1;
    const scrollTopPx = Math.round(scrollIdx * ROW_H);
    const note = getStatusNote(sec);
    const allDone = sec >= 12.8;
    const isMoving =
        (sec >= 1.4 && sec <= 3.6) || (sec >= 4.8 && sec <= 7.6) || (sec >= 8.8 && sec <= 12.6);

    initPaperCanvas(ctx);
    drawStepHeader(ctx, HEADER_PILLS, sec, note.color);

    const leftPanel = { x: 40, y: 92, w: 516, h: 482 };
    const rightPanel = { x: 604, y: 92, w: 636, h: 482 };

    drawPaperPanel(ctx, leftPanel, '① 逻辑列表空间（共 10,000 条）');
    drawPaperPanel(ctx, rightPanel, '② Blink 真实 DOM 容器（恒定 7 个节点）', theme.colors.ok);

    // ================= 左栏：逻辑 400,000px 轨道 + 滑动视口窗 =================
    const trackX = leftPanel.x + 32;
    const trackY = 166;
    const trackW = 404;
    const trackH = 384;

    drawRoundedRect(ctx, trackX, trackY, trackW, trackH, 10);
    ctx.fillStyle = theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = theme.colors.lineStrong;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 滚动条轨道与滑块
    const sbX = trackX + trackW + 20;
    drawRoundedRect(ctx, sbX, trackY, 22, trackH, 11);
    ctx.fillStyle = theme.colors.paper3;
    ctx.fill();
    const ratio = scrollIdx / (TOTAL_ITEMS - WIN_SIZE);
    const thumbH = 52;
    const thumbY = trackY + 4 + ratio * (trackH - thumbH - 8);
    drawRoundedRect(ctx, sbX + 3, thumbY, 16, thumbH, 8);
    ctx.fillStyle = isMoving ? theme.colors.accent : theme.colors.muted;
    ctx.fill();

    // 滑动视口窗口
    const winH = 104;
    const winY = trackY + 12 + ratio * (trackH - winH - 24);

    // 上下未渲染提示
    ctx.font = `600 15px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.muted;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (winY - trackY > 42) {
        ctx.fillText(`上方未渲染占位（#0 ~ #${Math.max(0, startIdx - 1)}）`, trackX + trackW / 2, (trackY + winY) / 2);
    }
    if (trackY + trackH - (winY + winH) > 42) {
        ctx.fillText(
            `下方未渲染占位（#${Math.min(9999, endIdx + 1)} ~ #9999）`,
            trackX + trackW / 2,
            (winY + winH + trackY + trackH) / 2,
        );
    }

    drawRoundedRect(ctx, trackX + 12, winY, trackW - 24, winH, 9);
    ctx.fillStyle = theme.colors.accentSoft;
    ctx.fill();
    ctx.strokeStyle = theme.colors.accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `700 16px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.accent;
    ctx.fillText('视口可见区 + 上下缓冲窗口', trackX + trackW / 2, winY + 28);

    ctx.font = `700 17px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.ink;
    ctx.fillText(`slice [${startIdx} .. ${endIdx}]`, trackX + trackW / 2, winY + 56);

    ctx.font = `600 14px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.muted;
    ctx.fillText(`scrollTop = ${scrollTopPx.toLocaleString()}px`, trackX + trackW / 2, winY + 82);

    // ================= 跨栏数据同步动态连线 =================
    const linkFrom: [number, number] = [leftPanel.x + leftPanel.w, winY + winH / 2];
    const linkTo: [number, number] = [rightPanel.x, 355];
    const linkCtrl: [number, number] = [580, (linkFrom[1] + linkTo[1]) / 2];

    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(linkFrom[0], linkFrom[1]);
    ctx.quadraticCurveTo(linkCtrl[0], linkCtrl[1], linkTo[0], linkTo[1]);
    ctx.strokeStyle = withAlpha(theme.colors.ok, 0.45);
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();

    // 滚动时在连线上流动的光点
    const flowT = isMoving ? (sec * 1.8) % 1 : 1;
    drawBezierTrail(ctx, linkFrom, linkCtrl, linkTo, Math.max(0, flowT - 0.35), flowT, theme.colors.ok, 0.85, 2.8);
    const [dx, dy] = quadPoint(flowT, linkFrom, linkCtrl, linkTo);
    drawPointerDot(ctx, dx, dy, theme.colors.ok, 4.5, 1);

    // ================= 右栏：顶部指标胶囊 + 7 个复用的真实 DOM 槽位 =================
    const mx = rightPanel.x + 22;
    drawRoundedRect(ctx, mx, 162, 286, 40, 8);
    ctx.fillStyle = theme.colors.okSoft;
    ctx.fill();
    ctx.strokeStyle = theme.colors.ok;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = `700 16px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.ok;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DOM Nodes: 7 / 10,000', mx + 143, 182);

    drawRoundedRect(ctx, mx + 302, 162, 290, 40, 8);
    ctx.fillStyle = theme.colors.accentSoft;
    ctx.fill();
    ctx.strokeStyle = theme.colors.accent;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = theme.colors.accent;
    ctx.fillText(`Range: #${startIdx} ~ #${endIdx}`, mx + 447, 182);

    // 7 个节点列表裁切视窗（微幅子像素滑动体现丝滑物理感）
    const listX = mx;
    const listY = 216;
    const listW = rightPanel.w - 44;
    const listH = 340;
    const slotPitch = 48;

    ctx.save();
    drawRoundedRect(ctx, listX - 2, listY - 2, listW + 4, listH + 4, 8);
    ctx.clip();

    for (let s = 0; s < WIN_SIZE; s += 1) {
        const itemIdx = startIdx + s;
        const physicalSlot = ((itemIdx % WIN_SIZE) + WIN_SIZE) % WIN_SIZE; // 物理复用槽位编号
        const isBuffer = s === 0 || s === WIN_SIZE - 1;
        const ny = listY + s * slotPitch - frac * (isMoving ? 10 : 0);
        const col = isBuffer ? theme.colors.warn : theme.colors.accent;

        drawRoundedRect(ctx, listX, ny, listW, 42, 8);
        ctx.fillStyle = isBuffer ? theme.colors.warnSoft : theme.colors.paper;
        ctx.fill();
        ctx.strokeStyle = isBuffer ? withAlpha(theme.colors.warn, 0.8) : theme.colors.lineStrong;
        ctx.lineWidth = 1.3;
        ctx.stroke();

        // 物理槽位徽章（保持 1..7 循环复用，直观展示“节点没新建，只是换皮”）
        drawRoundedRect(ctx, listX + 10, ny + 8, 84, 26, 6);
        ctx.fillStyle = softFillFor(col);
        ctx.fill();
        ctx.font = `700 13px ${theme.fonts.mono}`;
        ctx.fillStyle = col;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`Slot #${physicalSlot + 1}`, listX + 52, ny + 21);

        // 行内容
        ctx.font = `700 16px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.ink;
        ctx.textAlign = 'left';
        ctx.fillText(`第 ${String(itemIdx).padStart(4, '0')} 行（${isBuffer ? '缓冲' : '视口'}）`, listX + 108, ny + 21);

        // 右侧 translateY
        ctx.font = `700 15px ${theme.fonts.mono}`;
        ctx.fillStyle = isBuffer ? theme.colors.warn : theme.colors.ok;
        ctx.textAlign = 'right';
        ctx.fillText(`translateY(${(itemIdx * ROW_H).toLocaleString()}px)`, listX + listW - 14, ny + 21);
    }
    ctx.restore();

    drawStatusBar(ctx, note.text, note.color, sec, DURATION_SEC, allDone);
}

export const VirtualScrollWindow = () => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const frame = useCurrentFrame();
    const { fps } = useVideoConfig();

    useLayoutEffect(() => {
        const ctx = canvasRef.current?.getContext('2d');
        if (!ctx) return;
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
