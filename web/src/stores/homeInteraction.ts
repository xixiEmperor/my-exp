import { create } from 'zustand';
import type { WeatherReading } from '../types/home';

const WEATHER_STORAGE_KEY = 'home_weather_snapshot';
const WEATHER_CACHE_TTL_MS = 2 * 60 * 60 * 1000; // 2 小时内自动恢复上次天气，随时可手动点击刷新
const DEFAULT_WEATHER_STATUS = '点击后才会获取当前位置与实况天气。';

interface StoredWeatherSnapshot {
    reading: WeatherReading;
    status: string;
    weatherIndex: number;
    savedAt: number;
}

function readStoredWeather(): {
    reading: WeatherReading | null;
    status: string;
    weatherIndex: number;
} {
    try {
        const raw = globalThis.localStorage?.getItem(WEATHER_STORAGE_KEY);
        if (!raw) {
            return { reading: null, status: DEFAULT_WEATHER_STATUS, weatherIndex: 0 };
        }

        const parsed = JSON.parse(raw) as Partial<StoredWeatherSnapshot>;
        const expired =
            typeof parsed.savedAt !== 'number' ||
            Date.now() - parsed.savedAt > WEATHER_CACHE_TTL_MS;

        if (expired || !parsed.reading || typeof parsed.reading.weatherCode !== 'number') {
            globalThis.localStorage?.removeItem(WEATHER_STORAGE_KEY);
            return { reading: null, status: DEFAULT_WEATHER_STATUS, weatherIndex: 0 };
        }

        return {
            reading: parsed.reading,
            status: typeof parsed.status === 'string' ? parsed.status : DEFAULT_WEATHER_STATUS,
            weatherIndex:
                typeof parsed.weatherIndex === 'number' &&
                parsed.weatherIndex >= -1 &&
                parsed.weatherIndex <= 3
                    ? parsed.weatherIndex
                    : 0,
        };
    } catch {
        return { reading: null, status: DEFAULT_WEATHER_STATUS, weatherIndex: 0 };
    }
}

function persistWeatherSnapshot(reading: WeatherReading, status: string, weatherIndex: number) {
    try {
        // 持久化时抹去精确经纬度，仅保留展示用城市与实况天气字段。
        const sanitizedReading: WeatherReading = {
            ...reading,
            coordinates: '',
        };
        const payload: StoredWeatherSnapshot = {
            reading: sanitizedReading,
            status,
            weatherIndex,
            savedAt: Date.now(),
        };
        globalThis.localStorage?.setItem(WEATHER_STORAGE_KEY, JSON.stringify(payload));
    } catch {
        // 忽略隐私模式或存储配额异常。
    }
}

const initialWeather = readStoredWeather();

interface HomeInteractionState {
    weatherIndex: number;
    weatherReading: WeatherReading | null;
    weatherStatus: string;
    setWeatherIndex: (index: number) => void;
    setWeatherSnapshot: (reading: WeatherReading, status: string, weatherIndex: number) => void;
    setWeatherStatus: (status: string) => void;
    headerHeight: number;
    setHeaderHeight: (height: number) => void;
    activeSection: string;
    reaction: { key: string; priority: number; sequence: number };
    spinning: boolean;
    announcement: string;
    lastAnnouncement: number;
    actions: Record<string, (() => void | Promise<void>) | undefined>;
    setActiveSection: (section: string) => void;
    react: (key: string, priority?: number) => void;
    setSpinning: (spinning: boolean) => void;
    announce: (message: string) => void;
    registerAction: (name: string, action: () => void | Promise<void>) => () => void;
}

// 跨组件只共享交互意图与全局天气实况，切路由或刷新时保持一致。
export const useHomeInteraction = create<HomeInteractionState>((set, get) => ({
    weatherIndex: initialWeather.weatherIndex,
    weatherReading: initialWeather.reading,
    weatherStatus: initialWeather.status,
    setWeatherIndex: (weatherIndex) => set({ weatherIndex }),
    setWeatherSnapshot: (weatherReading, weatherStatus, weatherIndex) => {
        persistWeatherSnapshot(weatherReading, weatherStatus, weatherIndex);
        set({ weatherReading, weatherStatus, weatherIndex });
    },
    setWeatherStatus: (weatherStatus) => set({ weatherStatus }),
    headerHeight: 94,
    setHeaderHeight: (headerHeight) => set({ headerHeight }),
    activeSection: 'home',
    reaction: { key: 'main', priority: 0, sequence: 0 },
    spinning: false,
    announcement: '',
    lastAnnouncement: 0,
    actions: {},
    setActiveSection: (activeSection) => set({ activeSection }),
    react: (key, priority = 2) =>
        set((state) => ({ reaction: { key, priority, sequence: state.reaction.sequence + 1 } })),
    setSpinning: (spinning) => {
        if (get().spinning !== spinning) set({ spinning });
    },
    announce: (announcement) => {
        const now = Date.now();

        if (now - get().lastAnnouncement < 4000) return;

        set({ announcement, lastAnnouncement: now });
    },
    registerAction: (name, action) => {
        set((state) => ({ actions: { ...state.actions, [name]: action } }));

        return () => {
            if (get().actions[name] !== action) return;

            set((state) => ({ actions: { ...state.actions, [name]: undefined } }));
        };
    },
}));
