import { useLayoutEffect, useRef } from 'react';
import { AbsoluteFill, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from '@/theme';
import {
    DPR,
    H,
    W,
    clamp,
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
    softFillFor,
    withAlpha,
    type StepPill,
} from '@/lib/canvasKit';

const DURATION_SEC = 15;

const HEADER_PILLS: readonly StepPill[] = [
    { label: '1. Shadow 内部触发', from: 0, to: 2.5 },
    { label: '2. composed: false 被拦', from: 2.5, to: 6.4 },
    { label: '3. composed: true 穿透', from: 6.4, to: 10.2 },
    { label: '4. target 重定向与路径', from: 10.2, to: 15.2 },
];

function getStatusNote(sec: number): { text: string; color: string } {
    if (sec < 2.5) {
        return { text: '① 左栏反例：点击内部 <button>，默认 composed: false 的自定义事件向上冒泡', color: theme.colors.accent };
    }
    if (sec < 6.4) {
        return { text: '② 撞上 Shadow Boundary！事件当场被静默截断，外部 document.body 根本收不到', color: theme.colors.danger };
    }
    if (sec < 9.0) {
        return { text: '③ 右栏正例：配置 bubbles: true, composed: true，事件沿内部节点向上冒泡', color: theme.colors.accent };
    }
    if (sec < 10.6) {
        return { text: '④ 命中 composed: true 通行证，事件成功穿透 Shadow Boundary 进入外部 Light DOM', color: theme.colors.ok };
    }
    if (sec < 12.6) {
        return { text: '⑤ 触发 Event Retargeting：引擎把外部看到的 e.target 偷梁换柱为宿主 <user-card>', color: theme.colors.purple };
    }
    return { text: '⑥ 到达外部监听器：target 已重定向保护内部实现，需查真源调用 e.composedPath()[0]', color: theme.colors.ok };
}

function drawTreeBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    title: string,
    sub: string,
    opts: {
        highlight?: string | null;
        dim?: boolean;
        rippleP?: number;
        codeTitle?: boolean;
    } = {},
) {
    ctx.save();
    if (opts.dim) ctx.globalAlpha = 0.55;
    drawRoundedRect(ctx, x, y, w, h, 9);
    ctx.fillStyle = opts.highlight ? softFillFor(opts.highlight) : theme.colors.paper2;
    ctx.fill();
    ctx.strokeStyle = opts.highlight ?? theme.colors.lineStrong;
    ctx.lineWidth = opts.highlight ? 2 : 1.2;
    ctx.stroke();

    ctx.font = `700 17px ${opts.codeTitle ? theme.fonts.mono : theme.fonts.sans}`;
    ctx.fillStyle = opts.highlight ?? theme.colors.ink;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, x + w / 2, sub ? y + h / 2 - 10 : y + h / 2);

    if (sub) {
        ctx.font = `600 14px ${theme.fonts.sans}`;
        ctx.fillStyle = opts.highlight ? withAlpha(opts.highlight, 0.9) : theme.colors.muted;
        ctx.fillText(sub, x + w / 2, y + h / 2 + 12);
    }
    ctx.restore();

    if (opts.rippleP && opts.highlight) {
        drawRippleBox(ctx, x, y, w, h, 9, opts.rippleP, opts.highlight);
    }
}

