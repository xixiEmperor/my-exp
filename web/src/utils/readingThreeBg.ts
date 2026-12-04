import {
    BufferAttribute,
    BufferGeometry,
    Mesh,
    PerspectiveCamera,
    PlaneGeometry,
    Points,
    Scene,
    ShaderMaterial,
    Vector2,
    WebGLRenderer,
} from 'three';

export type ReadingBgTheme = 'light' | 'dark';

export interface ReadingThreeBgState {
    theme: ReadingBgTheme;
    weatherIndex: number; // 0: 晴, 1: 阴, 2: 雨, 3: 雪
    safeZoneX: [number, number];
}

// ==================== 窗边书桌光影剧场（支持晴 / 阴 / 雨 / 雪天气联动） ====================
const BACKDROP_VERTEX_SHADER = `
varying vec2 vUv;

void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.998, 1.0);
}
`;

const BACKDROP_FRAGMENT_SHADER = `
uniform float uTime;
uniform float uDark;
uniform float uVisible;
uniform vec2 uResolution;
uniform vec2 uPointer;
uniform vec2 uSafeZoneX;
uniform float uWeightSunny;
uniform float uWeightCloudy;
uniform float uWeightRainy;
uniform float uWeightSnowy;

varying vec2 vUv;

float hash21(vec2 p) {
    p = fract(p * vec2(234.34, 435.345));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
}

float noise2(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
        mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
        mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
        u.y
    );
}

float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
        v += a * noise2(p);
        p = rot * p * 2.03 + vec2(2.7, 1.9);
        a *= 0.5;
    }
    return v;
}

void main() {
    if (uVisible < 0.004) {
        discard;
    }

    float aspect = uResolution.x / max(uResolution.y, 1.0);
    vec2 uv = vUv;
    vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
    vec2 ptr = uPointer * 0.5 * vec2(aspect, 1.0);

    // 正文安全区柔和遮罩：正文正后方保持清爽，两侧留白与顶栏区域充分透出光影
    float inSafe = smoothstep(uSafeZoneX.x - 0.08, uSafeZoneX.x + 0.04, uv.x)
        * (1.0 - smoothstep(uSafeZoneX.y - 0.04, uSafeZoneX.y + 0.08, uv.x));
    float verticalRelief = 1.0 - smoothstep(0.0, 0.22, uv.y) * (1.0 - smoothstep(0.80, 1.0, uv.y));
    float contentAtten = mix(1.0, 0.40 + verticalRelief * 0.30, inSafe);

    // 斜向窗光坐标（从右上窗边向左下斜洒）
    vec2 lightCoord = vec2(
        p.x * 0.80 - p.y * 0.60,
        p.x * 0.60 + p.y * 0.80
    );
    float paneWave = sin(lightCoord.x * 5.2 + 0.4) * 0.5 + 0.5;
    float paneLight = smoothstep(0.28, 0.78, paneWave);
    float mullionV = 1.0 - smoothstep(0.055, 0.0, abs(lightCoord.x - 0.15)) * 0.58;
    float mullionH = 1.0 - smoothstep(0.055, 0.0, abs(lightCoord.y - 0.08)) * 0.54;
    float frameMask = mullionV * mullionH;

    vec2 sunOrigin = vec2(0.46 * aspect, 0.58);
    float distSun = length((p - sunOrigin) * vec2(0.72, 0.90));
    float sunFalloff = exp(-distSun * 0.72);

    vec3 accumColor = vec3(0.0);
    float accumAlpha = 0.0;

    float lightMix = 1.0 - uDark;

    // ==================== 浅色模式：白昼窗边光影（随天气变化） ====================
    if (lightMix > 0.004) {
        // 1. 晴天：午后斜射琥珀暖阳 + 树叶摇曳斑驳影
        if (uWeightSunny > 0.004) {
            vec2 sway = vec2(
                sin(uTime * 0.34 + p.y * 1.8) * 0.14,
                cos(uTime * 0.26 + p.x * 1.5) * 0.10
            );
            float foliage = fbm(lightCoord * 2.8 + sway + ptr * 0.14);
            float dappled = smoothstep(0.36, 0.68, foliage);

            float warmBeam = (paneLight * 0.78 + 0.22) * frameMask * (0.35 + dappled * 0.65) * sunFalloff;
            vec3 sunGold = mix(vec3(0.94, 0.56, 0.14), vec3(0.84, 0.40, 0.12), clamp(distSun * 0.55, 0.0, 1.0));
            float aSun = warmBeam * 0.44 * contentAtten * lightMix * uWeightSunny;
            accumColor += sunGold * aSun;
            accumAlpha += aSun;

            float shadowMask = clamp((1.0 - dappled) * 0.65 + (1.0 - paneLight) * 0.42 + (1.0 - frameMask) * 0.48, 0.0, 1.0);
            float shadowEdge = smoothstep(0.05, 0.85, length(p * vec2(0.85, 1.0)));
            vec3 leafShadow = vec3(0.36, 0.31, 0.25);
            float aShadow = shadowMask * (0.35 + 0.65 * shadowEdge) * 0.17 * contentAtten * lightMix * uWeightSunny;
            accumColor += leafShadow * aShadow;
            accumAlpha += aShadow;
        }

        // 2. 阴天：柔和天窗漫射蓝灰光 + 缓慢飘过的流云暗影
        if (uWeightCloudy > 0.004) {
            float cloudDrift = fbm(p * 1.55 + vec2(uTime * 0.09, -uTime * 0.03) + ptr * 0.10);
            float cloudShadow = smoothstep(0.32, 0.74, cloudDrift);
            float softPane = mix(0.55, paneLight, 0.38) * mix(0.75, frameMask, 0.45);

            vec3 skyMist = mix(vec3(0.44, 0.52, 0.62), vec3(0.62, 0.68, 0.76), cloudShadow);
            float aCloud = (0.16 + cloudShadow * 0.24) * (0.55 + softPane * 0.45) * contentAtten * lightMix * uWeightCloudy;
            accumColor += skyMist * aCloud;
            accumAlpha += aCloud;

            // 飘过纸面的淡淡云影暗斑
            float shade = (1.0 - cloudShadow) * 0.16 * contentAtten * lightMix * uWeightCloudy;
            accumColor += vec3(0.32, 0.36, 0.42) * shade;
            accumAlpha += shade;
        }

        // 3. 雨天：清冷青靛窗光 + 玻璃雨痕滑落的斜向水纹光影
        if (uWeightRainy > 0.004) {
            vec2 rainCoord = vec2(p.x * 1.0 + p.y * 0.24, p.y);
            // 细密斜向雨丝光影投影（向下滑落）
            float streakA = fbm(vec2(rainCoord.x * 16.0, rainCoord.y * 2.2 + uTime * 0.75));
            float streakB = fbm(vec2(rainCoord.x * 26.0 + 3.1, rainCoord.y * 3.0 + uTime * 1.15));
            float streaks = smoothstep(0.54, 0.80, streakA) * 0.65 + smoothstep(0.58, 0.84, streakB) * 0.45;

            float wetMist = fbm(p * 1.8 + vec2(uTime * 0.06, uTime * 0.18));
            float windowCone = (0.45 + paneLight * 0.55) * frameMask * (0.40 + sunFalloff * 0.60);

            vec3 rainBlue = mix(vec3(0.24, 0.42, 0.60), vec3(0.38, 0.56, 0.74), wetMist);
            float aRain = (0.16 + wetMist * 0.16 + streaks * 0.28) * windowCone * contentAtten * lightMix * uWeightRainy;
            accumColor += rainBlue * aRain;
            accumAlpha += aRain;
        }

        // 4. 雪天：清冽冬日冰蓝窗格光 + 柔焦霜白边缘辉光
        if (uWeightSnowy > 0.004) {
            float frost = fbm(p * 2.0 + vec2(-uTime * 0.05, uTime * 0.08) + ptr * 0.10);
            float snowBeam = (paneLight * 0.62 + 0.38) * frameMask * sunFalloff;
            float edgeGlow = smoothstep(0.18, 0.95, length(p * vec2(0.82, 1.0)));

            vec3 winterBlue = mix(vec3(0.46, 0.66, 0.88), vec3(0.68, 0.80, 0.94), frost);
            float aSnow = (snowBeam * 0.30 + edgeGlow * (0.14 + frost * 0.14)) * contentAtten * lightMix * uWeightSnowy;
            accumColor += winterBlue * aSnow;
            accumAlpha += aSnow;
        }
    }

    // ==================== 暗色模式：收敛柔和的深夜台灯 + 窗外天气冷暖呼应 ====================
    if (uDark > 0.004) {
        // 台灯光心移至右上更靠顶栏的柔和位置，并大幅收敛亮度，避免右侧目录区过亮刺眼
        vec2 lampPos = vec2(0.22 * aspect, 0.72) + ptr * 0.06;
        vec2 dLamp = p - lampPos;
        float distLamp = length(dLamp * vec2(0.72, 0.86));

        float coneWidth = mix(0.36, 1.25, clamp((0.72 - p.y) * 0.78, 0.0, 1.0));
        float cone = smoothstep(0.70, -0.60, dLamp.y) * exp(-pow(dLamp.x / coneWidth, 2.0) * 1.15);
        float lampCore = exp(-distLamp * 1.25);
        float breath = 0.95 + 0.05 * sin(uTime * 0.45);

        // 根据天气微调台灯柔和度：晴天偏暖、阴天稍收、雨雪天与窗外冷光形成细腻反差
        float lampScale = uWeightSunny * 1.0 + uWeightCloudy * 0.78 + uWeightRainy * 0.82 + uWeightSnowy * 0.85;
        float lampGlow = (lampCore * 0.58 + cone * 0.42) * breath * lampScale;

        // 温润深琥珀暖光（去除了刺眼的高亮黄白）
        vec3 amberCol = mix(vec3(0.88, 0.64, 0.34), vec3(0.64, 0.36, 0.16), clamp(distLamp * 0.68, 0.0, 1.0));
        float aLamp = clamp(lampGlow * 0.25, 0.0, 0.27) * mix(1.0, 0.56, inSafe) * uDark;
        accumColor += amberCol * aLamp;
        accumAlpha += aLamp;

        // 暗色模式下的天气窗外冷辉（主要落在左侧与边缘，不和右侧台灯打架）
        float leftWindow = smoothstep(0.95, 0.0, length((p - vec2(-0.48 * aspect, 0.12)) * vec2(0.78, 0.85)));

        if (uWeightSunny > 0.004) {
            float nightCorner = smoothstep(1.25, 0.15, length(p - vec2(-0.48 * aspect, -0.42)));
            float aNight = nightCorner * 0.14 * contentAtten * uDark * uWeightSunny;
            accumColor += vec3(0.22, 0.30, 0.44) * aNight;
            accumAlpha += aNight;
        }

        if (uWeightCloudy > 0.004) {
            // 双层立体夜云：收紧轮廓阈值拉出分明的云团，沿斜上方采样模拟微弱月光亮边
            vec2 cloudCoordA = vec2(p.x * 1.45 + uTime * 0.055, p.y * 1.15) + ptr * 0.08;
            vec2 cloudCoordB = vec2(p.x * 2.35 + uTime * 0.092 + 4.1, p.y * 1.75 - 1.3);

            float cBase = fbm(cloudCoordA);
            float cDetail = fbm(cloudCoordB);
            float cMix = cBase * 0.72 + cDetail * 0.28;
            float puff = smoothstep(0.42, 0.70, cMix);

            // 模拟云顶微弱月隙银辉（斜上方采样密度差）
            float cLitSample = fbm(cloudCoordA + vec2(-0.14, 0.18));
            float rimLight = clamp((cBase - cLitSample) * 3.4 + 0.50, 0.0, 1.0);

            // 云层主要活跃在画面中上部（含顶栏透出区）与左侧留白
            float upperArc = smoothstep(-0.35, 0.45, p.y) * 0.72 + 0.28;
            float cloudZone = clamp(leftWindow * 0.75 + upperArc * 0.55, 0.0, 1.0);

            vec3 cloudShadowCol = vec3(0.24, 0.29, 0.38);
            vec3 cloudRimCol = vec3(0.66, 0.75, 0.88);
            vec3 cloudCol = mix(cloudShadowCol, cloudRimCol, rimLight);

            float aCloudDark = puff * cloudZone * 0.36 * contentAtten * uDark * uWeightCloudy;
            accumColor += cloudCol * aCloudDark;
            accumAlpha += aCloudDark;

            // 云缝间隐约透出的清冷月隙漫射（随云层飘动缓慢呼吸）
            float moonGap = (1.0 - puff) * smoothstep(0.95, 0.0, length((p - vec2(-0.32 * aspect, 0.36)) * vec2(0.75, 0.90)));
            float aMoon = moonGap * 0.16 * contentAtten * uDark * uWeightCloudy;
            accumColor += vec3(0.56, 0.68, 0.86) * aMoon;
            accumAlpha += aMoon;
        }

        if (uWeightRainy > 0.004) {
            vec2 rainCoord = vec2(p.x + p.y * 0.22, p.y);
            float streak = fbm(vec2(rainCoord.x * 18.0, rainCoord.y * 2.4 + uTime * 0.85));
            float rainVeil = smoothstep(0.54, 0.82, streak) * 0.65 + 0.35;
            float aRainDark = (0.14 + leftWindow * 0.16) * rainVeil * contentAtten * uDark * uWeightRainy;
            accumColor += vec3(0.24, 0.44, 0.68) * aRainDark;
            accumAlpha += aRainDark;
        }

        if (uWeightSnowy > 0.004) {
            float frost = fbm(p * 1.9 + vec2(-uTime * 0.04, uTime * 0.06));
            float aSnowDark = (0.12 + frost * 0.12) * (0.45 + leftWindow * 0.55) * contentAtten * uDark * uWeightSnowy;
            accumColor += vec3(0.52, 0.70, 0.92) * aSnowDark;
            accumAlpha += aSnowDark;
        }
    }

    float fineGrain = (hash21(gl_FragCoord.xy + fract(uTime * 0.25) * 43.0) - 0.5) * 0.014;
    vec3 finalColor = accumAlpha > 0.0001 ? accumColor / accumAlpha : vec3(0.0);
    float maxAlpha = mix(0.58, 0.38 + uWeightCloudy * 0.08, uDark);
    float finalAlpha = clamp(accumAlpha * uVisible + fineGrain * 0.1, 0.0, maxAlpha);

    if (finalAlpha < 0.003) {
        discard;
    }

    gl_FragColor = vec4(finalColor + fineGrain, finalAlpha);
}
`;

