import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from 'remotion';
import { theme } from '@/theme';

const clamp = { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' } as const;

function easeProgress(sec: number, start: number, end: number): number {
    return interpolate(sec, [start, end], [0, 1], {
        ...clamp,
        easing: Easing.inOut(Easing.cubic),
    });
}

function easeOutProgress(sec: number, start: number, end: number): number {
    return interpolate(sec, [start, end], [0, 1], {
        ...clamp,
        easing: Easing.out(Easing.cubic),
    });
}

function quadBezier(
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

// 面板几何坐标（1280x720 绝对布局，保证跨栏飞卡和贝塞尔连线像素级对齐）
const P1 = { x: 40, y: 102, w: 368, h: 468 };
const P2 = { x: 432, y: 102, w: 344, h: 468 };
const P3 = { x: 800, y: 102, w: 440, h: 468 };

// 源码行 Y 坐标（5 行）
const LINE_Y = [194, 258, 322, 386, 450] as const;

// 开放元素栈槽位（自底向上：0=html, 1=body, 2=p）
const STACK_X = P2.x + 28;
const STACK_W = P2.w - 56;
const STACK_H = 56;
const SLOT_Y = [466, 394, 322] as const;

// DOM 树节点绝对坐标
const DOM_NODES = {
    document: { label: 'Document', x: P3.x + 30, y: 186, w: 146, h: 44 },
    html: { label: 'html', x: P3.x + 76, y: 258, w: 114, h: 44 },
    body: { label: 'body', x: P3.x + 122, y: 330, w: 114, h: 44 },
    p: { label: 'p', x: P3.x + 168, y: 402, w: 96, h: 44 },
    text: { label: '#text "Hi"', x: P3.x + 214, y: 474, w: 162, h: 44 },
} as const;

interface FlightSpec {
    label: string;
    color: string;
    start: number;
    end: number;
    from: [number, number];
    ctrl: [number, number];
    to: [number, number];
}

// 跨栏飞行 Token 轨迹定义
const FLIGHTS: FlightSpec[] = [
    // 1. StartTag <html> 飞入栈槽 0
    {
        label: '<html>',
        color: theme.colors.accent,
        start: 0.55,
        end: 1.2,
        from: [228, LINE_Y[0] + 22],
        ctrl: [430, 148],
        to: [STACK_X + STACK_W / 2, SLOT_Y[0] + 10],
    },
    // 2. StartTag <body> 飞入栈槽 1
    {
        label: '<body>',
        color: theme.colors.accent,
        start: 3.45,
        end: 4.15,
        from: [252, LINE_Y[1] + 22],
        ctrl: [445, 200],
        to: [STACK_X + STACK_W / 2, SLOT_Y[1] + 10],
    },
    // 3. StartTag <p> 飞入栈槽 2
    {
        label: '<p>',
        color: theme.colors.accent,
        start: 6.85,
        end: 7.55,
        from: [222, LINE_Y[2] + 22],
        ctrl: [435, 210],
        to: [STACK_X + STACK_W / 2, SLOT_Y[2] + 10],
    },
    // 4a. Text "Hi" 从源码飞向栈顶 <p> 查询挂载父节点
    {
        label: '"Hi"',
        color: theme.colors.warn,
        start: 10.25,
        end: 10.75,
        from: [256, LINE_Y[2] + 22],
        ctrl: [430, 260],
        to: [STACK_X + STACK_W / 2, SLOT_Y[2] + 26],
    },
    // 4b. Text "Hi" 不入栈，经由栈顶 <p> 直接飞向 DOM p 节点
    {
        label: '#text "Hi"',
        color: theme.colors.warn,
        start: 10.75,
        end: 11.35,
        from: [STACK_X + STACK_W / 2, SLOT_Y[2] + 26],
        ctrl: [810, 310],
        to: [DOM_NODES.p.x + 48, DOM_NODES.p.y + 22],
    },
    // 5. EndTag </p> 飞向栈顶 <p> 触发出栈
    {
        label: '</p>',
        color: theme.colors.purple,
        start: 13.0,
        end: 13.55,
        from: [302, LINE_Y[2] + 22],
        ctrl: [460, 240],
        to: [STACK_X + STACK_W / 2, SLOT_Y[2] + 28],
    },
    // 6. EndTag </body> 飞向栈顶 <body> 触发出栈
    {
        label: '</body>',
        color: theme.colors.purple,
        start: 15.05,
        end: 15.5,
        from: [262, LINE_Y[3] + 22],
        ctrl: [450, 310],
        to: [STACK_X + STACK_W / 2, SLOT_Y[1] + 28],
    },
    // 7. EndTag </html> 飞向栈顶 <html> 触发出栈
    {
        label: '</html>',
        color: theme.colors.purple,
        start: 16.05,
        end: 16.45,
        from: [240, LINE_Y[4] + 22],
        ctrl: [445, 385],
        to: [STACK_X + STACK_W / 2, SLOT_Y[0] + 28],
    },
];

interface CausalLink {
    start: number;
    end: number;
    from: [number, number];
    ctrl: [number, number];
    to: [number, number];
    color: string;
    tag: string;
}

// 栈顶父节点 → DOM 树父节点的因果引导弧线
const CAUSAL_LINKS: CausalLink[] = [
    {
        start: 1.35,
        end: 2.35,
        from: [STACK_X + STACK_W, SLOT_Y[0] + 28],
        ctrl: [792, 290],
        to: [DOM_NODES.document.x, DOM_NODES.document.y + 22],
        color: theme.colors.accent,
        tag: '挂到 Document',
    },
    {
        start: 4.3,
        end: 5.45,
        from: [STACK_X + STACK_W, SLOT_Y[0] + 28],
        ctrl: [795, 330],
        to: [DOM_NODES.html.x, DOM_NODES.html.y + 22],
        color: theme.colors.accent,
        tag: '原栈顶 <html> → 挂 body',
    },
    {
        start: 7.7,
        end: 8.85,
        from: [STACK_X + STACK_W, SLOT_Y[1] + 28],
        ctrl: [818, 360],
        to: [DOM_NODES.body.x, DOM_NODES.body.y + 22],
        color: theme.colors.accent,
        tag: '原栈顶 <body> → 挂 p',
    },
];

const HEADER_PILLS = [
    { label: '1. 扫描入栈', from: 0, to: 6.4 },
    { label: '2. 按栈顶挂 DOM', from: 6.4, to: 9.8 },
    { label: '3. 文本直挂栈顶', from: 9.8, to: 12.6 },
    { label: '4. 闭合标签弹栈', from: 12.6, to: 18.1 },
];

function getStatusNote(sec: number): { text: string; color: string } {
    if (sec < 1.25) {
        return { text: '① 分词器扫过 <html>，产出 StartTag 并飞入开放元素栈', color: theme.colors.accent };
    }
    if (sec < 3.0) {
        return { text: '② <html> 入栈落位，由文档根 Document 向下生长出 html 节点', color: theme.colors.accent };
    }
    if (sec < 4.25) {
        return { text: '③ 光标滑向 <body>，StartTag 飞入并压在 <html> 之上成为新栈顶', color: theme.colors.accent };
    }
    if (sec < 6.4) {
        return { text: '④ 基于前栈顶 <html> 定位 DOM 父节点，向下生长并挂载 body', color: theme.colors.accent };
    }
    if (sec < 7.65) {
        return { text: '⑤ 光标移到第 3 行仅框选 <p>，入栈压在 <body> 之上', color: theme.colors.accent };
    }
    if (sec < 9.8) {
        return { text: '⑥ 沿前栈顶 <body> 连向 DOM 树，生长树枝挂载 p 节点', color: theme.colors.accent };
    }
    if (sec < 12.6) {
        return { text: '⑦ 扫到文本 "Hi"：文本节点不入栈，直接读取栈顶 <p> 挂入 DOM', color: theme.colors.warn };
    }
    if (sec < 14.8) {
        return { text: '⑧ 扫到闭合标签 </p>：与栈顶 <p> 匹配，将 <p> 弹出，栈顶回退到 <body>', color: theme.colors.purple };
    }
    if (sec < 16.75) {
        return { text: '⑨ 依次扫过 </body> 与 </html>，逐层匹配弹出剩余开放元素', color: theme.colors.purple };
    }
    return { text: '⑩ 开放元素栈全部弹空，整棵 DOM 树构建完成（自动循环）', color: theme.colors.ok };
}

// 计算当前源码扫描高亮行（连续平滑插值，无瞬移）
function getScannerRowY(sec: number): number {
    if (sec < 3.0) return LINE_Y[0];
    if (sec < 3.4) return interpolate(easeProgress(sec, 3.0, 3.4), [0, 1], [LINE_Y[0], LINE_Y[1]]);
    if (sec < 6.4) return LINE_Y[1];
    if (sec < 6.8) return interpolate(easeProgress(sec, 6.4, 6.8), [0, 1], [LINE_Y[1], LINE_Y[2]]);
    if (sec < 14.8) return LINE_Y[2];
    if (sec < 15.05) return interpolate(easeProgress(sec, 14.8, 15.05), [0, 1], [LINE_Y[2], LINE_Y[3]]);
    if (sec < 15.8) return LINE_Y[3];
    if (sec < 16.05) return interpolate(easeProgress(sec, 15.8, 16.05), [0, 1], [LINE_Y[3], LINE_Y[4]]);
    return LINE_Y[4];
}

// 计算当前精确框选的源码片段（x 与 width 连续滑行，留出 4px 左右呼吸感边距）
function getTokenHighlight(sec: number): { x: number; w: number; color: string; opacity: number } {
    // 20px monospace 约 11.1px/字符，首字符起点约 x=100，左右各留 5px 留白
    // 第 1 行 <html> (6 chars)
    if (sec < 3.0) {
        const sweep = easeOutProgress(sec, 0.08, 0.52);
        return { x: 96, w: 80 * sweep, color: theme.colors.accent, opacity: 1 };
    }
    // 第 2 行   <body> (indent 2, 6 chars)
    if (sec < 6.4) {
        const sweep = easeOutProgress(sec, 3.25, 3.6);
        return { x: 120, w: 80 * sweep, color: theme.colors.accent, opacity: sec < 3.2 ? 0 : 1 };
    }
    // 第 3 行     <p>Hi</p> — 先框 <p>，再滑向 Hi，再滑向 </p>
    if (sec < 9.8) {
        const sweep = easeOutProgress(sec, 6.65, 6.95);
        return { x: 144, w: 46 * sweep, color: theme.colors.accent, opacity: sec < 6.6 ? 0 : 1 };
    }
    if (sec < 12.6) {
        const t = easeProgress(sec, 9.8, 10.2);
        return {
            x: interpolate(t, [0, 1], [144, 181]),
            w: interpolate(t, [0, 1], [46, 36]),
            color: theme.colors.warn,
            opacity: 1,
        };
    }
    if (sec < 14.8) {
        const t = easeProgress(sec, 12.6, 12.95);
        return {
            x: interpolate(t, [0, 1], [181, 210]),
            w: interpolate(t, [0, 1], [36, 58]),
            color: theme.colors.purple,
            opacity: 1,
        };
    }
    // 第 4 行   </body> (indent 2, 7 chars)
    if (sec < 15.8) {
        const sweep = easeOutProgress(sec, 14.95, 15.15);
        return { x: 120, w: 92 * sweep, color: theme.colors.purple, opacity: sec < 14.9 ? 0 : 1 };
    }
    // 第 5 行 </html> (indent 0, 7 chars)
    const sweep = easeOutProgress(sec, 15.95, 16.15);
    const fadeOut = interpolate(sec, [16.6, 17.0], [1, 0], clamp);
    return { x: 96, w: 92 * sweep, color: theme.colors.purple, opacity: sec < 15.9 ? 0 : fadeOut };
}

// 计算滑动“栈顶 TOP”指针的连续 Y 坐标与可见度
function getTopBadgeState(sec: number): { y: number; opacity: number } {
    if (sec < 1.15) return { y: SLOT_Y[0] + 15, opacity: 0 };
    if (sec < 1.45) {
        return { y: SLOT_Y[0] + 15, opacity: easeOutProgress(sec, 1.15, 1.4) };
    }
    if (sec < 4.1) return { y: SLOT_Y[0] + 15, opacity: 1 };
    if (sec < 4.45) {
        return {
            y: interpolate(easeProgress(sec, 4.1, 4.45), [0, 1], [SLOT_Y[0] + 15, SLOT_Y[1] + 15]),
            opacity: 1,
        };
    }
    if (sec < 7.5) return { y: SLOT_Y[1] + 15, opacity: 1 };
    if (sec < 7.85) {
        return {
            y: interpolate(easeProgress(sec, 7.5, 7.85), [0, 1], [SLOT_Y[1] + 15, SLOT_Y[2] + 15]),
            opacity: 1,
        };
    }
    if (sec < 13.75) return { y: SLOT_Y[2] + 15, opacity: 1 };
    if (sec < 14.15) {
        return {
            y: interpolate(easeProgress(sec, 13.75, 14.15), [0, 1], [SLOT_Y[2] + 15, SLOT_Y[1] + 15]),
            opacity: 1,
        };
    }
    if (sec < 15.6) return { y: SLOT_Y[1] + 15, opacity: 1 };
    if (sec < 15.9) {
        return {
            y: interpolate(easeProgress(sec, 15.6, 15.9), [0, 1], [SLOT_Y[1] + 15, SLOT_Y[0] + 15]),
            opacity: 1,
        };
    }
    if (sec < 16.5) return { y: SLOT_Y[0] + 15, opacity: 1 };
    return {
        y: SLOT_Y[0] + 15,
        opacity: interpolate(sec, [16.5, 16.8], [1, 0], clamp),
    };
}

export const HtmlDomParsing = () => {
    const frame = useCurrentFrame();
    const { fps } = useVideoConfig();
    const sec = frame / fps;

    const note = getStatusNote(sec);
    const scannerY = getScannerRowY(sec);
    const tokenBox = getTokenHighlight(sec);
    const topBadge = getTopBadgeState(sec);
    const allDone = sec >= 16.85;
    const doneGlow = easeOutProgress(sec, 16.85, 17.35);

    // 3 个栈元素的进出物理动画状态
    const stackItems = [
        {
            tag: '<html>',
            slotIndex: 0,
            enterSec: 1.12,
            exitSec: 16.45,
            isTop: sec >= 1.12 && (sec < 4.15 || (sec >= 15.65 && sec < 16.5)),
            isParentPulse: sec >= 4.25 && sec <= 5.2,
        },
        {
            tag: '<body>',
            slotIndex: 1,
            enterSec: 4.08,
            exitSec: 15.5,
            isTop: (sec >= 4.08 && sec < 7.55) || (sec >= 13.8 && sec < 15.55),
            isParentPulse: sec >= 7.65 && sec <= 8.6,
        },
        {
            tag: '<p>',
            slotIndex: 2,
            enterSec: 7.48,
            exitSec: 13.58,
            isTop: sec >= 7.48 && sec < 13.65,
            isParentPulse: sec >= 10.6 && sec <= 11.4,
        },
    ];

    // DOM 树分支与节点生长时机
    const domItems = [
        {
            key: 'html' as const,
            parent: DOM_NODES.document,
            node: DOM_NODES.html,
            branchStart: 1.8,
            branchEnd: 2.25,
            nodeStart: 2.1,
            isText: false,
        },
        {
            key: 'body' as const,
            parent: DOM_NODES.html,
            node: DOM_NODES.body,
            branchStart: 4.85,
            branchEnd: 5.3,
            nodeStart: 5.15,
            isText: false,
        },
        {
            key: 'p' as const,
            parent: DOM_NODES.body,
            node: DOM_NODES.p,
            branchStart: 8.25,
            branchEnd: 8.7,
            nodeStart: 8.55,
            isText: false,
        },
        {
            key: 'text' as const,
            parent: DOM_NODES.p,
            node: DOM_NODES.text,
            branchStart: 11.35,
            branchEnd: 11.75,
            nodeStart: 11.6,
            isText: true,
        },
    ];

    // 父节点命中脉冲（当引导弧线落到 DOM 父节点时闪亮一圈）
    const docPulse = sec >= 1.65 && sec <= 2.35;
    const htmlPulse = sec >= 4.7 && sec <= 5.4;
    const bodyPulse = sec >= 8.1 && sec <= 8.8;
    const pPulse = sec >= 11.2 && sec <= 11.9;

    const emptyStackOpacity = easeOutProgress(sec, 16.75, 17.15);

    return (
        <AbsoluteFill
            style={{
                backgroundColor: theme.colors.canvas,
                color: theme.colors.ink,
                fontFamily: theme.fonts.sans,
                position: 'relative',
                overflow: 'hidden',
            }}
        >
            {/* 顶部标题与连续阶段胶囊 */}
            <div
                style={{
                    position: 'absolute',
                    left: 40,
                    right: 40,
                    top: 26,
                    height: 58,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                }}
            >
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ fontSize: 25, fontWeight: 800, letterSpacing: '-0.02em' }}>
                        HTML 分词、入栈与 DOM 树构建过程
                    </span>
                    <span style={{ fontSize: 14, color: theme.colors.muted2 }}>
                        Tokenize → Push Stack → Attach via Stack Top → Pop on EndTag
                    </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    {HEADER_PILLS.map((pill) => {
                        const active = sec >= pill.from && sec < pill.to;
                        const passed = sec >= pill.to;

                        return (
                            <div
                                key={pill.label}
                                style={{
                                    padding: '7px 12px',
                                    borderRadius: 999,
                                    fontSize: 14,
                                    fontWeight: 700,
                                    border: `1px solid ${
                                        active
                                            ? note.color
                                            : passed
                                              ? theme.colors.line
                                              : 'transparent'
                                    }`,
                                    backgroundColor: active
                                        ? theme.colors.paper3
                                        : theme.colors.paper,
                                    color: active
                                        ? note.color
                                        : passed
                                          ? theme.colors.muted
                                          : theme.colors.muted2,
                                }}
                            >
                                {pill.label}
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* 三大面板静态骨架 */}
            <PanelFrame box={P1} title="① HTML 源码流" badge="Tokenizer" />
            <PanelFrame box={P2} title="② 开放元素栈" badge="Open Elements" />
            <PanelFrame box={P3} title="③ DOM 树" badge="Tree Builder" />

            {/* ================= 面板 1：滑动行高亮 + 精确标签框选 + 源码文本 ================= */}
            <div
                style={{
                    position: 'absolute',
                    left: P1.x + 18,
                    top: scannerY,
                    width: P1.w - 36,
                    height: 44,
                    borderRadius: 9,
                    backgroundColor: theme.colors.paper2,
                    border: `1px solid ${theme.colors.line}`,
                    opacity: allDone ? 0.25 : 0.92,
                }}
            />

            {/* 词元级滑动扫描框（会从 <p> 平滑滑到 Hi 再滑到 </p>） */}
            {tokenBox.opacity > 0.01 && (
                <div
                    style={{
                        position: 'absolute',
                        left: tokenBox.x,
                        top: scannerY + 5,
                        width: Math.max(0, tokenBox.w),
                        height: 34,
                        borderRadius: 7,
                        border: `1.5px solid ${tokenBox.color}`,
                        backgroundColor: `${tokenBox.color}22`,
                        boxShadow: `0 0 14px ${tokenBox.color}44`,
                        opacity: tokenBox.opacity,
                    }}
                />
            )}

            {/* 5 行 HTML 源码 */}
            {[
                { num: 1, text: '<html>' },
                { num: 2, text: '  <body>' },
                { num: 3, text: '    <p>Hi</p>' },
                { num: 4, text: '  </body>' },
                { num: 5, text: '</html>' },
            ].map((line, i) => (
                <div
                    key={line.num}
                    style={{
                        position: 'absolute',
                        left: P1.x + 28,
                        top: LINE_Y[i],
                        height: 44,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 14,
                        fontFamily: theme.fonts.mono,
                        fontSize: 20,
                        letterSpacing: '0.01em',
                        color: theme.colors.ink,
                    }}
                >
                    <span style={{ width: 18, fontSize: 14, color: theme.colors.muted2 }}>
                        {line.num}
                    </span>
                    <span style={{ whiteSpace: 'pre' }}>{line.text}</span>
                </div>
            ))}

            {/* 扫描状态小角标 */}
            <div
                style={{
                    position: 'absolute',
                    left: P1.x + 22,
                    top: P1.y + P1.h - 46,
                    fontSize: 14,
                    color: theme.colors.muted2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                }}
            >
                <span
                    style={{
                        width: 8,
                        height: 8,
                        borderRadius: '50%',
                        backgroundColor: allDone ? theme.colors.ok : note.color,
                    }}
                />
                <span>{allDone ? 'EOF：源码扫描完毕' : '扫描器按字符流逐词元切分'}</span>
            </div>

            {/* ================= 面板 2：开放元素栈（物理压入 / 滑标 / 弹出） ================= */}
            <div
                style={{
                    position: 'absolute',
                    left: STACK_X - 10,
                    top: 230,
                    width: STACK_W + 20,
                    height: 312,
                    borderRadius: 12,
                    border: `1.5px dashed ${theme.colors.line}`,
                    backgroundColor: theme.colors.canvas,
                }}
            />

            <div
                style={{
                    position: 'absolute',
                    left: STACK_X - 6,
                    top: 196,
                    width: STACK_W + 12,
                    display: 'flex',
                    justifyContent: 'space-between',
                    fontSize: 14,
                    color: theme.colors.muted2,
                }}
            >
                <span>栈入口（后进先出 LIFO）</span>
                <span>↓ Push / ↑ Pop</span>
            </div>

            {/* 栈内元素：独立计算进栈落位与出栈上飞 */}
            {stackItems.map((item) => {
                if (sec < item.enterSec) return null;

                const enterSpr = spring({
                    frame: Math.max(0, frame - Math.round(item.enterSec * fps)),
                    fps,
                    config: { damping: 15, stiffness: 190, mass: 0.85 },
                });

                const popP = easeProgress(sec, item.exitSec, item.exitSec + 0.55);
                if (popP >= 1) return null;

                const baseY = SLOT_Y[item.slotIndex];
                const enterOffset = interpolate(enterSpr, [0, 1], [-58, 0]);
                const exitOffset = interpolate(popP, [0, 1], [0, -72]);
                const opacity = interpolate(enterSpr, [0, 0.35], [0, 1], clamp) * (1 - popP);
                const scale = interpolate(popP, [0, 1], [1, 0.92]);

                // 出栈瞬间的匹配闪光
                const popFlash = sec >= item.exitSec - 0.1 && sec <= item.exitSec + 0.25;

                const borderColor = popFlash
                    ? theme.colors.purple
                    : item.isParentPulse
                      ? theme.colors.accent
                      : item.isTop
                        ? theme.colors.purple
                        : theme.colors.line;

                return (
                    <div
                        key={item.tag}
                        style={{
                            position: 'absolute',
                            left: STACK_X,
                            top: baseY + enterOffset + exitOffset,
                            width: STACK_W,
                            height: STACK_H,
                            borderRadius: 10,
                            border: `1.5px solid ${borderColor}`,
                            backgroundColor:
                                popFlash || item.isParentPulse || item.isTop
                                    ? theme.colors.paper3
                                    : theme.colors.paper2,
                            boxShadow:
                                item.isParentPulse
                                    ? `0 0 18px ${theme.colors.accent}44`
                                    : popFlash
                                      ? `0 0 18px ${theme.colors.purple}55`
                                      : 'none',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0 16px',
                            fontFamily: theme.fonts.mono,
                            fontSize: 20,
                            fontWeight: 700,
                            color: theme.colors.ink,
                            opacity,
                            transform: `scale(${scale})`,
                        }}
                    >
                        <span>{item.tag}</span>
                        {popFlash && (
                            <span
                                style={{
                                    fontSize: 13,
                                    fontFamily: theme.fonts.sans,
                                    color: theme.colors.purple,
                                    fontWeight: 700,
                                }}
                            >
                                匹配弹栈 ↑
                            </span>
                        )}
                        {!popFlash && item.isParentPulse && (
                            <span
                                style={{
                                    fontSize: 13,
                                    fontFamily: theme.fonts.sans,
                                    color: theme.colors.accent,
                                    fontWeight: 700,
                                }}
                            >
                                父容器 →
                            </span>
                        )}
                    </div>
                );
            })}

            {/* 连续滑动的 “栈顶” 徽章 */}
            {topBadge.opacity > 0.01 && (
                <div
                    style={{
                        position: 'absolute',
                        left: STACK_X + STACK_W - 88,
                        top: topBadge.y,
                        padding: '4px 10px',
                        borderRadius: 999,
                        backgroundColor: theme.colors.accentSoft,
                        border: `1px solid ${theme.colors.purple}`,
                        color: theme.colors.purple,
                        fontSize: 13,
                        fontWeight: 700,
                        opacity: topBadge.opacity,
                        pointerEvents: 'none',
                    }}
                >
                    栈顶 TOP
                </div>
            )}

            {/* 初始空栈与最终弹空提示 */}
            {sec < 1.15 && (
                <div
                    style={{
                        position: 'absolute',
                        left: STACK_X,
                        top: 375,
                        width: STACK_W,
                        textAlign: 'center',
                        fontSize: 16,
                        color: theme.colors.muted2,
                    }}
                >
                    等待首个开始标签入栈…
                </div>
            )}
            {emptyStackOpacity > 0.01 && (
                <div
                    style={{
                        position: 'absolute',
                        left: STACK_X,
                        top: 372,
                        width: STACK_W,
                        textAlign: 'center',
                        fontSize: 19,
                        fontWeight: 800,
                        color: theme.colors.ok,
                        opacity: emptyStackOpacity,
                    }}
                >
                    开放元素栈已清空 ✓
                </div>
            )}

            {/* ================= 面板 3：DOM 树节点 ================= */}
            <DomNodeBox
                node={DOM_NODES.document}
                scale={1}
                opacity={1}
                highlight={docPulse ? theme.colors.accent : allDone ? theme.colors.ok : null}
                isRoot
            />

            {domItems.map((item) => {
                if (sec < item.nodeStart) return null;
                const spr = spring({
                    frame: Math.max(0, frame - Math.round(item.nodeStart * fps)),
                    fps,
                    config: { damping: 14, stiffness: 185, mass: 0.75 },
                });
                const justBorn = sec >= item.nodeStart && sec <= item.nodeStart + 0.9;
                const isParentPulsing =
                    (item.key === 'html' && htmlPulse) ||
                    (item.key === 'body' && bodyPulse) ||
                    (item.key === 'p' && pPulse);

                const highlight = allDone
                    ? theme.colors.ok
                    : isParentPulsing
                      ? theme.colors.accent
                      : justBorn
                        ? item.isText
                            ? theme.colors.warn
                            : theme.colors.accent
                        : null;

                return (
                    <DomNodeBox
                        key={item.key}
                        node={item.node}
                        scale={interpolate(spr, [0, 1], [0.78, 1])}
                        opacity={interpolate(spr, [0, 0.45], [0, 1], clamp)}
                        offsetY={interpolate(spr, [0, 1], [-12, 0])}
                        highlight={highlight}
                        isText={item.isText}
                    />
                );
            })}

            {/* ================= 全画布 SVG 连续动效层（DOM 树枝绘制 + 跨栏引导弧 + 飞卡） ================= */}
            <svg
                width={1280}
                height={720}
                style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
            >
                {/* DOM 树父子连线：随挂载进度逐像素绘制 */}
                {domItems.map((item) => {
                    const p = easeOutProgress(sec, item.branchStart, item.branchEnd);
                    if (p <= 0) return null;

                    const sx = item.parent.x + 24;
                    const sy = item.parent.y + item.parent.h;
                    const ex = item.node.x;
                    const ey = item.node.y + item.node.h / 2;
                    const d = `M ${sx} ${sy} L ${sx} ${ey - 10} Q ${sx} ${ey} ${sx + 10} ${ey} L ${ex} ${ey}`;
                    const len = 120;

                    return (
                        <path
                            key={item.key}
                            d={d}
                            fill="none"
                            stroke={
                                allDone
                                    ? theme.colors.ok
                                    : item.isText
                                      ? theme.colors.warn
                                      : theme.colors.accent
                            }
                            strokeWidth={2.5}
                            strokeLinecap="round"
                            strokeDasharray={len}
                            strokeDashoffset={len * (1 - p)}
                            opacity={0.85}
                        />
                    );
                })}

                {/* 栈顶 → DOM 父节点的发光因果引导弧线 */}
                {CAUSAL_LINKS.map((link) => {
                    if (sec < link.start || sec > link.end + 0.35) return null;
                    const drawP = easeOutProgress(sec, link.start, link.start + 0.45);
                    const fadeOut = interpolate(sec, [link.end, link.end + 0.32], [1, 0], clamp);
                    const d = `M ${link.from[0]} ${link.from[1]} Q ${link.ctrl[0]} ${link.ctrl[1]} ${link.to[0]} ${link.to[1]}`;
                    const len = 360;
                    const orbPos = quadBezier(drawP, link.from, link.ctrl, link.to);

                    return (
                        <g key={link.tag} opacity={fadeOut}>
                            <path
                                d={d}
                                fill="none"
                                stroke={link.color}
                                strokeWidth={2.5}
                                strokeDasharray="6 6"
                                opacity={0.35}
                            />
                            <path
                                d={d}
                                fill="none"
                                stroke={link.color}
                                strokeWidth={3}
                                strokeLinecap="round"
                                strokeDasharray={len}
                                strokeDashoffset={len * (1 - drawP)}
                            />
                            <circle cx={orbPos[0]} cy={orbPos[1]} r={6} fill={link.color} />
                            <circle
                                cx={orbPos[0]}
                                cy={orbPos[1]}
                                r={12}
                                fill={link.color}
                                opacity={0.25}
                            />
                        </g>
                    );
                })}
            </svg>

            {/* 跨栏飞行中的 Token 胶囊（物体恒常性核心：眼睛全程追着数据飞） */}
            {FLIGHTS.map((flight) => {
                if (sec < flight.start || sec > flight.end) return null;
                const t = easeProgress(sec, flight.start, flight.end);
                const [x, y] = quadBezier(t, flight.from, flight.ctrl, flight.to);
                const opacity =
                    interpolate(t, [0, 0.12], [0, 1], clamp) *
                    interpolate(t, [0.88, 1], [1, 0], clamp);

                return (
                    <div
                        key={`${flight.label}-${flight.start}`}
                        style={{
                            position: 'absolute',
                            left: x,
                            top: y,
                            transform: 'translate(-50%, -50%)',
                            padding: '6px 14px',
                            borderRadius: 999,
                            border: `1.5px solid ${flight.color}`,
                            backgroundColor: theme.colors.paper3,
                            boxShadow: `0 6px 24px ${flight.color}55`,
                            fontFamily: theme.fonts.mono,
                            fontSize: 17,
                            fontWeight: 800,
                            color: flight.color,
                            whiteSpace: 'nowrap',
                            opacity,
                            zIndex: 20,
                        }}
                    >
                        {flight.label}
                    </div>
                );
            })}

            {/* 底部实时单句因果解说（高于原生控件安全区） */}
            <div
                style={{
                    position: 'absolute',
                    left: 40,
                    right: 40,
                    top: 594,
                    height: 52,
                    borderRadius: 11,
                    border: `1px solid ${allDone ? theme.colors.ok : theme.colors.line}`,
                    backgroundColor: theme.colors.paper,
                    boxShadow: allDone ? `0 0 24px ${theme.colors.ok}${Math.round(doneGlow * 35).toString(16).padStart(2, '0')}` : 'none',
                    padding: '0 20px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: 18,
                    fontWeight: 600,
                    color: theme.colors.ink,
                }}
            >
                <span
                    style={{
                        width: 10,
                        height: 10,
                        borderRadius: '50%',
                        backgroundColor: note.color,
                        flexShrink: 0,
                    }}
                />
                <span>{note.text}</span>
            </div>
        </AbsoluteFill>
    );
};

function PanelFrame({
    box,
    title,
    badge,
}: {
    box: { x: number; y: number; w: number; h: number };
    title: string;
    badge: string;
}) {
    return (
        <div
            style={{
                position: 'absolute',
                left: box.x,
                top: box.y,
                width: box.w,
                height: box.h,
                borderRadius: 14,
                border: `1px solid ${theme.colors.line}`,
                backgroundColor: theme.colors.paper,
                padding: '16px 20px',
            }}
        >
            <div
                style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    borderBottom: `1px solid ${theme.colors.line}`,
                    paddingBottom: 12,
                }}
            >
                <span style={{ fontSize: 18, fontWeight: 700 }}>{title}</span>
                <span
                    style={{
                        fontSize: 13,
                        fontFamily: theme.fonts.mono,
                        color: theme.colors.muted2,
                        backgroundColor: theme.colors.paper2,
                        padding: '3px 8px',
                        borderRadius: 6,
                    }}
                >
                    {badge}
                </span>
            </div>
        </div>
    );
}

function DomNodeBox({
    node,
    scale,
    opacity,
    offsetY = 0,
    highlight,
    isRoot = false,
    isText = false,
}: {
    node: { label: string; x: number; y: number; w: number; h: number };
    scale: number;
    opacity: number;
    offsetY?: number;
    highlight: string | null;
    isRoot?: boolean;
    isText?: boolean;
}) {
    return (
        <div
            style={{
                position: 'absolute',
                left: node.x,
                top: node.y + offsetY,
                width: node.w,
                height: node.h,
                borderRadius: 9,
                border: `1.5px solid ${highlight ?? theme.colors.line}`,
                backgroundColor: highlight ? theme.colors.paper3 : theme.colors.paper2,
                boxShadow: highlight ? `0 0 18px ${highlight}44` : 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                fontFamily: theme.fonts.mono,
                fontSize: 18,
                fontWeight: isText ? 600 : 700,
                color: isText
                    ? theme.colors.warn
                    : highlight === theme.colors.ok
                      ? theme.colors.ok
                      : theme.colors.ink,
                transform: `scale(${scale})`,
                opacity,
            }}
        >
            {isRoot && (
                <span
                    style={{
                        width: 7,
                        height: 7,
                        borderRadius: '50%',
                        backgroundColor: highlight ?? theme.colors.accent,
                    }}
                />
            )}
            <span>{node.label}</span>
        </div>
    );
}
