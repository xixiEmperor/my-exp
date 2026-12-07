import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from '@/theme';
import {
    DPR,
    H,
    W,
    clamp,
    drawBezierTrail,
    drawFlyingCapsule,
    drawPaperPanel,
    drawPointerDot,
    drawRippleBox,
    drawRoundedRect,
    drawStatusBar,
    drawStepHeader,
    easeInOut,
    easeOut,
    initPaperCanvas,
    quadPoint,
    softFillFor,
    withAlpha,
    type StepPill,
} from '@/lib/canvasKit';

const DURATION_SEC = 16;

const HEADER_PILLS: readonly StepPill[] = [
    { label: '1. 并行查快慢数据', from: 0, to: 2.4 },
    { label: '2. Chunk 1 秒出首屏', from: 2.4, to: 7.4 },
    { label: '3. Chunk 2 追发模板', from: 7.4, to: 11.4 },
    { label: '4. 原位替换并闭流', from: 11.4, to: 16.2 },
];

const P1 = { x: 40, y: 92, w: 356, h: 482 };
const P2 = { x: 420, y: 92, w: 416, h: 482 };
const P3 = { x: 860, y: 92, w: 380, h: 482 };

function getStatusNote(sec: number): { text: string; color: string } {
    if (sec < 2.4) {
        return { text: '① 服务端收到请求，同时查文章（20ms）与慢评论（1500ms），不傻等最慢接口', color: theme.colors.accent };
    }
    if (sec < 5.2) {
        return { text: '② 文章秒就绪！立刻沿 HTTP Chunked 吐出 Chunk 1（带骨架占位，故意不关 </body>）', color: theme.colors.accent };
    }
    if (sec < 7.6) {
        return { text: '③ 浏览器流式解析 Chunk 1，35ms 内秒出首屏 FCP，读者先看正文同时后端继续等评论', color: theme.colors.ok };
    }
    if (sec < 10.6) {
        return { text: '④ 1500ms 后评论就绪，沿同一条未关闭的连接追加 Chunk 2：隐藏 <template> + 置换脚本', color: theme.colors.warn };
    }
    if (sec < 13.4) {
        return { text: '⑤ 内联脚本执行 replaceWith()，把尾部隐藏模板里的真实评论原位换掉骨架屏', color: theme.colors.purple };
    }
    return { text: '⑥ 清理 <template> 并吐出 </body></html> 关闭连接，TTFB 从 1500ms 压到 20ms', color: theme.colors.ok };
}

