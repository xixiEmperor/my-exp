import { Easing, interpolate } from 'remotion';
import { theme } from '@/theme';

export const W = theme.canvas.width;
export const H = theme.canvas.height;
export const DPR = 2;

export const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

export function easeInOut(sec: number, start: number, end: number): number {
    return interpolate(sec, [start, end], [0, 1], {
        ...clamp,
        easing: Easing.inOut(Easing.cubic),
    });
}

export function easeOut(sec: number, start: number, end: number): number {
    return interpolate(sec, [start, end], [0, 1], {
        ...clamp,
        easing: Easing.out(Easing.cubic),
    });
}

export function quadPoint(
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

export function drawRoundedRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
) {
    const radius = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + w, y, x + w, y + h, radius);
    ctx.arcTo(x + w, y + h, x, y + h, radius);
    ctx.arcTo(x, y + h, x, y, radius);
    ctx.arcTo(x, y, x + w, y, radius);
    ctx.closePath();
}

export function withAlpha(hex: string, alpha: number): string {
    const clean = hex.replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function softFillFor(color: string): string {
    if (color === theme.colors.purple) return theme.colors.purpleSoft;
    if (color === theme.colors.ok) return theme.colors.okSoft;
    if (color === theme.colors.warn) return theme.colors.warnSoft;
    if (color === theme.colors.danger) return withAlpha(theme.colors.danger, 0.12);
    return theme.colors.accentSoft;
}

export function initPaperCanvas(ctx: CanvasRenderingContext2D) {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = theme.colors.canvas;
    ctx.fillRect(0, 0, W, H);
}

export interface StepPill {
    label: string;
    from: number;
    to: number;
}

export function drawStepHeader(
    ctx: CanvasRenderingContext2D,
    pills: readonly StepPill[],
    sec: number,
    activeColor: string,
) {
    const stepBarX = 40;
    const stepBarW = W - 80;
    const stepY = 26;
    const stepH = 44;
    const connectorW = 28;
    const pillW = (stepBarW - connectorW * (pills.length - 1)) / pills.length;

    pills.forEach((pill, i) => {
        const active = sec >= pill.from && sec < pill.to;
        const passed = sec >= pill.to;
        const px = stepBarX + i * (pillW + connectorW);

        if (i < pills.length - 1) {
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
        ctx.fillStyle = active ? softFillFor(activeColor) : theme.colors.paper;
        ctx.fill();
        ctx.lineWidth = active ? 1.6 : 1.1;
        ctx.strokeStyle = active
            ? activeColor
            : passed
              ? theme.colors.lineStrong
              : theme.colors.line;
        ctx.stroke();

        ctx.font = `${active ? 800 : 700} 16px ${theme.fonts.sans}`;
        ctx.fillStyle = active
            ? activeColor
            : passed
              ? theme.colors.ink
              : theme.colors.muted;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(pill.label, px + pillW / 2, stepY + stepH / 2);
    });
}

export function drawPaperPanel(
    ctx: CanvasRenderingContext2D,
    box: { x: number; y: number; w: number; h: number },
    title: string,
    accentColor?: string,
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
    ctx.strokeStyle = accentColor ? withAlpha(accentColor, 0.5) : theme.colors.line;
    ctx.stroke();

    ctx.fillStyle = accentColor ?? theme.colors.ink;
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

export function drawStatusBar(
    ctx: CanvasRenderingContext2D,
    text: string,
    color: string,
    sec: number,
    durationSec: number,
    allDone: boolean,
) {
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

    const progressW = barW * Math.min(1, sec / durationSec);
    ctx.save();
    drawRoundedRect(ctx, barX, barY, barW, barH, 11);
    ctx.clip();
    ctx.fillStyle = withAlpha(color, 0.78);
    ctx.fillRect(barX, barY + barH - 2.5, progressW, 2.5);
    ctx.restore();

    ctx.beginPath();
    ctx.arc(barX + 24, barY + barH / 2, 5, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();

    ctx.font = `600 18px ${theme.fonts.sans}`;
    ctx.fillStyle = theme.colors.ink;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, barX + 40, barY + barH / 2);
}

export function drawBezierTrail(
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
    if (tEnd <= tStart) return;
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

export function drawPointerDot(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    color: string,
    radius: number,
    alpha = 1,
) {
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

export function drawFlyingCapsule(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    label: string,
    color: string,
    alpha: number,
    isMono = true,
) {
    if (alpha <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = `700 16px ${isMono ? theme.fonts.mono : theme.fonts.sans}`;
    const pw = ctx.measureText(label).width + 26;
    const ph = 34;
    ctx.shadowColor = 'rgba(25, 22, 18, 0.14)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    drawRoundedRect(ctx, x - pw / 2, y - ph / 2, pw, ph, 17);
    ctx.fillStyle = theme.colors.paper;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x, y);
    ctx.restore();
}

export function drawRippleBox(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number,
    progress: number,
    color: string,
) {
    if (progress <= 0 || progress >= 1) return;
    drawRoundedRect(
        ctx,
        x - progress * 10,
        y - progress * 8,
        w + progress * 20,
        h + progress * 16,
        r + progress * 4,
    );
    ctx.strokeStyle = withAlpha(color, (1 - progress) * 0.72);
    ctx.lineWidth = 2;
    ctx.stroke();
}
