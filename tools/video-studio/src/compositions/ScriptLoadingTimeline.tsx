import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from '@/theme';
import {
    DPR,
    H,
    W,
    clamp,
    drawPaperPanel,
    drawPointerDot,
    drawRippleBox,
    drawRoundedRect,
    drawStatusBar,
    drawStepHeader,
    easeOut,
    initPaperCanvas,
    softFillFor,
    withAlpha,
    type StepPill,
} from '@/lib/canvasKit';

const DURATION_SEC = 16;

const HEADER_PILLS: readonly StepPill[] = [
    { label: '1. 并发启动解析', from: 0, to: 3.2 },
    { label: '2. 同步阻塞与抢跑打断', from: 3.2, to: 8.6 },
    { label: '3. 解析后保序执行', from: 8.6, to: 12.2 },
    { label: '4. DCL 就绪对比', from: 12.2, to: 16.2 },
];

interface BarSegment {
    s0: number;
    s1: number;
    row: 0 | 1; // 0: 主线程, 1: 网络线程
    color: string;
    label: string;
}

interface LaneDef {
    code: string;
    desc: string;
    dcl: number;
    segs: readonly BarSegment[];
    getStatus: (p: number) => { text: string; color: string };
}

const LANES: readonly LaneDef[] = [
    {
        code: '<script>',
        desc: '同步阻塞',
        dcl: 0.96,
        segs: [
            { s0: 0.0, s1: 0.19, row: 0, color: theme.colors.accent, label: 'HTML 解析' },
            { s0: 0.19, s1: 0.44, row: 1, color: theme.colors.ok, label: '阻塞等待下载' },
            { s0: 0.44, s1: 0.67, row: 0, color: theme.colors.danger, label: '同步执行（解析停死）' },
            { s0: 0.67, s1: 0.96, row: 0, color: theme.colors.accent, label: '恢复 HTML 解析' },
        ],
        getStatus: (p) => {
            if (p >= 0.96) return { text: 'DCL 最晚', color: theme.colors.purple };
            if (p >= 0.44 && p < 0.67) return { text: '主线程阻塞', color: theme.colors.danger };
            if (p >= 0.19 && p < 0.44) return { text: '解析停死等待', color: theme.colors.danger };
            return { text: '解析 HTML', color: theme.colors.accent };
        },
    },
    {
        code: '<script async>',
        desc: '下完立刻打断',
        dcl: 0.89,
        segs: [
            { s0: 0.0, s1: 0.51, row: 0, color: theme.colors.accent, label: 'HTML 并行解析' },
            { s0: 0.15, s1: 0.51, row: 1, color: theme.colors.ok, label: '并行下载（不保序）' },
            { s0: 0.51, s1: 0.71, row: 0, color: theme.colors.danger, label: '立刻打断执行' },
            { s0: 0.71, s1: 0.89, row: 0, color: theme.colors.accent, label: '恢复解析' },
        ],
        getStatus: (p) => {
            if (p >= 0.89) return { text: 'DCL 不确定', color: theme.colors.purple };
            if (p >= 0.51 && p < 0.71) return { text: '强行打断解析', color: theme.colors.danger };
            if (p >= 0.15) return { text: '并行下载中', color: theme.colors.ok };
            return { text: '解析 HTML', color: theme.colors.accent };
        },
    },
    {
        code: '<script defer>',
        desc: '保序延迟执行',
        dcl: 0.81,
        segs: [
            { s0: 0.0, s1: 0.61, row: 0, color: theme.colors.accent, label: 'HTML 全程无打断解析完毕' },
            { s0: 0.15, s1: 0.43, row: 1, color: theme.colors.ok, label: '并行下载（下完待命）' },
            { s0: 0.61, s1: 0.81, row: 0, color: theme.colors.warn, label: '按序执行 JS' },
        ],
        getStatus: (p) => {
            if (p >= 0.81) return { text: 'DCL 最早就绪', color: theme.colors.ok };
            if (p >= 0.61) return { text: '按序执行中', color: theme.colors.warn };
            if (p >= 0.43) return { text: '下完等待解析', color: theme.colors.warn };
            return { text: '无阻塞解析', color: theme.colors.accent };
        },
    },
    {
        code: 'type="module"',
        desc: '原生 ESM',
        dcl: 0.81,
        segs: [
            { s0: 0.0, s1: 0.61, row: 0, color: theme.colors.accent, label: 'HTML 全程无打断解析完毕' },
            { s0: 0.15, s1: 0.53, row: 1, color: theme.colors.ok, label: '并行拉取入口与 import 树' },
            { s0: 0.61, s1: 0.81, row: 0, color: theme.colors.warn, label: '独立作用域执行' },
        ],
        getStatus: (p) => {
            if (p >= 0.81) return { text: 'DCL 最早就绪', color: theme.colors.ok };
            if (p >= 0.61) return { text: '独立作用域执行', color: theme.colors.warn };
            if (p >= 0.15) return { text: '拉取依赖树', color: theme.colors.ok };
            return { text: '无阻塞解析', color: theme.colors.accent };
        },
    },
];