function renderScene(ctx: CanvasRenderingContext2D, frame: number, fps: number) {
    const sec = frame / fps;
    const note = getStatusNote(sec);
    const allDone = sec >= 13.8;

    initPaperCanvas(ctx);
    drawStepHeader(ctx, HEADER_PILLS, sec, note.color);

    drawPaperPanel(ctx, P1, '① Node 服务端（流式输出）');
    drawPaperPanel(ctx, P2, '② HTTP Chunked 字节流');
    drawPaperPanel(ctx, P3, '③ 浏览器实时画面');

    // ================= 面板 1：快慢查询进度 + 连接状态 =================
    const fastP = easeOut(sec, 0.3, 1.5);
    const slowP = easeInOut(sec, 0.3, 7.8);
    const fastDone = fastP >= 0.99;
    const slowDone = slowP >= 0.99;

    const drawQueryCard = (y: number, title: string, progress: number, doneText: string, waitText: string, done: boolean) => {
        const x = P1.x + 20;
        const w = P1.w - 40;
        const col = done ? theme.colors.ok : theme.colors.warn;
        drawRoundedRect(ctx, x, y, w, 92, 9);
        ctx.fillStyle = done ? theme.colors.okSoft : theme.colors.warnSoft;
        ctx.fill();
        ctx.strokeStyle = withAlpha(col, 0.85);
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.font = `700 16px ${theme.fonts.sans}`;
        ctx.fillStyle = col;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(title, x + 16, y + 24);

        // 连续进度条
        drawRoundedRect(ctx, x + 16, y + 46, w - 32, 12, 6);
        ctx.fillStyle = theme.colors.paper;
        ctx.fill();
        const fw = Math.max(8, (w - 32) * progress);
        drawRoundedRect(ctx, x + 16, y + 46, fw, 12, 6);
        ctx.fillStyle = col;
        ctx.fill();

        ctx.font = `600 14px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.ink;
        ctx.fillText(done ? doneText : waitText, x + 16, y + 74);
    };

    drawQueryCard(168, '快查询：文章正文（20ms）', fastP, '已完成，立刻推送 Chunk 1', '查询中...', fastDone);
    drawQueryCard(278, '慢查询：评论列表（1500ms）', slowP, '已完成，追加推送 Chunk 2', 'DB / 推荐接口耗时等待中...', slowDone);

    // 连接状态卡片
    const streamOpen = sec >= 2.2 && sec < 13.8;
    const connCol = allDone ? theme.colors.ok : streamOpen ? theme.colors.accent : theme.colors.muted;
    drawRoundedRect(ctx, P1.x + 20, 392, P1.w - 40, 86, 9);
    ctx.fillStyle = streamOpen || allDone ? softFillFor(connCol) : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = withAlpha(connCol, 0.8);
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.font = `700 16px ${theme.fonts.sans}`;
    ctx.fillStyle = connCol;
    ctx.textAlign = 'center';
    ctx.fillText(allDone ? 'HTTP 200 流已关闭' : streamOpen ? 'HTTP 200 长连接保持开启' : '准备建立流式响应', P1.x + P1.w / 2, 418);
    ctx.font = `600 14px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.codeInk;
    ctx.fillText(allDone ? 'res.end()  // </body></html>' : 'Transfer-Encoding: chunked', P1.x + P1.w / 2, 450);

    // 实时时间表
    const virtualMs = Math.round(
        interpolate(sec, [0, 1.5, 4.5, 7.8, 12.6, 14.0], [0, 20, 35, 1500, 1515, 1520], clamp),
    );
    drawRoundedRect(ctx, P1.x + 20, 496, P1.w - 40, 56, 9);
    ctx.fillStyle = theme.colors.purpleSoft;
    ctx.fill();
    ctx.strokeStyle = withAlpha(theme.colors.purple, 0.75);
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.font = `700 17px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.purple;
    ctx.fillText(`t = ${virtualMs}ms   TTFB = 20ms`, P1.x + P1.w / 2, 524);

    // ================= 面板 2：Chunk 1 与 Chunk 2 源码流 =================
    const c1Alpha = easeOut(sec, 2.5, 3.2);
    const c2Alpha = easeOut(sec, 8.2, 8.9);

    // Chunk 1 块
    ctx.save();
    ctx.globalAlpha = 0.25 + 0.75 * c1Alpha;
    drawRoundedRect(ctx, P2.x + 20, 168, P2.w - 40, 174, 10);
    ctx.fillStyle = c1Alpha > 0.5 ? theme.colors.accentSoft : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = c1Alpha > 0.5 ? theme.colors.accent : theme.colors.line;
    ctx.lineWidth = sec >= 2.5 && sec < 5.5 ? 2 : 1.2;
    ctx.stroke();

    ctx.font = `700 16px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.accent;
    ctx.textAlign = 'left';
    ctx.fillText('Chunk 1（t = 20ms 立即吐出）', P2.x + 34, 192);

    const c1Lines = [
        '<!DOCTYPE html><html><head>...',
        '<body>',
        '  <h1>流式 SSR 实战文章</h1>',
        '  <div id="slot-comments">',
        '    评论加载中骨架...',
        '  </div>  <!-- 保持流不关 -->',
    ];
    ctx.font = `600 14px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.codeInk;
    c1Lines.forEach((ln, i) => {
        ctx.fillText(ln, P2.x + 34, 220 + i * 21);
    });
    ctx.restore();

    // Chunk 2 块
    ctx.save();
    ctx.globalAlpha = 0.22 + 0.78 * c2Alpha;
    drawRoundedRect(ctx, P2.x + 20, 360, P2.w - 40, 192, 10);
    ctx.fillStyle = c2Alpha > 0.5 ? theme.colors.warnSoft : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = c2Alpha > 0.5 ? theme.colors.warn : theme.colors.line;
    ctx.lineWidth = sec >= 8.2 && sec < 12.6 ? 2 : 1.2;
    ctx.stroke();

    ctx.font = `700 16px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.warn;
    ctx.textAlign = 'left';
    ctx.fillText('Chunk 2（t = 1500ms 追发替换）', P2.x + 34, 384);

    const c2Lines = [
        '<template id="tpl-comments">',
        '  <section>真实评论列表...</section>',
        '</template>',
        '<script>',
        '  slot.replaceWith(tpl.content);',
        '  tpl.remove();',
        '</script></body></html>',
    ];
    c2Lines.forEach((ln, i) => {
        const hl = sec >= 11.4 && sec < 13.4 && ln.includes('replaceWith');
        ctx.font = `${hl ? 700 : 600} 14px ${theme.fonts.mono}`;
        ctx.fillStyle = hl ? theme.colors.purple : theme.colors.codeInk;
        ctx.fillText(ln, P2.x + 34, 412 + i * 20);
    });
    ctx.restore();

    // ================= 面板 3：浏览器实时屏幕 =================
    const screenX = P3.x + 20;
    const screenY = 168;
    const screenW = P3.w - 40;
    const screenH = 384;

    drawRoundedRect(ctx, screenX, screenY, screenW, screenH, 10);
    ctx.fillStyle = theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = theme.colors.lineStrong;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // 迷你地址栏
    drawRoundedRect(ctx, screenX + 12, screenY + 12, screenW - 24, 28, 6);
    ctx.fillStyle = theme.colors.paper;
    ctx.fill();
    ctx.font = `600 13px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.muted;
    ctx.textAlign = 'left';
    ctx.fillText('https://blog.example.com/post', screenX + 22, screenY + 26);

    const fcpReady = sec >= 4.2;
    const tplArrived = sec >= 10.2 && sec < 12.8;
    const swapped = sec >= 12.2;

    if (!fcpReady) {
        ctx.font = `600 16px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.muted;
        ctx.textAlign = 'center';
        ctx.fillText('等待首块 HTML 字节流...', screenX + screenW / 2, screenY + 210);
    } else {
        const fcpSpr = spring({
            frame: Math.max(0, frame - Math.round(4.2 * fps)),
            fps,
            config: { damping: 15, stiffness: 170, mass: 0.8 },
        });
        ctx.save();
        ctx.globalAlpha = interpolate(fcpSpr, [0, 0.5], [0, 1], clamp);
        // 首屏标题与正文
        ctx.font = `700 18px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.ink;
        ctx.textAlign = 'left';
        ctx.fillText('流式 SSR 实战文章', screenX + 18, screenY + 68);

        // FCP 35ms 徽章
        drawRoundedRect(ctx, screenX + screenW - 110, screenY + 54, 94, 26, 6);
        ctx.fillStyle = theme.colors.ok;
        ctx.fill();
        ctx.font = `700 13px ${theme.fonts.mono}`;
        ctx.fillStyle = theme.colors.paper;
        ctx.textAlign = 'center';
        ctx.fillText('FCP 35ms', screenX + screenW - 63, screenY + 67);

        // 正文占位条
        [94, 114, 134].forEach((offsetY, i) => {
            drawRoundedRect(ctx, screenX + 18, screenY + offsetY, screenW - 36 - i * 18, 12, 4);
            ctx.fillStyle = theme.colors.lineStrong;
            ctx.fill();
        });

        // 评论区：骨架屏 -> 原位平滑替换为真实评论
        const slotY = screenY + 166;
        if (!swapped) {
            const pulse = 0.55 + 0.25 * Math.sin(sec * 5.2);
            drawRoundedRect(ctx, screenX + 18, slotY, screenW - 36, 118, 9);
            ctx.fillStyle = theme.colors.paper;
            ctx.fill();
            ctx.strokeStyle = theme.colors.lineStrong;
            ctx.lineWidth = 1.2;
            ctx.stroke();

            ctx.font = `600 14px ${theme.fonts.mono}`;
            ctx.fillStyle = theme.colors.muted;
            ctx.textAlign = 'center';
            ctx.fillText('#slot-comments 骨架占位中...', screenX + screenW / 2, slotY + 28);

            ctx.save();
            ctx.globalAlpha = pulse;
            drawRoundedRect(ctx, screenX + 34, slotY + 52, screenW - 68, 18, 5);
            ctx.fillStyle = theme.colors.paper3;
            ctx.fill();
            drawRoundedRect(ctx, screenX + 34, slotY + 80, screenW - 116, 18, 5);
            ctx.fillStyle = theme.colors.paper3;
            ctx.fill();
            ctx.restore();
        } else {
            const swapSpr = spring({
                frame: Math.max(0, frame - Math.round(12.2 * fps)),
                fps,
                config: { damping: 14, stiffness: 185, mass: 0.75 },
            });
            ctx.save();
            const sc = interpolate(swapSpr, [0, 1], [0.92, 1]);
            ctx.translate(screenX + screenW / 2, slotY + 68);
            ctx.scale(sc, sc);
            drawRoundedRect(ctx, -(screenW - 36) / 2, -68, screenW - 36, 136, 9);
            ctx.fillStyle = theme.colors.okSoft;
            ctx.fill();
            ctx.strokeStyle = theme.colors.ok;
            ctx.lineWidth = 2;
            ctx.stroke();

            ctx.font = `700 15px ${theme.fonts.sans}`;
            ctx.fillStyle = theme.colors.ok;
            ctx.textAlign = 'left';
            ctx.fillText('真实评论区（原位替换完成）', -(screenW - 36) / 2 + 14, -44);

            drawRoundedRect(ctx, -(screenW - 36) / 2 + 14, -24, screenW - 64, 34, 6);
            ctx.fillStyle = theme.colors.paper;
            ctx.fill();
            ctx.font = `600 14px ${theme.fonts.sans}`;
            ctx.fillStyle = theme.colors.ink;
            ctx.fillText('林小北：正文 35ms 秒出！', -(screenW - 36) / 2 + 24, -7);

            drawRoundedRect(ctx, -(screenW - 36) / 2 + 14, 18, screenW - 64, 34, 6);
            ctx.fillStyle = theme.colors.paper;
            ctx.fill();
            ctx.fillStyle = theme.colors.ink;
            ctx.fillText('阿哲：评论慢也不卡首屏阅读', -(screenW - 36) / 2 + 24, 35);
            ctx.restore();

            drawRippleBox(ctx, screenX + 18, slotY, screenW - 36, 136, 9, easeOut(sec, 12.2, 12.9), theme.colors.ok);
        }

        // 底部隐藏 <template> 抵达与销毁动画
        if (tplArrived) {
            const tplAlpha =
                easeOut(sec, 10.2, 10.6) * interpolate(sec, [12.35, 12.8], [1, 0], clamp);
            ctx.save();
            ctx.globalAlpha = tplAlpha;
            drawRoundedRect(ctx, screenX + 18, screenY + 306, screenW - 36, 58, 8);
            ctx.fillStyle = theme.colors.warnSoft;
            ctx.fill();
            ctx.strokeStyle = theme.colors.warn;
            ctx.lineWidth = 1.5;
            ctx.stroke();
            ctx.font = `700 14px ${theme.fonts.mono}`;
            ctx.fillStyle = theme.colors.warn;
            ctx.textAlign = 'center';
            ctx.fillText('<template id="tpl-comments">', screenX + screenW / 2, screenY + 325);
            ctx.font = `600 13px ${theme.fonts.sans}`;
            ctx.fillStyle = theme.colors.muted;
            ctx.fillText('惰性挂于尾部，等待脚本原位替换', screenX + screenW / 2, screenY + 348);
            ctx.restore();
        } else if (allDone) {
            drawRoundedRect(ctx, screenX + 18, screenY + 314, screenW - 36, 48, 8);
            ctx.fillStyle = theme.colors.accentSoft;
            ctx.fill();
            ctx.strokeStyle = withAlpha(theme.colors.accent, 0.7);
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.font = `700 14px ${theme.fonts.sans}`;
            ctx.fillStyle = theme.colors.accent;
            ctx.textAlign = 'center';
            ctx.fillText('<template> 已移除，选择性水合就绪', screenX + screenW / 2, screenY + 338);
        }
        ctx.restore();
    }

    // ================= 跨栏连续飞行数据包 & 原位替换弧线 =================
    const drawPacketFlight = (
        start: number,
        end: number,
        from: [number, number],
        ctrl: [number, number],
        to: [number, number],
        label: string,
        color: string,
    ) => {
        if (sec < start || sec > end) return;
        const t = easeInOut(sec, start, end);
        const alpha =
            interpolate(t, [0, 0.14], [0, 1], clamp) * interpolate(t, [0.86, 1], [1, 0], clamp);
        drawBezierTrail(ctx, from, ctrl, to, Math.max(0, t - 0.3), t, color, 0.7 * alpha, 3);
        const [fx, fy] = quadPoint(t, from, ctrl, to);
        drawFlyingCapsule(ctx, fx, fy, label, color, alpha, true);
    };

    // Chunk 1: Server -> Stream -> Browser
    drawPacketFlight(1.7, 2.75, [P1.x + P1.w - 30, 214], [408, 175], [P2.x + 120, 224], 'Chunk 1', theme.colors.accent);
    drawPacketFlight(3.15, 4.25, [P2.x + P2.w - 30, 236], [848, 185], [P3.x + 140, 250], 'HTML 首块', theme.colors.accent);

    // Chunk 2: Server -> Stream -> Browser tail template
    drawPacketFlight(7.85, 8.8, [P1.x + P1.w - 30, 324], [408, 355], [P2.x + 120, 414], 'Chunk 2', theme.colors.warn);
    drawPacketFlight(9.1, 10.25, [P2.x + P2.w - 30, 456], [848, 430], [P3.x + 160, 496], '<template>', theme.colors.warn);

    // 浏览器内部原位替换发光弧线（底部 template -> 中部 slot-comments）
    if (sec >= 11.2 && sec <= 12.45) {
        const t = easeInOut(sec, 11.2, 12.25);
        const a = interpolate(sec, [12.15, 12.45], [1, 0], clamp);
        const p0: [number, number] = [screenX + screenW - 44, screenY + 306];
        const p1: [number, number] = [screenX + screenW + 6, screenY + 250];
        const p2: [number, number] = [screenX + screenW - 44, screenY + 224];
        drawBezierTrail(ctx, p0, p1, p2, 0, t, theme.colors.purple, 0.9 * a, 3);
        const [ox, oy] = quadPoint(t, p0, p1, p2);
        drawPointerDot(ctx, ox, oy, theme.colors.purple, 5, a);
        drawFlyingCapsule(ctx, screenX + screenW / 2, interpolate(t, [0, 1], [screenY + 304, screenY + 224]), 'replaceWith()', theme.colors.purple, a, true);
    }

    drawStatusBar(ctx, note.text, note.color, sec, DURATION_SEC, allDone);
}

export const StreamingSsrFlow = () => {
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
