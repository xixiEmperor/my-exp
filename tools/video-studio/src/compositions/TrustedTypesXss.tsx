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

const DURATION_SEC = 15;

const HEADER_PILLS: readonly StepPill[] = [
    { label: '1. 恶意字符串入场', from: 0, to: 2.2 },
    { label: '2. 直写 Sink 当场拦截', from: 2.2, to: 6.2 },
    { label: '3. Policy 清洗签发', from: 6.2, to: 10.6 },
    { label: '4. 验票放行安全挂载', from: 10.6, to: 15.2 },
];

function getStatusNote(sec: number): { text: string; color: string } {
    if (sec < 2.2) {
        return { text: '① 不可信外部字符串含 <img onerror=...> 载荷，尝试分别走直写与受审 Policy 两条路径', color: theme.colors.warn };
    }
    if (sec < 6.2) {
        return { text: '② 左栏反例：el.innerHTML = rawStr 撞上 CSP Trusted Types 门禁，当场抛 TypeError 拒写', color: theme.colors.danger };
    }
    if (sec < 9.2) {
        return { text: '③ 右栏正例：输入统一收口到 createPolicy，由 DOMPurify.sanitize() 剥离恶意脚本载荷', color: theme.colors.purple };
    }
    if (sec < 11.4) {
        return { text: '④ 清洗完成后，工厂为安全 HTML 片段盖章签发不可伪造的 TrustedHTML 凭证对象', color: theme.colors.ok };
    }
    return { text: '⑤ 引擎门禁验票通过并安全渲染 DOM！全站 XSS 审计范围从十万行收窄至唯一 Policy 工厂', color: theme.colors.ok };
}