function renderScene(ctx: CanvasRenderingContext2D, frame: number, fps: number) {
    const sec = frame / fps;
    const note = getStatusNote(sec);
    const allDone = sec >= 13.0;

    initPaperCanvas(ctx);
    drawStepHeader(ctx, HEADER_PILLS, sec, note.color);

    const leftPanel = { x: 40, y: 92, w: 584, h: 482 };
    const rightPanel = { x: 656, y: 92, w: 584, h: 482 };
    drawPaperPanel(ctx, leftPanel, '① 反例：composed: false（边界截断）', sec >= 3.1 && sec < 6.4 ? theme.colors.danger : undefined);
    drawPaperPanel(ctx, rightPanel, '② 正例：composed: true（穿透并重定向）', sec >= 9.0 ? theme.colors.ok : undefined);

    const drawSide = (box: { x: number; y: number; w: number; h: number }, isGood: boolean) => {
        const cx = box.x + box.w / 2;
        const innerX = box.x + 28;
        const innerW = box.w - 56;

        // 外部 Light DOM 区域框
        drawRoundedRect(ctx, innerX, 162, innerW, 174, 10);
        ctx.fillStyle = withAlpha(theme.colors.paper2, 0.4);
        ctx.fill();
        ctx.strokeStyle = theme.colors.line;
        ctx.lineWidth = 1.1;
        ctx.stroke();

        ctx.font = `600 14px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.muted;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('外部 Light DOM', innerX + 14, 178);

        // Shadow Boundary 边界墙
        const boundY = 348;
        const leftHit = !isGood && sec >= 3.0;
        const rightCross = isGood && sec >= 9.2;
        const boundColor = leftHit
            ? theme.colors.danger
            : rightCross
              ? theme.colors.ok
              : theme.colors.purple;

        ctx.save();
        ctx.setLineDash(leftHit || rightCross ? [] : [8, 6]);
        drawRoundedRect(ctx, innerX, boundY, innerW, 34, 8);
        ctx.fillStyle = softFillFor(boundColor);
        ctx.fill();
        ctx.strokeStyle = boundColor;
        ctx.lineWidth = leftHit || rightCross ? 2.2 : 1.6;
        ctx.stroke();
        ctx.restore();

        ctx.font = `700 15px ${theme.fonts.sans}`;
        ctx.fillStyle = boundColor;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const boundText = leftHit
            ? 'Shadow Boundary：composed 为 false，当场静默截断'
            : rightCross
              ? 'Shadow Boundary：composed 为 true，允许穿透'
              : 'Shadow Boundary（内核隔离边界）';
        ctx.fillText(boundText, cx, boundY + 17);

        if (leftHit) {
            drawRippleBox(ctx, innerX, boundY, innerW, 34, 8, easeOut(sec, 3.0, 3.65), theme.colors.danger);
        }
        if (rightCross) {
            drawRippleBox(ctx, innerX, boundY, innerW, 34, 8, easeOut(sec, 9.2, 9.85), theme.colors.ok);
        }

        // 内部 Shadow Tree 区域框
        drawRoundedRect(ctx, innerX, 394, innerW, 162, 10);
        ctx.fillStyle = withAlpha(theme.colors.purpleSoft, 0.55);
        ctx.fill();
        ctx.strokeStyle = withAlpha(theme.colors.purple, 0.55);
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.font = `600 14px ${theme.fonts.sans}`;
        ctx.fillStyle = theme.colors.purple;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('内部 Shadow Tree', innerX + 14, 410);

        const nodeX = innerX + 24;
        const nodeW = innerW - 48;

        // 4 个层级节点坐标
        const yBody = 194;
        const yHost = 266;
        const yAct = 426;
        const yBtn = 492;
        const nh = 54;

        // 静态引导细线
        const drawLinkLine = (y1: number, y2: number, progress: number, color: string) => {
            ctx.beginPath();
            ctx.moveTo(cx, y1);
            ctx.lineTo(cx, y2);
            ctx.strokeStyle = withAlpha(theme.colors.lineStrong, 0.55);
            ctx.lineWidth = 1.6;
            ctx.stroke();

            if (progress > 0) {
                const curY = interpolate(progress, [0, 1], [y1, y2]);
                ctx.beginPath();
                ctx.moveTo(cx, y1);
                ctx.lineTo(cx, curY);
                ctx.strokeStyle = color;
                ctx.lineWidth = 2.8;
                ctx.stroke();
                if (progress < 1) {
                    drawPointerDot(ctx, cx, curY, color, 4.5, 1);
                }
            }
        };

        if (!isGood) {
            const p1 = easeInOut(sec, 1.1, 1.85); // btn -> actions
            const p2 = easeInOut(sec, 2.25, 3.0); // actions -> boundary
            drawLinkLine(yBtn, yAct + nh, p1, theme.colors.accent);
            drawLinkLine(yAct, boundY + 34, p2, theme.colors.danger);
            drawLinkLine(boundY, yHost + nh, 0, theme.colors.line);
            drawLinkLine(yHost, yBody + nh, 0, theme.colors.line);

            drawTreeBox(ctx, nodeX, yBody, nodeW, nh, 'document.body', leftHit ? '外部监听器无任何触发' : '外部事件监听器', {
                dim: leftHit,
                codeTitle: true,
            });
            drawTreeBox(ctx, nodeX, yHost, nodeW, nh, '<user-card>', '宿主元素', {
                dim: leftHit,
                codeTitle: true,
            });
            drawTreeBox(ctx, nodeX, yAct, nodeW, nh, '<div class="actions">', sec >= 1.8 ? '内部冒泡途经，target = <button>' : '内部父容器', {
                highlight: sec >= 1.8 && sec < 3.4 ? theme.colors.accent : null,
                rippleP: easeOut(sec, 1.8, 2.35),
                codeTitle: true,
            });
            drawTreeBox(ctx, nodeX, yBtn, nodeW, nh, '<button> 派发 CustomEvent', 'bubbles: true, composed: false', {
                highlight: sec >= 0.4 && sec < 2.2 ? theme.colors.accent : null,
                rippleP: easeOut(sec, 0.4, 1.0),
                codeTitle: true,
            });

            // 冒泡飞行胶囊（带撞墙回弹淡出）
            if (sec >= 0.9 && sec <= 4.0) {
                let fy = yBtn + 12;
                let alpha = 1;
                if (sec < 1.9) {
                    fy = interpolate(easeInOut(sec, 0.9, 1.9), [0, 1], [yBtn + 10, yAct + 27]);
                } else if (sec < 3.0) {
                    fy = interpolate(easeInOut(sec, 2.15, 3.0), [0, 1], [yAct + 27, boundY + 38]);
                } else {
                    const recoil = easeOut(sec, 3.0, 3.6);
                    fy = boundY + 38 + recoil * 22;
                    alpha = interpolate(sec, [3.25, 3.95], [1, 0], clamp);
                }
                const col = sec >= 3.0 ? theme.colors.danger : theme.colors.accent;
                drawFlyingCapsule(ctx, cx + 128, fy, sec >= 3.0 ? 'X 被边界拦截' : 'target: <button>', col, alpha, sec < 3.0);
            }
        } else {
            const p1 = easeInOut(sec, 7.2, 8.0); // btn -> actions
            const p2 = easeInOut(sec, 8.35, 9.2); // actions -> boundary
            const p3 = easeInOut(sec, 9.2, 10.2); // boundary -> host
            const p4 = easeInOut(sec, 11.2, 12.15); // host -> body
            drawLinkLine(yBtn, yAct + nh, p1, theme.colors.accent);
            drawLinkLine(yAct, boundY + 34, p2, theme.colors.ok);
            drawLinkLine(boundY, yHost + nh, p3, theme.colors.ok);
            drawLinkLine(yHost, yBody + nh, p4, theme.colors.purple);

            const bodyHit = sec >= 12.15;
            const hostHit = sec >= 10.2;

            drawTreeBox(ctx, nodeX, yBody, nodeW, nh, 'document.body', bodyHit ? '收到事件！e.target = <user-card>' : '外部事件监听器', {
                highlight: bodyHit ? theme.colors.ok : null,
                rippleP: easeOut(sec, 12.15, 12.8),
                codeTitle: true,
            });
            drawTreeBox(
                ctx,
                nodeX,
                yHost,
                nodeW,
                nh,
                '<user-card>',
                hostHit ? 'Retargeting：改写 target 为宿主自身' : '宿主元素',
                {
                    highlight: hostHit ? theme.colors.purple : null,
                    rippleP: easeOut(sec, 10.2, 10.9),
                    codeTitle: true,
                },
            );
            drawTreeBox(ctx, nodeX, yAct, nodeW, nh, '<div class="actions">', sec >= 8.0 ? '内部冒泡，target = <button>' : '内部父容器', {
                highlight: sec >= 8.0 && sec < 9.5 ? theme.colors.accent : null,
                rippleP: easeOut(sec, 8.0, 8.55),
                codeTitle: true,
            });
            drawTreeBox(ctx, nodeX, yBtn, nodeW, nh, '<button> 派发 CustomEvent', 'bubbles: true, composed: true', {
                highlight: sec >= 6.5 && sec < 8.4 ? theme.colors.accent : null,
                rippleP: easeOut(sec, 6.5, 7.15),
                codeTitle: true,
            });

            // 连续穿透并在宿主处完成重定向后再起飞（不在节点文字上方悬停遮挡）
            if (sec >= 7.0 && sec <= 10.35) {
                const fy =
                    sec < 8.0
                        ? interpolate(easeInOut(sec, 7.0, 8.0), [0, 1], [yBtn + 10, yAct + 27])
                        : interpolate(easeInOut(sec, 8.35, 10.2), [0, 1], [yAct + 27, yHost + 44]);
                const alpha =
                    interpolate(sec, [7.0, 7.25], [0, 1], clamp) *
                    interpolate(sec, [10.0, 10.32], [1, 0], clamp);
                drawFlyingCapsule(ctx, cx + 132, fy, 'target: <button>', theme.colors.accent, alpha, true);
            } else if (sec >= 11.15 && sec <= 12.6) {
                const fy = interpolate(easeInOut(sec, 11.15, 12.15), [0, 1], [yHost + 8, yBody + 32]);
                const alpha =
                    interpolate(sec, [11.15, 11.35], [0, 1], clamp) *
                    interpolate(sec, [12.15, 12.55], [1, 0], clamp);
                drawFlyingCapsule(ctx, cx + 132, fy, 'target: <user-card>', theme.colors.purple, alpha, true);
            }

            // 尾段弹出 composedPath() 提示徽章
            if (sec >= 12.3) {
                const spr = spring({
                    frame: Math.max(0, frame - Math.round(12.3 * fps)),
                    fps,
                    config: { damping: 14, stiffness: 180, mass: 0.75 },
                });
                const bw = 248;
                const bh = 28;
                const bx = nodeX + nodeW - bw;
                const by = 166;
                ctx.save();
                ctx.globalAlpha = interpolate(spr, [0, 0.5], [0, 1], clamp);
                ctx.translate(bx + bw / 2, by + bh / 2);
                const sc = interpolate(spr, [0, 1], [0.82, 1]);
                ctx.scale(sc, sc);
                drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 7);
                ctx.fillStyle = theme.colors.purple;
                ctx.fill();
                ctx.font = `700 13px ${theme.fonts.mono}`;
                ctx.fillStyle = theme.colors.paper;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('composedPath()[0] => <button>', 0, 0);
                ctx.restore();
            }
        }
    };

    drawSide(leftPanel, false);
    drawSide(rightPanel, true);

    drawStatusBar(ctx, note.text, note.color, sec, DURATION_SEC, allDone);
}

export const ShadowDomEvents = () => {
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