// 将视频秒数映射到平滑推进的时间轴进度（关键节点自带微缓顿方便眼睛观察）
function getTimelineProgress(sec: number): number {
    return interpolate(
        sec,
        [0, 0.5, 3.2, 6.2, 8.6, 11.4, 13.8, 16],
        [0.06, 0.08, 0.25, 0.51, 0.64, 0.83, 1.0, 1.0],
        clamp,
    );
}

function getStatusNote(sec: number): { text: string; color: string } {
    if (sec < 3.2) {
        return { text: '① 四种模式同时启动解析：普通 <script> 撞见脚本立刻停死，其余三种并发下载', color: theme.colors.accent };
    }
    if (sec < 6.2) {
        return { text: '② defer 下完后安静等待 DOM；同步脚本仍在阻塞主线程，后面节点一个都建不出来', color: theme.colors.danger };
    }
    if (sec < 8.6) {
        return { text: '③ async 一旦下载完毕立刻强行打断正在进行的 HTML 解析，谁先下完谁先跑', color: theme.colors.danger };
    }
    if (sec < 12.2) {
        return { text: '④ defer 与 type="module" 等 HTML 完整解析完毕，再严格按文档顺序执行并率先触发 DCL', color: theme.colors.warn };
    }
    if (sec < 14.2) {
        return { text: '⑤ 同步 <script> 最后才勉强恢复解析完剩余 DOM，首屏 FCP 与 DCL 被大幅拖延', color: theme.colors.purple };
    }
    return { text: '⑥ 结论：业务入口一律用 defer 或 type="module"，完全独立的第三方脚本再加 async', color: theme.colors.ok };
}