function renderScene(ctx: CanvasRenderingContext2D, frame: number, fps: number) {
    const sec = frame / fps;
    const note = getStatusNote(sec);
    const allDone = sec >= 12.8;

    initPaperCanvas(ctx);
    drawStepHeader(ctx, HEADER_PILLS, sec, note.color);

    // 顶部不可信输入条（完整纸张风）
    const inBox = { x: 40, y: 92, w: W - 80, h: 56 };
    drawRoundedRect(ctx, inBox.x, inBox.y, inBox.w, inBox.h, 11);
    ctx.fillStyle = theme.colors.warnSoft;
    ctx.fill();
    ctx.strokeStyle = theme.colors.warn;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `700 17px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.warn;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('外部不可信输入', inBox.x + 20, inBox.y + 28);

    drawRoundedRect(ctx, inBox.x + 168, inBox.y + 10, inBox.w - 188, 36, 8);
    ctx.fillStyle = theme.colors.paper;
    ctx.fill();
    ctx.strokeStyle = withAlpha(theme.colors.warn, 0.55);
    ctx.lineWidth = 1.1;
    ctx.stroke();

    ctx.font = `700 16px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.danger;
    ctx.textAlign = 'center';
    ctx.fillText('<img src="x" onerror="alert(1)" /><p>正常正文</p>', inBox.x + 168 + (inBox.w - 188) / 2, inBox.y + 28);

    // 左右两栏
    const lp = { x: 40, y: 170, w: 584, h: 404 };
    const rp = { x: 656, y: 170, w: 584, h: 404 };

    const leftBlocked = sec >= 3.4;
    const rightPassed = sec >= 11.4;

    drawPaperPanel(ctx, lp, '① 反例：直接赋值 el.innerHTML = rawStr', leftBlocked ? theme.colors.danger : undefined);
    drawPaperPanel(ctx, rp, '② 正例：经受审 Policy 清洗后写入', rightPassed ? theme.colors.ok : undefined);

    // ================= 左栏流程：直写 Sink -> 引擎门禁拦截 =================
    const lcx = lp.x + lp.w / 2;
    const bxL = lp.x + 36;
    const bwL = lp.w - 72;

    const l1Hit = sec >= 1.5;
    const l2Hit = sec >= 3.4;

    // 卡片 1：直接赋值
    drawRoundedRect(ctx, bxL, 246, bwL, 74, 9);
    ctx.fillStyle = l1Hit ? theme.colors.warnSoft : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = l1Hit ? theme.colors.warn : theme.colors.lineStrong;
    ctx.lineWidth = l1Hit ? 1.8 : 1.2;
    ctx.stroke();
    ctx.font = `700 17px ${theme.fonts.sans}`;
    ctx.fillStyle = l1Hit ? theme.colors.warn : theme.colors.ink;
    ctx.textAlign = 'center';
    ctx.fillText('业务代码 / 第三方依赖直接赋值', lcx, 270);
    ctx.font = `700 16px ${theme.fonts.mono}`;
    ctx.fillStyle = theme.colors.codeInk;
    ctx.fillText('el.innerHTML = rawStr  // 普通 string', lcx, 298);
    if (l1Hit) {
        drawRippleBox(ctx, bxL, 246, bwL, 74, 9, easeOut(sec, 1.5, 2.05), theme.colors.warn);
    }

    // 卡片 2：CSP 引擎门禁
    drawRoundedRect(ctx, bxL, 356, bwL, 84, 9);
    ctx.fillStyle = l2Hit ? softFillFor(theme.colors.danger) : theme.colors.purpleSoft;
    ctx.fill();
    ctx.strokeStyle = l2Hit ? theme.colors.danger : theme.colors.purple;
    ctx.lineWidth = l2Hit ? 2.2 : 1.4;
    ctx.stroke();
    ctx.font = `700 17px ${theme.fonts.sans}`;
    ctx.fillStyle = l2Hit ? theme.colors.danger : theme.colors.purple;
    ctx.fillText('CSP Trusted Types 引擎门禁', lcx, 384);
    ctx.font = `700 15px ${theme.fonts.mono}`;
    ctx.fillText(
        l2Hit ? "TypeError: Requires 'TrustedHTML'" : "require-trusted-types-for 'script'",
        lcx,
        414,
    );
    if (l2Hit) {
        drawRippleBox(ctx, bxL, 356, bwL, 84, 9, easeOut(sec, 3.4, 4.1), theme.colors.danger);
    }

    // 卡片 3：DOM 保持未写入
    drawRoundedRect(ctx, bxL, 474, bwL, 76, 9);
    ctx.fillStyle = theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = l2Hit ? withAlpha(theme.colors.danger, 0.7) : theme.colors.line;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.font = `700 16px ${theme.fonts.sans}`;
    ctx.fillStyle = l2Hit ? theme.colors.danger : theme.colors.muted;
    ctx.fillText(l2Hit ? 'DOM 拒写，恶意 onerror 零执行' : 'DOM Sink 写入终点', lcx, 500);
    ctx.font = `600 14px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.muted;
    ctx.fillText(l2Hit ? 'DevTools Issues 面板精准上报违规调用栈' : 'innerHTML / script.src / eval', lcx, 528);

    // 左栏连线与飞行胶囊
    const drawVArrow = (x: number, y1: number, y2: number, progress: number, color: string, dashed = false) => {
        ctx.save();
        if (dashed) ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(x, y1);
        ctx.lineTo(x, y2);
        ctx.strokeStyle = withAlpha(theme.colors.lineStrong, 0.5);
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();

        if (progress > 0) {
            const cy = interpolate(progress, [0, 1], [y1, y2]);
            ctx.beginPath();
            ctx.moveTo(x, y1);
            ctx.lineTo(x, cy);
            ctx.strokeStyle = color;
            ctx.lineWidth = 2.6;
            ctx.stroke();
            if (progress < 1) drawPointerDot(ctx, x, cy, color, 4.2, 1);
        }
    };

    drawVArrow(lcx, 320, 356, easeInOut(sec, 2.35, 3.35), theme.colors.danger);
    drawVArrow(lcx, 440, 474, l2Hit ? easeOut(sec, 3.6, 4.1) : 0, theme.colors.danger, true);

    // 顶部到左栏飞行胶囊
    if (sec >= 0.65 && sec <= 4.6) {
        if (sec < 1.55) {
            const t = easeInOut(sec, 0.65, 1.55);
            const p0: [number, number] = [440, 148];
            const p1: [number, number] = [330, 175];
            const p2: [number, number] = [lcx, 248];
            drawBezierTrail(ctx, p0, p1, p2, Math.max(0, t - 0.3), t, theme.colors.warn, 0.7, 2.8);
            const [fx, fy] = quadPoint(t, p0, p1, p2);
            drawFlyingCapsule(ctx, fx, fy, 'raw string', theme.colors.warn, 1, true);
        } else if (sec >= 2.35) {
            let fy = 320;
            let alpha = 1;
            if (sec < 3.4) {
                fy = interpolate(easeInOut(sec, 2.35, 3.4), [0, 1], [312, 366]);
            } else {
                fy = 366 - easeOut(sec, 3.4, 4.0) * 18;
                alpha = interpolate(sec, [3.8, 4.5], [1, 0], clamp);
            }
            drawFlyingCapsule(
                ctx,
                lcx + 148,
                fy,
                sec >= 3.4 ? '拒绝写入!' : 'raw string',
                sec >= 3.4 ? theme.colors.danger : theme.colors.warn,
                alpha,
                sec < 3.4,
            );
        }
    }

    // ================= 右栏流程：Policy 清洗 -> TrustedHTML -> 安全 DOM =================
    const rcx = rp.x + rp.w / 2;
    const bxR = rp.x + 36;
    const bwR = rp.w - 72;

    const r1Hit = sec >= 7.1;
    const rSanitizeP = easeInOut(sec, 7.6, 8.9);
    const r2Hit = sec >= 9.6;
    const r3Hit = sec >= 11.4;

    // 卡片 1：Policy 清洗工厂
    drawRoundedRect(ctx, bxR, 240, bwR, 94, 9);
    ctx.fillStyle = r1Hit ? theme.colors.purpleSoft : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = r1Hit ? theme.colors.purple : theme.colors.lineStrong;
    ctx.lineWidth = r1Hit ? 2 : 1.2;
    ctx.stroke();

    ctx.font = `700 16px ${theme.fonts.mono}`;
    ctx.fillStyle = r1Hit ? theme.colors.purple : theme.colors.ink;
    ctx.textAlign = 'center';
    ctx.fillText("createPolicy('dompurify')", rcx, 264);

    // 清洗进度演示行：左半恶意标签随进度淡出并划删除线，右半安全正文变墨绿
    const badAlpha = interpolate(rSanitizeP, [0, 0.75], [1, 0.25], clamp);
    ctx.font = `700 15px ${theme.fonts.mono}`;
    const badText = '<img onerror=alert(1)>';
    const goodText = '<p>正常正文</p>';
    const badW = ctx.measureText(badText).width;
    const goodW = ctx.measureText(goodText).width;
    const totalW = badW + goodW + 8;
    const startX = rcx - totalW / 2;

    ctx.save();
    ctx.globalAlpha = r1Hit ? badAlpha : 0.45;
    ctx.fillStyle = theme.colors.danger;
    ctx.textAlign = 'left';
    ctx.fillText(badText, startX, 294);
    if (rSanitizeP > 0.05) {
        ctx.beginPath();
        ctx.moveTo(startX, 294);
        ctx.lineTo(startX + badW * rSanitizeP, 294);
        ctx.strokeStyle = theme.colors.danger;
        ctx.lineWidth = 2.2;
        ctx.stroke();
    }
    ctx.restore();

    ctx.fillStyle = rSanitizeP > 0.6 ? theme.colors.ok : theme.colors.codeInk;
    ctx.textAlign = 'left';
    ctx.fillText(goodText, startX + badW + 8, 294);

    ctx.font = `600 14px ${theme.fonts.sans}`;
    ctx.fillStyle = rSanitizeP >= 0.9 ? theme.colors.ok : theme.colors.muted;
    ctx.textAlign = 'center';
    ctx.fillText(
        rSanitizeP >= 0.9 ? 'DOMPurify 已彻底剥离危险属性与脚本标签' : '集中清洗不可信 HTML 字符串',
        rcx,
        318,
    );

    // 卡片 2：TrustedHTML 凭证
    drawRoundedRect(ctx, bxR, 364, bwR, 74, 9);
    ctx.fillStyle = r2Hit ? theme.colors.okSoft : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = r2Hit ? theme.colors.ok : theme.colors.lineStrong;
    ctx.lineWidth = r2Hit ? 2 : 1.2;
    ctx.stroke();
    ctx.font = `700 17px ${theme.fonts.sans}`;
    ctx.fillStyle = r2Hit ? theme.colors.ok : theme.colors.muted;
    ctx.fillText(r2Hit ? '签发 TrustedHTML 合法对象凭证' : '等待生成 TrustedHTML 对象', rcx, 388);
    ctx.font = `700 15px ${theme.fonts.mono}`;
    ctx.fillStyle = r2Hit ? theme.colors.codeInk : theme.colors.muted2;
    ctx.fillText(r2Hit ? "TrustedHTML { '<p>正常正文</p>' }" : '普通字符串无法伪造该类型', rcx, 416);
    if (r2Hit) {
        drawRippleBox(ctx, bxR, 364, bwR, 74, 9, easeOut(sec, 9.6, 10.2), theme.colors.ok);
    }

    // 卡片 3：验票放行并安全挂载
    const endSpr = r3Hit
        ? spring({
              frame: Math.max(0, frame - Math.round(11.4 * fps)),
              fps,
              config: { damping: 14, stiffness: 185, mass: 0.75 },
          })
        : 0;
    const endScale = r3Hit ? interpolate(endSpr, [0, 1], [0.96, 1]) : 1;

    ctx.save();
    ctx.translate(rcx, 512);
    ctx.scale(endScale, endScale);
    drawRoundedRect(ctx, -bwR / 2, -40, bwR, 80, 9);
    ctx.fillStyle = r3Hit ? theme.colors.okSoft : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = r3Hit ? theme.colors.ok : theme.colors.lineStrong;
    ctx.lineWidth = r3Hit ? 2.2 : 1.2;
    ctx.stroke();
    ctx.font = `700 17px ${theme.fonts.sans}`;
    ctx.fillStyle = r3Hit ? theme.colors.ok : theme.colors.muted;
    ctx.fillText(r3Hit ? '引擎门禁验票通过，安全挂载 DOM' : 'el.innerHTML 引擎门禁', 0, -14);
    ctx.font = `600 15px ${theme.fonts.sans}`;
    ctx.fillStyle = r3Hit ? theme.colors.ink : theme.colors.muted2;
    ctx.fillText(r3Hit ? '页面正常渲染 <p>正常正文</p>，零 XSS 注入风险' : '仅接收受审 Policy 签发凭证', 0, 16);
    ctx.restore();
    if (r3Hit) {
        drawRippleBox(ctx, bxR, 472, bwR, 80, 9, easeOut(sec, 11.4, 12.1), theme.colors.ok);
    }

    drawVArrow(rcx, 334, 364, easeInOut(sec, 9.0, 9.6), theme.colors.ok);
    drawVArrow(rcx, 438, 472, easeInOut(sec, 10.55, 11.4), theme.colors.ok);

    // 顶部到右栏飞行胶囊
    if (sec >= 6.2 && sec <= 7.25) {
        const t = easeInOut(sec, 6.2, 7.15);
        const p0: [number, number] = [840, 148];
        const p1: [number, number] = [940, 175];
        const p2: [number, number] = [rcx, 244];
        const a = interpolate(t, [0.85, 1], [1, 0], clamp);
        drawBezierTrail(ctx, p0, p1, p2, Math.max(0, t - 0.3), t, theme.colors.purple, 0.7 * a, 2.8);
        const [fx, fy] = quadPoint(t, p0, p1, p2);
        drawFlyingCapsule(ctx, fx, fy, 'raw string', theme.colors.purple, a, true);
    }

    // TrustedHTML 凭证向下通关胶囊
    if (sec >= 10.45 && sec <= 11.6) {
        const t = easeInOut(sec, 10.45, 11.45);
        const fy = interpolate(t, [0, 1], [412, 482]);
        const a = interpolate(t, [0, 0.15], [0, 1], clamp) * interpolate(t, [0.85, 1], [1, 0], clamp);
        drawFlyingCapsule(ctx, rcx + 150, fy, 'TrustedHTML', theme.colors.ok, a, true);
    }

    drawStatusBar(ctx, note.text, note.color, sec, DURATION_SEC, allDone);
}

export const TrustedTypesXss = () => {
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