// ==================== 氛围微尘 / 雨星 / 雪影粒子层 ====================
// 晴/阴：缓慢上升漂浮的暖光浮尘；雨：斜向轻落的清冷细雨光点；雪：轻缓飘摇的柔焦雪辉。
const DUST_VERTEX_SHADER = `
attribute float aScale;
attribute float aAlpha;
attribute float aPhase;

uniform float uPixelRatio;
uniform float uTime;
uniform float uSnowMix;
uniform float uRainMix;

varying float vAlpha;
varying float vTwinkle;
varying float vScreenX;

void main() {
    vAlpha = aAlpha;
    vTwinkle = 0.65 + 0.35 * sin(uTime * 0.9 + aPhase * 6.28318);

    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(-mvPosition.z, 2.0);
    gl_Position = projectionMatrix * mvPosition;
    vScreenX = (gl_Position.x / max(gl_Position.w, 0.001)) * 0.5 + 0.5;

    float weatherSize = 15.0 + uSnowMix * 7.0 - uRainMix * 2.0;
    float ptSize = aScale * weatherSize * uPixelRatio * (10.5 / dist);
    gl_PointSize = clamp(ptSize, 2.2, 34.0);
}
`;

const DUST_FRAGMENT_SHADER = `
uniform float uDark;
uniform float uVisibleAlpha;
uniform float uRainMix;
uniform float uSnowMix;
uniform vec2 uSafeZoneX;

varying float vAlpha;
varying float vTwinkle;
varying float vScreenX;

void main() {
    if (uVisibleAlpha < 0.005) {
        discard;
    }

    vec2 uv = gl_PointCoord - 0.5;
    // 雨天粒子略微拉长成细小斜向雨丝光点
    if (uRainMix > 0.2) {
        float c = 0.97;
        float s = 0.24;
        vec2 ruv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
        uv = mix(uv, vec2(ruv.x * 2.4, ruv.y * 0.72), uRainMix);
    }

    float d = length(uv);
    if (d > 0.48) {
        discard;
    }

    float soft = smoothstep(0.48, 0.05, d);
    float core = smoothstep(0.18, 0.0, d) * 0.45;

    // 避让正文中心区域，主要在两侧与顶栏活跃
    float inSafe = smoothstep(uSafeZoneX.x - 0.06, uSafeZoneX.x + 0.04, vScreenX)
        * (1.0 - smoothstep(uSafeZoneX.y - 0.04, uSafeZoneX.y + 0.06, vScreenX));
    float safeAtten = mix(1.0, 0.26, inSafe);

    vec3 warmCol = mix(vec3(0.76, 0.44, 0.16), vec3(0.94, 0.76, 0.46), uDark);
    vec3 rainCol = mix(vec3(0.28, 0.48, 0.72), vec3(0.58, 0.78, 0.96), uDark);
    vec3 snowCol = mix(vec3(0.50, 0.68, 0.88), vec3(0.88, 0.94, 1.0), uDark);

    vec3 col = mix(warmCol, rainCol, uRainMix);
    col = mix(col, snowCol, uSnowMix);

    float alpha = (soft * 0.72 + core) * vAlpha * vTwinkle * safeAtten * uVisibleAlpha;

    if (alpha < 0.005) {
        discard;
    }

    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.72));
}
`;