function renderScene(ctx: CanvasRenderingContext2D, frame: number, fps: number) {
    const sec = frame / fps;
    const p = getTimelineProgress(sec);
    const note = getStatusNote(sec);
    const allDone = sec >= 14.2;

    initPaperCanvas(ctx);
    drawStepHeader(ctx, HEADER_PILLS, sec, note.color);

    const panel = { x: 40, y: 92, w: W - 80, h: 482 };
    drawPaperPanel(ctx, panel, '主线程解析与网络并发时间轴（左 → 右推进）');

    // 右上角紧凑图例
    const legends = [
        { color: theme.colors.accent, label: 'HTML 解析' },
        { color: theme.colors.ok, label: '网络下载' },
        { color: theme.colors.danger, label: '阻塞 / 打断执行' },
        { color: theme.colors.warn, label: '解析完延迟执行' },
        { color: theme.colors.purple, label: 'DCL' },
    ];
    let lx = 576;
    legends.forEach((lg) => {
        drawRoundedRect(ctx, lx, 114, 15, 15, 4);
        ctx.fillStyle = softFillFor(lg.color);
        ctx.fill();
        ctx.strokeStyle = lg.color;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.font = `600 15px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(lg.label, lx + 21, 122);
        lx += ctx.measureText(lg.label).width + 38;
    });

    const tx0 = 248;
    const tw = 804;
    const axisTop = 166;
    const axisBottom = 554;

    // 纵向时间刻度参考线
    [0, 0.25, 0.5, 0.75, 1].forEach((tick) => {
        const gx = tx0 + tw * tick;
        ctx.beginPath();
        ctx.moveTo(gx, axisTop);
        ctx.lineTo(gx, axisBottom);
        ctx.strokeStyle = withAlpha(theme.colors.lineStrong, 0.45);
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.font = `600 13px ${theme.fonts.mono}`;
        ctx.fillStyle = theme.colors.muted2;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${Math.round(tick * 1000)}ms`, gx, axisTop - 10);
    });

    // 绘制 4 条泳道
    LANES.forEach((lane, idx) => {
        const ly = 178 + idx * 94;
        if (idx > 0) {
            ctx.beginPath();
            ctx.moveTo(60, ly - 10);
            ctx.lineTo(W - 60, ly - 10);
            ctx.strokeStyle = withAlpha(theme.colors.line, 0.9);
            ctx.lineWidth = 1;
            ctx.stroke();
        }

        // 左侧模式名
        ctx.font = `700 17px ${theme.fonts.mono}`;
        ctx.fillStyle = theme.colors.ink;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(lane.code, 62, ly + 22);

        ctx.font = `600 14px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.muted;
        ctx.fillText(lane.desc, 62, ly + 48);

        // 主线程与网络轨道底槽
        drawRoundedRect(ctx, tx0, ly + 4, tw, 36, 7);
        ctx.fillStyle = withAlpha(theme.colors.paper2, 0.65);
        ctx.fill();
        drawRoundedRect(ctx, tx0, ly + 46, tw, 28, 6);
        ctx.fillStyle = withAlpha(theme.colors.paper2, 0.48);
        ctx.fill();

        // 进度条平滑生长
        lane.segs.forEach((seg) => {
            if (p <= seg.s0) return;
            const curEnd = Math.min(p, seg.s1);
            const bx = tx0 + tw * seg.s0;
            const bw = Math.max(8, tw * (curEnd - seg.s0));
            const by = seg.row === 0 ? ly + 4 : ly + 46;
            const bh = seg.row === 0 ? 36 : 28;
            const isGrowing = p > seg.s0 && p < seg.s1;

            drawRoundedRect(ctx, bx, by, bw, bh, seg.row === 0 ? 7 : 6);
            ctx.fillStyle = softFillFor(seg.color);
            ctx.fill();
            ctx.strokeStyle = seg.color;
            ctx.lineWidth = isGrowing ? 2 : 1.5;
            ctx.stroke();

            // 当条宽足以完整容纳标签时平滑淡入文字，彻底避免生长中途把文字裁成半截
            ctx.save();
            ctx.font = `700 ${seg.row === 0 ? 15 : 14}px ${theme.fonts.sans}`;
            const labelW = ctx.measureText(seg.label).width;
            const textAlpha = interpolate(bw, [labelW + 10, labelW + 26], [0, 1], clamp);
            if (textAlpha > 0.02) {
                ctx.globalAlpha = textAlpha;
                ctx.fillStyle = seg.color;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(seg.label, bx + bw / 2, by + bh / 2);
            }
            ctx.restore();

            if (isGrowing) {
                drawPointerDot(ctx, bx + bw, by + bh / 2, seg.color, 4.2, 1);
            }
        });

        // DCL 弹性标记与波纹
        if (p >= lane.dcl) {
            const dclSec = interpolate(lane.dcl, [0.81, 0.89, 0.96], [11.1, 12.25, 13.25], clamp);
            const spr = spring({
                frame: Math.max(0, frame - Math.round(dclSec * fps)),
                fps,
                config: { damping: 14, stiffness: 190, mass: 0.7 },
            });
            const dx = tx0 + tw * lane.dcl;
            ctx.beginPath();
            ctx.moveTo(dx, ly + 2);
            ctx.lineTo(dx, ly + 74);
            ctx.strokeStyle = theme.colors.purple;
            ctx.lineWidth = 2.2;
            ctx.stroke();

            const bw = 48 * interpolate(spr, [0, 1], [0.75, 1]);
            const bh = 22 * interpolate(spr, [0, 1], [0.75, 1]);
            drawRoundedRect(ctx, dx - bw / 2, ly - 1, bw, bh, 6);
            ctx.fillStyle = theme.colors.purple;
            ctx.fill();
            ctx.font = `700 12px ${theme.fonts.mono}`;
            ctx.fillStyle = theme.colors.paper;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('DCL', dx, ly + 10);

            const rp = easeOut(sec, dclSec, dclSec + 0.55);
            drawRippleBox(ctx, dx - 24, ly - 1, 48, 22, 6, rp, theme.colors.purple);
        }

        // 右侧实时状态胶囊
        const st = lane.getStatus(p);
        drawRoundedRect(ctx, 1072, ly + 18, 146, 38, 9);
        ctx.fillStyle = softFillFor(st.color);
        ctx.fill();
        ctx.strokeStyle = withAlpha(st.color, 0.85);
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.font = `700 15px ${theme.fonts.sans}`;
        ctx.fillStyle = st.color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(st.text, 1145, ly + 37);
    });

    // 全局实时时间游标线
    const curX = tx0 + tw * p;
    ctx.beginPath();
    ctx.moveTo(curX, axisTop);
    ctx.lineTo(curX, axisBottom + 4);
    ctx.strokeStyle = theme.colors.accent;
    ctx.lineWidth = 2;
    ctx.stroke();

    drawRoundedRect(ctx, curX - 36, axisBottom - 2, 72, 22, 6);
    ctx.fillStyle = theme.colors.accent;
    ctx.fill();
    ctx.font = `700 12px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.paper;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${Math.round(p * 1000)}ms`, curX, axisBottom + 9);

    drawStatusBar(ctx, note.text, note.color, sec, DURATION_SEC, allDone);
}

export const ScriptLoadingTimeline = () => {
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
