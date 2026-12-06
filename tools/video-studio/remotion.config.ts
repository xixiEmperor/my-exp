import fs from 'node:fs';
import path from 'node:path';
import { Config } from '@remotion/cli/config';
import { enableTailwind } from '@remotion/tailwind-v4';

// 使用 PNG 帧避免 JPEG 触发 yuvj420p 全范围色彩偏移，保证纸张浅底色还原精准。
Config.setVideoImageFormat('png');
Config.setOverwriteOutput(true);

// Windows 下优先复用本机已安装的 Chrome/Edge，避免 headless-shell 缺少系统运行库启动失败。
function detectSystemBrowser(): string | null {
    if (process.env.REMOTION_BROWSER_EXECUTABLE) {
        return process.env.REMOTION_BROWSER_EXECUTABLE;
    }

    if (process.platform !== 'win32') {
        return null;
    }

    const candidates = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    ];

    return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

const systemBrowser = detectSystemBrowser();
if (systemBrowser) {
    Config.setBrowserExecutable(systemBrowser);
    Config.setChromeMode('chrome-for-testing');
}

Config.overrideWebpackConfig((currentConfiguration) => {
    const withTailwind = enableTailwind(currentConfiguration);

    return {
        ...withTailwind,
        resolve: {
            ...withTailwind.resolve,
            alias: {
                ...withTailwind.resolve?.alias,
                '@': path.resolve(process.cwd(), 'src'),
            },
        },
    };
});
