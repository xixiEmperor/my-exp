import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type PointerEvent as ReactPointerEvent,
} from 'react';
import { useHomeBuddy } from '../../hooks/useHomeBuddy';
import { P2LPlayer, type P2LPlayerInstance } from './p2l';
import styles from './NailongMascot.module.scss';

const STORAGE_COLLAPSED_KEY = 'zhiye-nailong-collapsed';
const BATIAO_ASSET_VERSION = '2';
const RAPID_CLICK_DEBOUNCE_MS = 800;
const RAPID_CLICK_SHOCK_THRESHOLD = 3;
const BUBBLE_DURATION_MS = 3200;
const RETURN_IDLE_MS = 2050;
const MASCOT_LABEL = '小咪看板娘';
const NAP_BUBBLE_LINE = '呼噜…呼噜…小咪吹着鼻涕泡打盹啦 zzz';

function readInitialCollapsed(): boolean {
    try {
        return window.localStorage.getItem(STORAGE_COLLAPSED_KEY) === '1';
    } catch {
        return false;
    }
}

export default function NailongMascot() {
    const buddy = useHomeBuddy();
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const playerRef = useRef<P2LPlayerInstance | null>(null);
    const idleTimerRef = useRef<number>(0);
    const bubbleTimerRef = useRef<number>(0);
    const prevBuddySleepingRef = useRef<boolean>(false);
    const rapidClickCountRef = useRef<number>(0);
    const rapidClickResetTimerRef = useRef<number>(0);
    const gazeTargetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
    const gazeCurrentRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

    const [collapsed, setCollapsed] = useState<boolean>(readInitialCollapsed);
    const [napping, setNapping] = useState<boolean>(false);
    const [ready, setReady] = useState<boolean>(false);
    const [manualBubble, setManualBubble] = useState<string>('');

    const showBubble = useCallback((text: string, persist = false) => {
        setManualBubble(text);

        if (bubbleTimerRef.current) {
            window.clearTimeout(bubbleTimerRef.current);
            bubbleTimerRef.current = 0;
        }

        if (!persist) {
            bubbleTimerRef.current = window.setTimeout(() => {
                setManualBubble('');
            }, BUBBLE_DURATION_MS);
        }
    }, []);

    const triggerClip = useCallback(
        (clipId: string, line?: string, exprId?: string | null, holdLoop = false) => {
            const player = playerRef.current;

            if (!player) {
                return;
            }

            if (idleTimerRef.current) {
                window.clearTimeout(idleTimerRef.current);
            }

            const enteringNap = holdLoop && clipId === 'Sleepy';
            setNapping(enteringNap);

            if (exprId !== undefined) {
                player.expression(exprId);
            }

            player.play(clipId);

            if (line) {
                showBubble(line, enteringNap);
            }

            if (!holdLoop) {
                idleTimerRef.current = window.setTimeout(() => {
                    if (playerRef.current) {
                        if (exprId !== undefined) {
                            playerRef.current.expression('Normal');
                        }

                        playerRef.current.play('Idle');
                    }
                }, RETURN_IDLE_MS);
            }
        },
        [showBubble],
    );

    // 加载 WebAssembly 运行时与呆猫八条 Live2D 模型。
    useEffect(() => {
        if (collapsed) {
            setReady(false);

            return undefined;
        }

        const canvas = canvasRef.current;

        if (!canvas) {
            return undefined;
        }

        let cancelled = false;
        setReady(false);
        setNapping(false);

        const baseUrl = import.meta.env.BASE_URL;
        const query = `?v=${BATIAO_ASSET_VERSION}`;
        const wasmUrl = `${baseUrl}live2d/batiao/p2l_runtime.wasm${query}`;
        const rigUrl = `${baseUrl}live2d/batiao/layout.p2lrt${query}`;

        const loadPlayer = async () => {
            try {
                const instance = await P2LPlayer.create(canvas, wasmUrl, rigUrl);

                if (cancelled) {
                    instance.stop();

                    return;
                }

                instance.view.zoom = 1.02;
                instance.expression('Normal');
                instance.play('Idle');
                playerRef.current = instance;
                setReady(true);
            } catch (error) {
                console.error('Failed to load batiao Live2D model:', error);
            }
        };

        void loadPlayer();

        return () => {
            cancelled = true;

            if (idleTimerRef.current) {
                window.clearTimeout(idleTimerRef.current);
            }

            if (playerRef.current) {
                playerRef.current.stop();
                playerRef.current = null;
            }
        };
    }, [collapsed]);

    // 鼠标在页面移动时：平滑转动眼珠并带动头部微微跟随。
    useEffect(() => {
        if (collapsed || !ready) {
            return undefined;
        }

        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

        if (reducedMotion.matches) {
            return undefined;
        }

        let rafId = 0;

        const tickGaze = () => {
            const player = playerRef.current;

            if (player) {
                const cur = gazeCurrentRef.current;
                const tgt = gazeTargetRef.current;
                cur.x += (tgt.x - cur.x) * 0.14;
                cur.y += (tgt.y - cur.y) * 0.14;
                player.setParameter('ParamEyeBallX', cur.x);
                player.setParameter('ParamEyeBallY', cur.y);
                player.setParameter('ParamAngleX', cur.x * 20);
                player.setParameter('ParamAngleY', cur.y * 18);
                player.setParameter('ParamAngleZ', cur.x * -5);
            }

            rafId = window.requestAnimationFrame(tickGaze);
        };

        const handlePointerMove = (event: PointerEvent) => {
            const canvas = canvasRef.current;

            if (!canvas) {
                return;
            }

            const rect = canvas.getBoundingClientRect();
            const centerX = rect.left + rect.width * 0.52;
            const centerY = rect.top + rect.height * 0.54;

            gazeTargetRef.current = {
                x: Math.max(-1, Math.min(1, (event.clientX - centerX) / 480)),
                y: Math.max(-1, Math.min(1, (centerY - event.clientY) / 400)),
            };
        };

        const handlePointerLeave = () => {
            gazeTargetRef.current = { x: 0, y: 0 };
        };

        rafId = window.requestAnimationFrame(tickGaze);
        window.addEventListener('pointermove', handlePointerMove, { passive: true });
        document.addEventListener('mouseleave', handlePointerLeave);

        return () => {
            window.cancelAnimationFrame(rafId);
            window.removeEventListener('pointermove', handlePointerMove);
            document.removeEventListener('mouseleave', handlePointerLeave);
        };
    }, [collapsed, ready]);

    // 承接全站空闲状态：仅在 buddy.sleeping 发生状态切换时进入/退出自动打盹，不干扰手动点击“打盹”。
    useEffect(() => {
        const player = playerRef.current;

        if (!player || !ready) {
            return;
        }

        const wasSleeping = prevBuddySleepingRef.current;
        prevBuddySleepingRef.current = buddy.sleeping;

        if (buddy.sleeping && !wasSleeping) {
            if (idleTimerRef.current) {
                window.clearTimeout(idleTimerRef.current);
            }

            setNapping(true);
            showBubble(NAP_BUBBLE_LINE, true);
            player.expression('Sleepy');
            player.play('Sleepy');

            return;
        }

        if (!buddy.sleeping && wasSleeping) {
            setNapping(false);
            setManualBubble('');
            player.expression('Normal');
            player.play('Idle');
        }
    }, [buddy.sleeping, ready, showBubble]);

    useEffect(() => {
        if (buddy.waving && ready && !napping) {
            triggerClip('Happy', undefined, 'Happy');
        }
    }, [buddy.waving, napping, ready, triggerClip]);

    useEffect(() => {
        return () => {
            if (bubbleTimerRef.current) {
                window.clearTimeout(bubbleTimerRef.current);
            }

            if (rapidClickResetTimerRef.current) {
                window.clearTimeout(rapidClickResetTimerRef.current);
            }
        };
    }, []);

    const handleCanvasTap = (event: ReactPointerEvent<HTMLCanvasElement>) => {
        const player = playerRef.current;

        if (!player) {
            return;
        }

        const hit = player.hitTest(event.clientX, event.clientY);
        rapidClickCountRef.current += 1;

        if (rapidClickResetTimerRef.current) {
            window.clearTimeout(rapidClickResetTimerRef.current);
        }

        rapidClickResetTimerRef.current = window.setTimeout(() => {
            rapidClickCountRef.current = 0;
        }, RAPID_CLICK_DEBOUNCE_MS);

        if (rapidClickCountRef.current > RAPID_CLICK_SHOCK_THRESHOLD) {
            triggerClip('Shocked', '喵呜！！别戳那么快，小咪瞳孔地震啦！', 'Shocked');

            return;
        }

        if (hit === 'HitAreaTail') {
            triggerClip('Happy', '呆毛小尾巴摇一摇～今天心情超好！', 'Happy');

            return;
        }

        triggerClip('Happy', '喵呜～眼睛亮晶晶！贴贴～', 'Happy');
    };

    const handleToggleCollapse = (nextCollapsed: boolean) => {
        setCollapsed(nextCollapsed);

        try {
            window.localStorage.setItem(STORAGE_COLLAPSED_KEY, nextCollapsed ? '1' : '0');
        } catch {
            // 忽略隐私模式下的存储异常
        }

        if (!nextCollapsed) {
            showBubble('喵～小咪爬回来啦！');
        }
    };

    if (collapsed) {
        return (
            <aside className={styles.dock} aria-label={MASCOT_LABEL}>
                <button
                    type="button"
                    className={styles.restorePill}
                    onClick={() => handleToggleCollapse(false)}
                >
                    <span className={styles.dot} aria-hidden="true" />
                    <span>召唤小咪</span>
                </button>
            </aside>
        );
    }

    // 打盹状态下固定保持打盹台词，不随页面光标或板块滚动切换。
    const activeBubble = napping
        ? manualBubble || NAP_BUBBLE_LINE
        : manualBubble || (buddy.speaking ? buddy.speech : '');

    return (
        <aside className={styles.dock} aria-label={MASCOT_LABEL}>
            {activeBubble ? (
                <div className={styles.bubble} role="status" aria-live="polite">
                    {activeBubble}
                </div>
            ) : null}

            <div
                className={styles.stageWrap}
                data-cursor="戳戳小咪"
                title="点点小咪的耳朵、头顶小尾巴或圆脸蛋试试！"
            >
                <canvas ref={canvasRef} className={styles.canvas} onPointerDown={handleCanvasTap} />
            </div>

            <div className={`${styles.toolbar}${ready ? '' : ` ${styles.toolbarVisible}`}`}>
                <button
                    type="button"
                    className={styles.toolBtn}
                    onClick={() =>
                        triggerClip('Happy', '喵呜～！小咪超开心，星星眼亮晶晶！', 'Happy')
                    }
                >
                    开心
                </button>
                <button
                    type="button"
                    className={styles.toolBtn}
                    onClick={() =>
                        triggerClip('Shocked', '瞳孔地震！！小咪呆住了…', 'Shocked')
                    }
                >
                    震惊
                </button>
                <button
                    type="button"
                    className={styles.toolBtn}
                    onClick={() =>
                        napping
                            ? triggerClip('Idle', '呼～睡醒啦，继续陪你摸鱼！', 'Normal')
                            : triggerClip('Sleepy', NAP_BUBBLE_LINE, 'Sleepy', true)
                    }
                >
                    {napping ? '叫醒' : '打盹'}
                </button>
                <button
                    type="button"
                    className={styles.toolBtn}
                    onClick={() => handleToggleCollapse(true)}
                    aria-label={`收起${MASCOT_LABEL}`}
                >
                    收起
                </button>
            </div>
        </aside>
    );
}
