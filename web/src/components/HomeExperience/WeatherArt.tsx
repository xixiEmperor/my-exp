import { useId } from 'react';

export type WeatherKind = 'unknown' | 'sun' | 'partly' | 'cloud' | 'rain' | 'snow' | 'storm' | 'fog';

interface WeatherArtProps {
    kind: WeatherKind;
}

const CLOUD_PATH =
    'M22 46H57C64.2 46 69.5 40.8 69.5 34.4C69.5 28.6 65.1 23.9 59.4 23.1C57.6 15.6 50.9 10.5 43 10.5C34.2 10.5 27 17.1 26.1 25.6C20.2 26.2 15.5 31 15.5 36.8C15.5 42 18.4 46 22 46Z';

const SMALL_CLOUD_PATH =
    'M24 44H56C62.2 44 67 39.4 67 33.7C67 28.6 63.2 24.4 58.2 23.7C56.6 17.2 50.8 12.8 44 12.8C36.4 12.8 30.2 18.5 29.4 25.8C24.3 26.3 20.2 30.5 20.2 35.6C20.2 40.3 21.8 44 24 44Z';

// 天气图形由 React 按严格枚举值直接渲染，避免 <use> Shadow DOM 阻断样式，也不注入任意 HTML。
export default function WeatherArt({ kind }: WeatherArtProps) {
    const uid = useId().replace(/:/g, '');
    const id = (name: string) => `wa-${uid}-${name}`;

    return (
        <svg viewBox="0 0 80 64" focusable="false" aria-hidden="true">
            <defs>
                <radialGradient id={id('sun-glow')} cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#fde047" stopOpacity="0.55" />
                    <stop offset="65%" stopColor="#f59e0b" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                </radialGradient>
                <linearGradient id={id('sun-core')} x1="20%" y1="12%" x2="82%" y2="88%">
                    <stop offset="0%" stopColor="#fef08a" />
                    <stop offset="52%" stopColor="#fbbf24" />
                    <stop offset="100%" stopColor="#f59e0b" />
                </linearGradient>
                <linearGradient id={id('cloud-light')} x1="18%" y1="8%" x2="82%" y2="95%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="58%" stopColor="#eef3f9" />
                    <stop offset="100%" stopColor="#d7e1ee" />
                </linearGradient>
                <linearGradient id={id('cloud-back')} x1="20%" y1="10%" x2="80%" y2="92%">
                    <stop offset="0%" stopColor="#dce5f0" />
                    <stop offset="100%" stopColor="#9fb0c6" />
                </linearGradient>
                <linearGradient id={id('cloud-rain')} x1="18%" y1="8%" x2="82%" y2="95%">
                    <stop offset="0%" stopColor="#f1f5f9" />
                    <stop offset="55%" stopColor="#cbd5e1" />
                    <stop offset="100%" stopColor="#94a3b8" />
                </linearGradient>
                <linearGradient id={id('cloud-storm')} x1="16%" y1="6%" x2="84%" y2="96%">
                    <stop offset="0%" stopColor="#cbd5e1" />
                    <stop offset="52%" stopColor="#7b8ba1" />
                    <stop offset="100%" stopColor="#475569" />
                </linearGradient>
                <linearGradient id={id('rain-drop')} x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#7dd3fc" />
                    <stop offset="100%" stopColor="#2563eb" />
                </linearGradient>
                <linearGradient id={id('bolt')} x1="25%" y1="0%" x2="75%" y2="100%">
                    <stop offset="0%" stopColor="#fef9c3" />
                    <stop offset="48%" stopColor="#facc15" />
                    <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
                <linearGradient id={id('fog-bar')} x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="#94a3b8" stopOpacity="0.12" />
                    <stop offset="30%" stopColor="#cbd5e1" stopOpacity="0.95" />
                    <stop offset="70%" stopColor="#cbd5e1" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.12" />
                </linearGradient>
            </defs>

            {kind === 'sun' && (
                <g className="wa-scene wa-scene-sun">
                    <circle
                        className="wa-sun-halo"
                        cx="40"
                        cy="32"
                        r="28"
                        fill={`url(#${id('sun-glow')})`}
                    />
                    <g className="wa-sun-rays" stroke="#fbbf24" strokeWidth="2.8" strokeLinecap="round">
                        <line x1="40" y1="6" x2="40" y2="12" />
                        <line x1="40" y1="52" x2="40" y2="58" />
                        <line x1="14" y1="32" x2="20" y2="32" />
                        <line x1="60" y1="32" x2="66" y2="32" />
                        <line x1="21.6" y1="13.6" x2="25.8" y2="17.8" />
                        <line x1="54.2" y1="46.2" x2="58.4" y2="50.4" />
                        <line x1="21.6" y1="50.4" x2="25.8" y2="46.2" />
                        <line x1="54.2" y1="17.8" x2="58.4" y2="13.6" />
                    </g>
                    <circle
                        cx="40"
                        cy="32"
                        r="14.5"
                        fill={`url(#${id('sun-core')})`}
                        stroke="#f59e0b"
                        strokeOpacity="0.45"
                        strokeWidth="1"
                    />
                    <path
                        d="M32.5 25.5C34.8 22.4 38.8 21 42.6 21.8"
                        fill="none"
                        stroke="#ffffff"
                        strokeOpacity="0.7"
                        strokeWidth="2.2"
                        strokeLinecap="round"
                    />
                </g>
            )}

            {(kind === 'partly' || kind === 'unknown') && (
                <g className="wa-scene wa-scene-partly">
                    <g transform="translate(12, -7)">
                        <circle
                            className="wa-sun-halo"
                            cx="40"
                            cy="30"
                            r="20"
                            fill={`url(#${id('sun-glow')})`}
                        />
                        <g
                            className="wa-sun-rays-small"
                            stroke="#fbbf24"
                            strokeWidth="2.2"
                            strokeLinecap="round"
                        >
                            <line x1="40" y1="13" x2="40" y2="16.5" />
                            <line x1="57" y1="30" x2="53.5" y2="30" />
                            <line x1="52" y1="18" x2="49.5" y2="20.5" />
                            <line x1="28" y1="18" x2="30.5" y2="20.5" />
                            <line x1="52" y1="42" x2="49.5" y2="39.5" />
                        </g>
                        <circle cx="40" cy="30" r="10.5" fill={`url(#${id('sun-core')})`} />
                        <path
                            d="M35 25.5C36.6 23.4 39.4 22.5 42 23.1"
                            fill="none"
                            stroke="#ffffff"
                            strokeOpacity="0.65"
                            strokeWidth="1.7"
                            strokeLinecap="round"
                        />
                    </g>
                    <g className="wa-cloud-float" transform="translate(-5, 9) scale(0.92)">
                        <path
                            d={CLOUD_PATH}
                            fill={`url(#${id('cloud-light')})`}
                            stroke="#94a3b8"
                            strokeOpacity="0.4"
                            strokeWidth="1.2"
                        />
                        <path
                            d="M31 23C34.2 17.4 40.6 14.5 46.8 15.8"
                            fill="none"
                            stroke="#ffffff"
                            strokeOpacity="0.85"
                            strokeWidth="2"
                            strokeLinecap="round"
                        />
                    </g>
                </g>
            )}

            {kind === 'cloud' && (
                <g className="wa-scene wa-scene-cloud">
                    <g className="wa-cloud-back" transform="translate(10, -4) scale(0.84)">
                        <path
                            d={CLOUD_PATH}
                            fill={`url(#${id('cloud-back')})`}
                            stroke="#64748b"
                            strokeOpacity="0.3"
                            strokeWidth="1.2"
                        />
                    </g>
                    <g className="wa-cloud-float" transform="translate(-4, 7) scale(0.95)">
                        <path
                            d={CLOUD_PATH}
                            fill={`url(#${id('cloud-light')})`}
                            stroke="#94a3b8"
                            strokeOpacity="0.42"
                            strokeWidth="1.2"
                        />
                        <path
                            d="M31 23C34.2 17.4 40.6 14.5 46.8 15.8"
                            fill="none"
                            stroke="#ffffff"
                            strokeOpacity="0.85"
                            strokeWidth="2"
                            strokeLinecap="round"
                        />
                    </g>
                </g>
            )}

            {kind === 'rain' && (
                <g className="wa-scene wa-scene-rain">
                    <g className="wa-cloud-float" transform="translate(-2, -3) scale(0.95)">
                        <path
                            d={SMALL_CLOUD_PATH}
                            fill={`url(#${id('cloud-rain')})`}
                            stroke="#64748b"
                            strokeOpacity="0.38"
                            strokeWidth="1.2"
                        />
                        <path
                            d="M33 23.5C35.8 18.6 41.4 16.2 46.8 17.4"
                            fill="none"
                            stroke="#ffffff"
                            strokeOpacity="0.7"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                        />
                    </g>
                    <g stroke={`url(#${id('rain-drop')})`} strokeWidth="2.6" strokeLinecap="round">
                        <line className="wa-rain-drop wa-drop-1" x1="27" y1="44" x2="23.5" y2="53" />
                        <line className="wa-rain-drop wa-drop-2" x1="38" y1="46" x2="34.5" y2="55" />
                        <line className="wa-rain-drop wa-drop-3" x1="49" y1="44" x2="45.5" y2="53" />
                        <line className="wa-rain-drop wa-drop-4" x1="59" y1="46" x2="55.5" y2="55" />
                    </g>
                </g>
            )}

            {kind === 'snow' && (
                <g className="wa-scene wa-scene-snow">
                    <g className="wa-cloud-float" transform="translate(-2, -4) scale(0.95)">
                        <path
                            d={SMALL_CLOUD_PATH}
                            fill={`url(#${id('cloud-light')})`}
                            stroke="#94a3b8"
                            strokeOpacity="0.4"
                            strokeWidth="1.2"
                        />
                        <path
                            d="M33 23.5C35.8 18.6 41.4 16.2 46.8 17.4"
                            fill="none"
                            stroke="#ffffff"
                            strokeOpacity="0.85"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                        />
                    </g>
                    <g stroke="#7dd3fc" strokeWidth="1.8" strokeLinecap="round">
                        <g className="wa-snow-flake wa-flake-1" transform="translate(26, 50)">
                            <line x1="0" y1="-4.5" x2="0" y2="4.5" />
                            <line x1="-3.9" y1="-2.25" x2="3.9" y2="2.25" />
                            <line x1="-3.9" y1="2.25" x2="3.9" y2="-2.25" />
                        </g>
                        <g className="wa-snow-flake wa-flake-2" transform="translate(41, 53)">
                            <line x1="0" y1="-4.5" x2="0" y2="4.5" />
                            <line x1="-3.9" y1="-2.25" x2="3.9" y2="2.25" />
                            <line x1="-3.9" y1="2.25" x2="3.9" y2="-2.25" />
                        </g>
                        <g className="wa-snow-flake wa-flake-3" transform="translate(56, 49)">
                            <line x1="0" y1="-4.5" x2="0" y2="4.5" />
                            <line x1="-3.9" y1="-2.25" x2="3.9" y2="2.25" />
                            <line x1="-3.9" y1="2.25" x2="3.9" y2="-2.25" />
                        </g>
                    </g>
                </g>
            )}

            {kind === 'storm' && (
                <g className="wa-scene wa-scene-storm">
                    <g className="wa-cloud-float" transform="translate(-2, -5) scale(0.95)">
                        <path
                            d={SMALL_CLOUD_PATH}
                            fill={`url(#${id('cloud-storm')})`}
                            stroke="#334155"
                            strokeOpacity="0.45"
                            strokeWidth="1.2"
                        />
                        <path
                            d="M33 23.5C35.8 18.6 41.4 16.2 46.8 17.4"
                            fill="none"
                            stroke="#e2e8f0"
                            strokeOpacity="0.45"
                            strokeWidth="1.6"
                            strokeLinecap="round"
                        />
                    </g>
                    <g stroke={`url(#${id('rain-drop')})`} strokeWidth="2.2" strokeLinecap="round">
                        <line className="wa-rain-drop wa-drop-1" x1="25" y1="43" x2="22" y2="51" />
                        <line className="wa-rain-drop wa-drop-3" x1="56" y1="43" x2="53" y2="51" />
                    </g>
                    <path
                        className="wa-bolt"
                        d="M42.5 34L33.5 47H40.5L36.8 59.5L49.5 43.5H42.2L46.5 34Z"
                        fill={`url(#${id('bolt')})`}
                        stroke="#f59e0b"
                        strokeOpacity="0.6"
                        strokeWidth="0.9"
                        strokeLinejoin="round"
                    />
                </g>
            )}

            {kind === 'fog' && (
                <g className="wa-scene wa-scene-fog">
                    <g className="wa-cloud-float" transform="translate(-2, -5) scale(0.92)">
                        <path
                            d={SMALL_CLOUD_PATH}
                            fill={`url(#${id('cloud-light')})`}
                            stroke="#94a3b8"
                            strokeOpacity="0.35"
                            strokeWidth="1.2"
                        />
                    </g>
                    <g stroke={`url(#${id('fog-bar')})`} strokeWidth="3.2" strokeLinecap="round">
                        <line className="wa-fog-line wa-fog-1" x1="16" y1="44" x2="62" y2="44" />
                        <line className="wa-fog-line wa-fog-2" x1="22" y1="51" x2="66" y2="51" />
                        <line className="wa-fog-line wa-fog-3" x1="14" y1="58" x2="56" y2="58" />
                    </g>
                </g>
            )}
        </svg>
    );
}