interface DustMote {
    x: number;
    y: number;
    z: number;
    vx: number;
    vy: number;
    phase: number;
    scale: number;
    alpha: number;
}

function lerpNumber(current: number, target: number, factor: number) {
    return current + (target - current) * factor;
}

export function mountReadingThreeBg(
    canvas: HTMLCanvasElement,
    initialState: ReadingThreeBgState,
) {
    let renderer: WebGLRenderer;

    try {
        renderer = new WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true,
            powerPreference: 'low-power',
        });
    } catch {
        return null;
    }

    const controller = new AbortController();
    const reducedMotionQuery = globalThis.matchMedia('(prefers-reduced-motion: reduce)');

    function listen<T extends Event>(
        target: EventTarget,
        type: string,
        handler: (event: T) => void,
        options: AddEventListenerOptions = {},
    ) {
        target.addEventListener(type, handler as EventListener, {
            ...options,
            signal: controller.signal,
        });
    }

    const scene = new Scene();
    const camera = new PerspectiveCamera(45, 1, 0.1, 60);
    camera.position.set(0, 0, 12);

    let targetState: ReadingThreeBgState = { ...initialState };
    let darkMix = initialState.theme === 'dark' ? 1 : 0;
    let weightSunny = initialState.weatherIndex === 0 ? 1 : 0;
    let weightCloudy = initialState.weatherIndex === 1 ? 1 : 0;
    let weightRainy = initialState.weatherIndex === 2 ? 1 : 0;
    let weightSnowy = initialState.weatherIndex === 3 ? 1 : 0;
    let safeLeft = initialState.safeZoneX[0];
    let safeRight = initialState.safeZoneX[1];

    const pointerTarget = new Vector2(0, 0);
    const pointerCurrent = new Vector2(0, 0);

    // 1. 全屏窗影氛围层
    const backdropGeo = new PlaneGeometry(2, 2);
    const backdropUniforms = {
        uTime: { value: 0 },
        uDark: { value: darkMix },
        uVisible: { value: 1 },
        uResolution: { value: new Vector2(1, 1) },
        uPointer: { value: new Vector2(0, 0) },
        uSafeZoneX: { value: new Vector2(safeLeft, safeRight) },
        uWeightSunny: { value: weightSunny },
        uWeightCloudy: { value: weightCloudy },
        uWeightRainy: { value: weightRainy },
        uWeightSnowy: { value: weightSnowy },
    };
    const backdropMat = new ShaderMaterial({
        vertexShader: BACKDROP_VERTEX_SHADER,
        fragmentShader: BACKDROP_FRAGMENT_SHADER,
        uniforms: backdropUniforms,
        transparent: true,
        depthWrite: false,
        depthTest: false,
    });
    const backdropMesh = new Mesh(backdropGeo, backdropMat);
    backdropMesh.frustumCulled = false;
    scene.add(backdropMesh);

    // 2. 氛围粒子（浮尘 / 雨点 / 雪点，38 颗）
    const DUST_COUNT = 38;
    const motes: DustMote[] = Array.from({ length: DUST_COUNT }, (_, i) => ({
        x: (Math.random() - 0.5) * 18,
        y: (Math.random() - 0.5) * 10,
        z: (Math.random() - 0.5) * 6,
        vx: (Math.random() - 0.5) * 0.08,
        vy: 0.05 + Math.random() * 0.1,
        phase: i / DUST_COUNT + Math.random() * 0.3,
        scale: 0.6 + Math.random() * 0.9,
        alpha: 0.35 + Math.random() * 0.55,
    }));

    const dustPositions = new Float32Array(DUST_COUNT * 3);
    const dustScales = new Float32Array(DUST_COUNT);
    const dustAlphas = new Float32Array(DUST_COUNT);
    const dustPhases = new Float32Array(DUST_COUNT);

    motes.forEach((m, i) => {
        dustPositions[i * 3] = m.x;
        dustPositions[i * 3 + 1] = m.y;
        dustPositions[i * 3 + 2] = m.z;
        dustScales[i] = m.scale;
        dustAlphas[i] = m.alpha;
        dustPhases[i] = m.phase;
    });

    const dustGeo = new BufferGeometry();
    const posAttr = new BufferAttribute(dustPositions, 3);
    dustGeo.setAttribute('position', posAttr);
    dustGeo.setAttribute('aScale', new BufferAttribute(dustScales, 1));
    dustGeo.setAttribute('aAlpha', new BufferAttribute(dustAlphas, 1));
    dustGeo.setAttribute('aPhase', new BufferAttribute(dustPhases, 1));

    const dustUniforms = {
        uPixelRatio: { value: Math.min(globalThis.devicePixelRatio || 1, 2) },
        uTime: { value: 0 },
        uDark: { value: darkMix },
        uVisibleAlpha: { value: 0 },
        uRainMix: { value: weightRainy },
        uSnowMix: { value: weightSnowy },
        uSafeZoneX: { value: new Vector2(safeLeft, safeRight) },
    };
    const dustMat = new ShaderMaterial({
        vertexShader: DUST_VERTEX_SHADER,
        fragmentShader: DUST_FRAGMENT_SHADER,
        uniforms: dustUniforms,
        transparent: true,
        depthWrite: false,
    });
    const dustPoints = new Points(dustGeo, dustMat);
    scene.add(dustPoints);

    function resize() {
        const width = Math.max(globalThis.innerWidth, 1);
        const height = Math.max(globalThis.innerHeight, 1);
        const dpr = Math.min(globalThis.devicePixelRatio || 1, 2);

        renderer.setPixelRatio(dpr);
        renderer.setSize(width, height, false);

        camera.aspect = width / height;
        camera.updateProjectionMatrix();

        backdropUniforms.uResolution.value.set(width, height);
        dustUniforms.uPixelRatio.value = dpr;
    }

    resize();

    let lastInteractionTime = performance.now();

    listen(globalThis, 'resize', resize, { passive: true });
    listen(
        globalThis,
        'scroll',
        () => {
            lastInteractionTime = performance.now();
        },
        { passive: true },
    );
    listen<PointerEvent>(
        globalThis,
        'pointermove',
        (event) => {
            const w = Math.max(globalThis.innerWidth, 1);
            const h = Math.max(globalThis.innerHeight, 1);
            pointerTarget.set((event.clientX / w) * 2 - 1, -((event.clientY / h) * 2 - 1));
            lastInteractionTime = performance.now();
        },
        { passive: true },
    );

    let rafId = 0;
    let disposed = false;
    let elapsed = 0;
    let lastFrameTime = performance.now();
    let lastRenderTime = 0;

    function tick(now: number) {
        if (disposed) {
            return;
        }

        rafId = globalThis.requestAnimationFrame(tick);

        if (document.hidden) {
            lastFrameTime = now;
            return;
        }

        // 阅读专注节能：超过 4 秒无交互时平滑降至 ~24fps
        const idleMs = now - lastInteractionTime;
        const minFrameInterval = idleMs > 4000 ? 42 : 0;
        if (minFrameInterval > 0 && now - lastRenderTime < minFrameInterval) {
            return;
        }
        lastRenderTime = now;

        const dt = Math.min((now - lastFrameTime) / 1000, 0.1);
        lastFrameTime = now;

        const reduced = reducedMotionQuery.matches;
        const timeScale = reduced ? 0.12 : 1;
        elapsed += dt * timeScale;

        const lerpFactor = Math.min(1, dt * 4.5);
        darkMix = lerpNumber(darkMix, targetState.theme === 'dark' ? 1 : 0, lerpFactor);
        weightSunny = lerpNumber(weightSunny, targetState.weatherIndex === 0 ? 1 : 0, lerpFactor);
        weightCloudy = lerpNumber(weightCloudy, targetState.weatherIndex === 1 ? 1 : 0, lerpFactor);
        weightRainy = lerpNumber(weightRainy, targetState.weatherIndex === 2 ? 1 : 0, lerpFactor);
        weightSnowy = lerpNumber(weightSnowy, targetState.weatherIndex === 3 ? 1 : 0, lerpFactor);
        safeLeft = lerpNumber(safeLeft, targetState.safeZoneX[0], Math.min(1, dt * 8));
        safeRight = lerpNumber(safeRight, targetState.safeZoneX[1], Math.min(1, dt * 8));

        pointerCurrent.lerp(pointerTarget, Math.min(1, dt * 3));

        backdropUniforms.uTime.value = elapsed;
        backdropUniforms.uDark.value = darkMix;
        backdropUniforms.uPointer.value.copy(pointerCurrent);
        backdropUniforms.uSafeZoneX.value.set(safeLeft, safeRight);
        backdropUniforms.uWeightSunny.value = weightSunny;
        backdropUniforms.uWeightCloudy.value = weightCloudy;
        backdropUniforms.uWeightRainy.value = weightRainy;
        backdropUniforms.uWeightSnowy.value = weightSnowy;

        // 阴天收起大部分粒子，晴/雨/雪各呈现对应微粒氛围
        const dustTargetAlpha =
            weightSunny * (0.28 + darkMix * 0.42) +
            weightCloudy * 0.10 +
            weightRainy * (0.45 + darkMix * 0.35) +
            weightSnowy * (0.52 + darkMix * 0.35);

        dustUniforms.uTime.value = elapsed;
        dustUniforms.uDark.value = darkMix;
        dustUniforms.uVisibleAlpha.value = dustTargetAlpha;
        dustUniforms.uRainMix.value = weightRainy;
        dustUniforms.uSnowMix.value = weightSnowy;
        dustUniforms.uSafeZoneX.value.set(safeLeft, safeRight);

        if (dustTargetAlpha > 0.01) {
            for (let i = 0; i < DUST_COUNT; i++) {
                const m = motes[i];
                // 晴/阴缓慢浮升；雨斜向轻落；雪柔缓飘落摇摆
                const riseVy = m.vy;
                const rainVy = -(1.4 + m.scale * 0.9);
                const snowVy = -(0.28 + m.scale * 0.18);
                const vy =
                    riseVy * (weightSunny + weightCloudy) +
                    rainVy * weightRainy +
                    snowVy * weightSnowy;

                const swayX = Math.sin(elapsed * (0.4 + weightSnowy * 0.5) + m.phase * 6.28) * (0.06 + weightSnowy * 0.20);
                const rainWindX = -0.34 * weightRainy;

                m.x += (m.vx + swayX + rainWindX) * dt * timeScale;
                m.y += vy * dt * timeScale;

                if (m.y > 5.8) {
                    m.y = -5.8;
                    m.x = (Math.random() - 0.5) * 18;
                } else if (m.y < -5.8) {
                    m.y = 5.8;
                    m.x = (Math.random() - 0.5) * 18;
                }
                if (m.x > 9.5) m.x = -9.5;
                if (m.x < -9.5) m.x = 9.5;

                dustPositions[i * 3] = m.x;
                dustPositions[i * 3 + 1] = m.y;
                dustPositions[i * 3 + 2] = m.z;
            }
            posAttr.needsUpdate = true;
        }

        renderer.render(scene, camera);
    }

    rafId = globalThis.requestAnimationFrame(tick);

    return {
        updateState(next: ReadingThreeBgState) {
            targetState = { ...next };
            lastInteractionTime = performance.now();
        },
        dispose() {
            disposed = true;
            globalThis.cancelAnimationFrame(rafId);
            controller.abort();
            backdropGeo.dispose();
            backdropMat.dispose();
            dustGeo.dispose();
            dustMat.dispose();
            renderer.dispose();
        },
    };
}
