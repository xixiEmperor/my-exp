/**
 * 博客阅读页示意视频统一设计令牌，严格对齐 web/src/views/knowledge/ReadingTheme.module.scss 的纸张阅读风（paper-tokens）。
 * 克制、温润、无霓虹发光，确保视频嵌入正文后与页面浑然一体。
 */
export const theme = {
    colors: {
        canvas: '#f7f3ea', // --bg 温润纸张底色
        paper: '#fffdf8', // --paper 暖白面板
        paper2: '#f0eadb', // --paper-2 / --reader-code-bg 内嵌面
        paper3: '#e8dfce', // --paper-3 激活面
        line: '#e6dfce', // --line 暖沙色细描边
        lineStrong: '#d2c6b0', // 强调边框
        ink: '#2b2a27', // --ink 墨黑主文字
        codeInk: '#3e362c', // --reader-code-ink 代码主文字
        muted: '#6f6a5f', // --muted 次要说明
        muted2: '#8a8275', // 弱标注与行号
        accent: '#a4562a', // --accent 赤陶焦糖主强调
        accentDeep: '#8c4722', // --accent-deep 深焦糖
        accentSoft: '#f0e2cc', // --accent-soft 浅暖杏激活底
        purple: '#77508a', // --reader-code-keyword 典雅梅紫（栈顶 / 闭合弹栈）
        purpleSoft: '#efe6f3', // 梅紫柔和底
        ok: '#416444', // --ok / --reader-code-string 沉静墨绿（完成态）
        okSoft: '#e5efe6', // 墨绿柔和底
        warn: '#b46927', // 暖琥珀棕（文本节点 / 特殊分支）
        warnSoft: '#f6ead9', // 暖琥珀柔和底
        danger: '#a33035', // --danger 砖红
        shadow: 'rgba(25, 22, 18, 0.08)',
    },
    fonts: {
        sans: "'Alibaba PuHuiTi 3.0', 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif",
        mono: "'JetBrains Mono', 'Cascadia Code', Consolas, ui-monospace, monospace",
    },
    canvas: {
        width: 1280,
        height: 720,
        fps: 30,
    },
} as const;
