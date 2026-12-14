import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  Activity,
  ArrowRight,
  Battery,
  Camera,
  Compass,
  Cpu,
  HardDrive,
  Monitor,
  QrCode,
  RefreshCw,
  Settings,
  Shield,
  Smartphone,
  Wifi,
  Zap,
} from 'lucide-react';
import {ConnectPhoneModal} from './components/ConnectPhoneModal';
import {QuickTestView} from './components/QuickTestView';
import {SettingsModal} from './components/SettingsModal';
import {
  BatteryView,
  BenchmarksView,
  DiagnosticsView,
  DisplayView,
  MediaView,
  NetworkView,
  SecurityView,
  SensorsView,
  StorageView,
} from './components/SubViews';
import {DotMeter, FpsHistoryChart, RadialGauge} from './components/TelemetryCharts';
import {formatBytesMb, formatDuration, useTelemetry} from './hooks/useTelemetry';
import type {UserPrefs, ViewId} from './types/telemetry';

const PREFS_KEY = 'openphone_live_prefs_v1';

interface PixelPattern {
  label: string;
  style: React.CSSProperties;
}

const PIXEL_PATTERNS: PixelPattern[] = [
  {label: 'Pure Red (Subpixel check)', style: {backgroundColor: '#ef4444'}},
  {label: 'Pure Green (Subpixel check)', style: {backgroundColor: '#22c55e'}},
  {label: 'Pure Blue (Subpixel check)', style: {backgroundColor: '#3b82f6'}},
  {label: 'Pure White (Tint & Dead pixels)', style: {backgroundColor: '#ffffff'}},
  {label: 'Pure Black (Backlight bleed)', style: {backgroundColor: '#000000'}},
  {label: '50% Grey (OLED burn-in & banding)', style: {backgroundColor: '#808080'}},
  {
    label: 'Grayscale Gradient (Color banding)',
    style: {backgroundImage: 'linear-gradient(90deg, #000000 0%, #ffffff 100%)'},
  },
  {
    label: 'Alignment & Sharpness Grid',
    style: {
      backgroundColor: '#0b0e0b',
      backgroundImage:
        'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
      backgroundSize: '32px 32px',
    },
  },
];

function loadInitialPrefs(): UserPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    return {
      themeMode: raw.themeMode === 'dark' ? 'dark' : 'light',
      textScale: typeof raw.textScale === 'number' && raw.textScale >= 0.8 && raw.textScale <= 1.4 ? raw.textScale : 1,
    };
  } catch {
    return {themeMode: 'light', textScale: 1};
  }
}

function getInitialView(): ViewId {
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get('quicktest') === '1') return 'quicktest';
  } catch {
    // Ignore URL parse error
  }
  return 'dashboard';
}

function formatSessionUptime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `Session ${m}m ${s}s` : `Session ${s}s`;
}

export default function App() {
  const [view, setView] = useState<ViewId>(getInitialView);
  const [prefs, setPrefs] = useState<UserPrefs>(loadInitialPrefs);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [connectOpen, setConnectOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pixelIdx, setPixelIdx] = useState<number | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const {
    telemetry,
    frameSnapshot,
    permissionEntries,
    requestingKey,
    diagnostics,
    refreshAllProbes,
    refreshBattery,
    readStorage,
    refreshNetwork,
    readMediaDevices,
    readPermissions,
    testGps,
    requestPersistentStorage,
    requestPermission,
    requestAllMissingPermissions,
  } = useTelemetry(showToast);

  useEffect(() => {
    document.documentElement.style.setProperty('--scale', String(prefs.textScale));
    document.documentElement.classList.toggle('dark', prefs.themeMode === 'dark');
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage write failure
    }
  }, [prefs]);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      document.removeEventListener('fullscreenchange', onFs);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const navigate = useCallback((next: ViewId) => {
    setView(next);
    window.scrollTo({top: 0, behavior: 'instant' as ScrollBehavior});
  }, []);

  const toggleFullscreen = useCallback(() => {
    setSettingsOpen(false);
    if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else if (document.exitFullscreen) {
      document.exitFullscreen().catch(() => {});
    }
  }, []);

  const clearLocalPrefs = useCallback(() => {
    try {
      localStorage.removeItem(PREFS_KEY);
    } catch {
      // Ignore
    }
    setPrefs({themeMode: 'light', textScale: 1});
    showToast('App local preferences cleared');
  }, [showToast]);

  const advancePixelTest = useCallback(() => {
    setPixelIdx((prev) => {
      if (prev == null) return null;
      const next = prev + 1;
      if (next >= PIXEL_PATTERNS.length) {
        showToast('Display pattern check complete');
        return null;
      }
      return next;
    });
  }, [showToast]);

  const netSummary = telemetry.online
    ? `${telemetry.netEff || telemetry.netType}${telemetry.downlink != null ? ` · ${telemetry.downlink} Mbps` : ''}`
    : 'Offline';

  const batState =
    telemetry.batteryLevel != null
      ? telemetry.charging
        ? `Charging${formatDuration(telemetry.chargingTime) ? ` · ${formatDuration(telemetry.chargingTime)} left` : ''}`
        : `Discharging${formatDuration(telemetry.dischargingTime) ? ` · ${formatDuration(telemetry.dischargingTime)} left` : ''}`
      : 'Battery API restricted in this browser';

  const head1 = !telemetry.online
    ? 'Network offline'
    : telemetry.batteryLevel != null && telemetry.batteryLevel <= 15 && !telemetry.charging
      ? 'Low battery'
      : 'This phone';

  const head2 = !telemetry.online
    ? 'check connection'
    : telemetry.batteryLevel != null && telemetry.batteryLevel <= 15 && !telemetry.charging
      ? 'connect charger'
      : 'live telemetry';

  const storagePct =
    telemetry.storageQuotaMb && telemetry.storageUsageMb != null
      ? Math.min(100, Math.round((telemetry.storageUsageMb / telemetry.storageQuotaMb) * 100))
      : 0;

  const heapRatio =
    frameSnapshot.heapLimitMb && frameSnapshot.heapUsedMb != null
      ? frameSnapshot.heapUsedMb / frameSnapshot.heapLimitMb
      : telemetry.ramGb
        ? Math.min(1, telemetry.ramGb / 16)
        : 0;

  const grantedPermsCount = permissionEntries.filter((p) => p.state === 'granted').length;

  const hardwareTests: Array<{
    id: ViewId;
    title: string;
    subtitle: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'quicktest',
      title: '60-Second Quick Phone Test',
      subtitle: 'Auto CPU/GPU/ping scan + interactive full-device QC checklist',
      icon: <Zap className="w-[19px] h-[19px]" />,
    },
    {
      id: 'benchmarks',
      title: 'Benchmarks, Keys & Hardware Lab',
      subtitle: 'CPU score, WebGL2 audit, physical keys, controllers & share',
      icon: <Cpu className="w-[19px] h-[19px]" />,
    },
    {
      id: 'display',
      title: 'Display, Touch, Audio & Haptics',
      subtitle: '8-pattern burn-in check, digitizer grid, speakers & Wake Lock',
      icon: <Monitor className="w-[19px] h-[19px]" />,
    },
    {
      id: 'media',
      title: 'Camera, Flashlight & Microphone',
      subtitle: 'Front/rear lenses, torch, snapshot & 2.5s voice loopback',
      icon: <Camera className="w-[19px] h-[19px]" />,
    },
    {
      id: 'sensors',
      title: 'Sensors, IMU & Spirit Level',
      subtitle: 'Accelerometer, gyroscope, compass & live gravity check',
      icon: <Compass className="w-[19px] h-[19px]" />,
    },
    {
      id: 'network',
      title: 'Network, Ping, GPS & Radios',
      subtitle: 'Live ping/jitter test, BLE & NFC scanner, GNSS lock',
      icon: <Wifi className="w-[19px] h-[19px]" />,
    },
    {
      id: 'battery',
      title: 'Battery & Power',
      subtitle: 'Live charge level, state & time remaining',
      icon: <Battery className="w-[19px] h-[19px]" />,
    },
    {
      id: 'storage',
      title: 'Storage, Persistence & I/O Speed',
      subtitle: 'Quota estimate, persistent storage & 64 KB R/W check',
      icon: <HardDrive className="w-[19px] h-[19px]" />,
    },
    {
      id: 'security',
      title: 'Environment & Permissions',
      subtitle: `${grantedPermsCount}/${permissionEntries.length} granted · HTTPS secure context & WebGL`,
      icon: <Shield className="w-[19px] h-[19px]" />,
    },
    {
      id: 'diagnostics',
      title: 'Full Hardware Report',
      subtitle: 'Verify all available APIs & export .txt / .json report',
      icon: <Activity className="w-[19px] h-[19px]" />,
    },
  ];

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      {isFullscreen && (
        <button
          type="button"
          onClick={() => document.exitFullscreen?.().catch(() => {})}
          className="fixed top-3 right-3 z-50 min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--surface)] border border-[var(--border)] shadow-lg cursor-pointer">
          Exit Full Screen
        </button>
      )}

      <main className="max-w-5xl mx-auto px-4 sm:px-6 pt-3.5 pb-12">
        {view === 'dashboard' && (
          <>
            {/* Top Bar */}
            <header className="sticky top-0 z-30 bg-[var(--bg)]/95 backdrop-blur-sm flex items-center justify-between gap-4 py-2.5 mb-4">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-full bg-[#171b17] border border-white/10 flex items-center justify-center text-[var(--green)] shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="block text-xs text-[var(--text-muted)] truncate">
                    {telemetry.platform}
                    {telemetry.osVersion ? ` ${telemetry.osVersion}` : ''}
                  </span>
                  <span className="block text-base font-bold tracking-tight truncate">
                    {telemetry.deviceName}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setConnectOpen(true)}
                  className="min-h-[44px] px-3.5 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap">
                  <QrCode className="w-4 h-4" />
                  <span className="hidden sm:inline">Connect Phone</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void refreshAllProbes().then(() => showToast('Telemetry refreshed'));
                  }}
                  aria-label="Refresh telemetry"
                  className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer">
                  <RefreshCw className="w-[18px] h-[18px]" />
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsOpen(true)}
                  aria-label="Settings and permissions"
                  className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer">
                  <Settings className="w-[18px] h-[18px]" />
                </button>
              </div>
            </header>

            {/* Hero heading & quiet unboxed metadata */}
            <div className="flex flex-wrap items-end justify-between gap-4 mb-5">
              <div>
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-[1.08] text-balance">
                  {head1}
                  <span className="block text-[var(--text-muted)] font-semibold">{head2}</span>
                </h1>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 mt-3 text-xs font-medium text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5 text-[var(--text)]">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        telemetry.online ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                    />
                    {telemetry.online ? 'Online' : 'Offline'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{formatSessionUptime(frameSnapshot.sessionSec)}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">{netSummary}</span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer font-semibold">
                    Permissions ({grantedPermsCount}/{permissionEntries.length})
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate('quicktest')}
                className="min-h-[46px] px-5 py-2.5 rounded-2xl text-sm font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 active:scale-[0.98] inline-flex items-center gap-2 shadow-sm transition-all cursor-pointer whitespace-nowrap">
                <Zap className="w-4 h-4" />
                Start Quick Phone Test
              </button>
            </div>

            {/* Responsive 2-column grid on lg, single-column mobile */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Left Primary Column */}
              <div className="lg:col-span-7 space-y-4">
                {/* PCB Hero Card */}
                <section className="pcb-card">
                  <div className="flex items-center justify-between gap-3 mb-3.5">
                    <div className="inline-flex items-center gap-2 text-xs font-mono-tabular tracking-wider uppercase text-[#b7d7c2]">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          telemetry.batteryLevel != null ? 'bg-[#2ecc71]' : 'bg-amber-400'
                        }`}
                      />
                      Live Battery &amp; Hardware
                    </div>
                    <div className="grid grid-cols-6 gap-1" aria-hidden="true">
                      {Array.from({length: 12}, (_, i) => (
                        <span key={i} className="w-[5px] h-[5px] rounded-[1.5px] bg-[#d9b85b] opacity-85" />
                      ))}
                    </div>
                  </div>

                  <div className="font-mono-tabular text-5xl font-bold tracking-tight leading-none">
                    {telemetry.batteryLevel != null ? (
                      <>
                        {telemetry.batteryLevel}
                        <span className="text-2xl text-[#8ab39a] font-medium">%</span>
                      </>
                    ) : (
                      <span className="text-2xl text-[#8ab39a] font-medium">N/A</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 mt-3">
                    <span
                      className={`text-xs font-medium ${
                        telemetry.batteryLevel != null && telemetry.batteryLevel <= 20
                          ? 'text-amber-300'
                          : 'text-[#7ee8a8]'
                      }`}>
                      {batState}
                    </span>
                    <span className="font-mono-tabular text-xs text-[#8fb59f]">
                      {telemetry.cores ? `${telemetry.cores} logical cores` : 'Cores N/A'}
                      {telemetry.ramGb ? ` · ~${telemetry.ramGb} GB RAM` : ''}
                    </span>
                  </div>

                  <div className="flex items-end justify-between gap-3 mt-6 relative z-10">
                    <div className="font-mono-tabular text-[11px] tracking-wider uppercase text-[#7ea38c] break-words">
                      {telemetry.gpu}
                    </div>
                    <div className="inline-flex items-center gap-1.5 font-mono-tabular text-[11px] tracking-wider text-[#a9e5be] shrink-0">
                      <span className="w-2 h-2 rounded-full bg-[#2ecc71]" />
                      LIVE
                    </div>
                  </div>

                  <svg
                    className="absolute bottom-0 left-0 right-0 h-[54px] pointer-events-none opacity-35"
                    viewBox="0 0 400 54"
                    preserveAspectRatio="none"
                    aria-hidden="true">
                    <path d="M0 16 H120 L146 42 H400" fill="none" stroke="#52d188" strokeWidth="1.3" />
                  </svg>
                </section>

                {/* Quick Actions */}
                <section className="grid grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => navigate('quicktest')}
                    className="surface-card hover:bg-[var(--surface-hover)] active:scale-[0.98] p-3.5 flex flex-col items-center justify-center gap-2 min-h-[88px] transition-all cursor-pointer">
                    <span className="w-10 h-10 rounded-full bg-[var(--green-bright)] text-[#072011] flex items-center justify-center">
                      <Zap className="w-[19px] h-[19px]" />
                    </span>
                    <span className="text-xs font-semibold whitespace-nowrap">Quick Test</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('display')}
                    className="surface-card hover:bg-[var(--surface-hover)] active:scale-[0.98] p-3.5 flex flex-col items-center justify-center gap-2 min-h-[88px] transition-all cursor-pointer">
                    <span className="w-10 h-10 rounded-full bg-[var(--surface-2)] flex items-center justify-center">
                      <Monitor className="w-[19px] h-[19px]" />
                    </span>
                    <span className="text-xs font-semibold whitespace-nowrap">Screen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('media')}
                    className="surface-card hover:bg-[var(--surface-hover)] active:scale-[0.98] p-3.5 flex flex-col items-center justify-center gap-2 min-h-[88px] transition-all cursor-pointer">
                    <span className="w-10 h-10 rounded-full bg-[var(--surface-2)] flex items-center justify-center">
                      <Camera className="w-[19px] h-[19px]" />
                    </span>
                    <span className="text-xs font-semibold whitespace-nowrap">Cam &amp; Mic</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setConnectOpen(true)}
                    className="surface-card hover:bg-[var(--surface-hover)] active:scale-[0.98] p-3.5 flex flex-col items-center justify-center gap-2 min-h-[88px] transition-all cursor-pointer">
                    <span className="w-10 h-10 rounded-full bg-[var(--surface-2)] flex items-center justify-center">
                      <QrCode className="w-[19px] h-[19px]" />
                    </span>
                    <span className="text-xs font-semibold whitespace-nowrap">Pair QR</span>
                  </button>
                </section>

                {/* Bento Metrics */}
                <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="surface-card p-5 flex flex-col items-center justify-between min-h-[204px]">
                    <RadialGauge
                      value={frameSnapshot.fps}
                      max={Math.max(60, frameSnapshot.maxObservedFps)}
                      unit="FPS"
                    />
                    <div className="font-mono-tabular text-xs text-[var(--text-muted)] font-medium">
                      {frameSnapshot.frameMs ? `${frameSnapshot.frameMs} ms/frame` : 'Measuring display...'}
                    </div>
                  </div>

                  <div className="flex flex-col gap-3">
                    <div className="surface-card p-4.5">
                      <div className="text-xs font-medium text-[var(--text-muted)]">RAM / JS Heap</div>
                      <div className="flex items-baseline justify-between gap-2 mt-1.5 mb-3">
                        <span className="font-mono-tabular text-xl font-bold">
                          {telemetry.ramGb ? `~${telemetry.ramGb} GB` : 'N/A'}
                        </span>
                        <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                          {frameSnapshot.heapUsedMb != null
                            ? `${frameSnapshot.heapUsedMb.toFixed(1)} MB heap`
                            : 'Device RAM'}
                        </span>
                      </div>
                      <DotMeter ratio={heapRatio} />
                    </div>

                    <div className="surface-card-dark p-4.5">
                      <div className="text-xs font-medium text-[#8e978e]">Browser Storage Quota</div>
                      <div className="flex items-baseline justify-between gap-2 mt-1.5 mb-3">
                        <span className="font-mono-tabular text-xl font-bold">
                          {telemetry.storageUsageMb != null ? formatBytesMb(telemetry.storageUsageMb) : 'N/A'}
                        </span>
                        <span className="font-mono-tabular text-xs text-[#8c958c]">
                          {telemetry.storageQuotaMb != null ? `of ${formatBytesMb(telemetry.storageQuotaMb)}` : ''}
                        </span>
                      </div>
                      <DotMeter ratio={storagePct / 100} darkSurface />
                    </div>
                  </div>
                </section>

                {/* FPS Smoothness Chart */}
                <section className="surface-card p-5">
                  <div className="flex items-start justify-between gap-3 mb-4">
                    <div>
                      <div className="text-xs font-medium text-[var(--text-muted)]">
                        Live frame rate &amp; UI smoothness
                      </div>
                      <div className="font-mono-tabular text-xl font-bold mt-0.5">{frameSnapshot.fps} FPS</div>
                    </div>
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                      {telemetry.rtt != null ? `RTT ${telemetry.rtt} ms` : telemetry.online ? 'Online' : 'Offline'}
                    </span>
                  </div>

                  <FpsHistoryChart
                    history={frameSnapshot.fpsHistory}
                    maxObservedFps={frameSnapshot.maxObservedFps}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-[var(--border)] text-xs">
                    <span className="text-[var(--text-muted)]">Display</span>
                    <span className="font-mono-tabular font-semibold">
                      {telemetry.screenW}×{telemetry.screenH} · {telemetry.dpr}x · {telemetry.maxTouchPoints}-pt touch
                    </span>
                  </div>
                </section>
              </div>

              {/* Right Column: Hardware Tests & Profile */}
              <div className="lg:col-span-5 space-y-4">
                <div>
                  <div className="flex items-center justify-between px-1 mb-2.5">
                    <h2 className="text-base font-bold tracking-tight">Full phone hardware tests</h2>
                    <span className="text-xs text-[var(--text-muted)]">10 diagnostic modules</span>
                  </div>

                  <section className="surface-card divide-y divide-[var(--border)] overflow-hidden">
                    {hardwareTests.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => navigate(item.id)}
                        className="w-full px-4 py-3.5 min-h-[64px] flex items-center gap-3.5 text-left hover:bg-[var(--surface-hover)] transition-colors cursor-pointer">
                        <span
                          className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                            item.id === 'quicktest'
                              ? 'bg-[var(--green-bright)] text-[#072011]'
                              : 'bg-[var(--surface-2)]'
                          }`}>
                          {item.icon}
                        </span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-semibold">{item.title}</span>
                          <span className="block text-xs text-[var(--text-muted)] truncate mt-0.5">
                            {item.subtitle}
                          </span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
                      </button>
                    ))}
                  </section>
                </div>

                {/* Hardware Profile Card */}
                <section className="surface-card-dark p-5">
                  <div className="flex items-baseline justify-between gap-2 mb-4">
                    <h2 className="text-lg font-bold">
                      Hardware <span className="text-[#7c857c] font-medium">profile</span>
                    </h2>
                    <span className="font-mono-tabular text-xs text-[#7c857c]">{telemetry.platform}</span>
                  </div>

                  <div className="space-y-3.5">
                    <div>
                      <div className="flex justify-between gap-2 text-xs mb-1.5">
                        <span>CPU Cores</span>
                        <span className="font-mono-tabular text-[#a8b2a8]">
                          {telemetry.cores ? `${telemetry.cores} logical threads` : 'Restricted'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#262c26] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[var(--green)]"
                          style={{width: `${telemetry.cores ? Math.min(100, (telemetry.cores / 12) * 100) : 0}%`}}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between gap-2 text-xs mb-1.5">
                        <span>Device Memory</span>
                        <span className="font-mono-tabular text-[#a8b2a8]">
                          {telemetry.ramGb ? `~${telemetry.ramGb} GB (browser cap 8 GB)` : 'Restricted'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#262c26] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-blue-500"
                          style={{width: `${telemetry.ramGb ? Math.min(100, (telemetry.ramGb / 8) * 100) : 0}%`}}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex justify-between gap-2 text-xs mb-1.5">
                        <span>Battery</span>
                        <span className="font-mono-tabular text-[#a8b2a8]">
                          {telemetry.batteryLevel != null
                            ? `${telemetry.batteryLevel}% · ${telemetry.charging ? 'Charging' : 'On battery'}`
                            : 'Restricted'}
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#262c26] overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            telemetry.batteryLevel != null && telemetry.batteryLevel < 20
                              ? 'bg-red-500'
                              : 'bg-[var(--green)]'
                          }`}
                          style={{width: `${telemetry.batteryLevel || 0}%`}}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-4 pt-3.5 border-t border-white/10 font-mono-tabular text-[11px] text-[#9aa59a]">
                    <span>
                      {telemetry.screenW}×{telemetry.screenH} @ {telemetry.dpr}x
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{telemetry.gamutP3 ? 'Display P3' : 'sRGB'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{telemetry.hdr ? 'HDR' : 'SDR'}</span>
                    <span aria-hidden="true">·</span>
                    <span>{telemetry.secureContext ? 'HTTPS Secure' : 'Non-HTTPS'}</span>
                    {telemetry.arch && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>{telemetry.arch}</span>
                      </>
                    )}
                  </div>
                </section>
              </div>
            </div>
          </>
        )}

        {view === 'quicktest' && (
          <QuickTestView
            telemetry={telemetry}
            frameSnapshot={frameSnapshot}
            permissions={permissionEntries}
            onBack={() => navigate('dashboard')}
            onNavigate={navigate}
            onOpenSettings={() => setSettingsOpen(true)}
            onStartPixelTest={() => setPixelIdx(0)}
            onTestGps={testGps}
            onRequestAllPermissions={requestAllMissingPermissions}
            onToast={showToast}
          />
        )}

        {view === 'benchmarks' && (
          <BenchmarksView
            onBack={() => navigate('dashboard')}
            onOpenSettings={() => setSettingsOpen(true)}
            onToast={showToast}
          />
        )}

        {view === 'battery' && (
          <BatteryView
            telemetry={telemetry}
            onBack={() => navigate('dashboard')}
            onRefresh={() => void refreshBattery()}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {view === 'storage' && (
          <StorageView
            telemetry={telemetry}
            frameSnapshot={frameSnapshot}
            onBack={() => navigate('dashboard')}
            onRefresh={() => void readStorage()}
            onRequestPersist={() => void requestPersistentStorage()}
            onClearPrefs={clearLocalPrefs}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {view === 'network' && (
          <NetworkView
            telemetry={telemetry}
            onBack={() => navigate('dashboard')}
            onRefresh={refreshNetwork}
            onTestGps={() => void testGps()}
            onOpenSettings={() => setSettingsOpen(true)}
            onToast={showToast}
          />
        )}

        {view === 'sensors' && (
          <SensorsView
            telemetry={telemetry}
            onBack={() => navigate('dashboard')}
            onOpenSettings={() => setSettingsOpen(true)}
            onToast={showToast}
          />
        )}

        {view === 'display' && (
          <DisplayView
            telemetry={telemetry}
            fps={frameSnapshot.fps}
            onBack={() => navigate('dashboard')}
            onStartPixelTest={() => setPixelIdx(0)}
            onOpenSettings={() => setSettingsOpen(true)}
            onToast={showToast}
          />
        )}

        {view === 'media' && (
          <MediaView
            telemetry={telemetry}
            onBack={() => navigate('dashboard')}
            onRefresh={() => void readMediaDevices()}
            onOpenSettings={() => setSettingsOpen(true)}
            onToast={showToast}
          />
        )}

        {view === 'security' && (
          <SecurityView
            telemetry={telemetry}
            permissions={permissionEntries}
            requestingKey={requestingKey}
            onRequestPermission={(key) => void requestPermission(key)}
            onBack={() => navigate('dashboard')}
            onOpenSettings={() => setSettingsOpen(true)}
          />
        )}

        {view === 'diagnostics' && (
          <DiagnosticsView
            telemetry={telemetry}
            checks={diagnostics}
            onBack={() => navigate('dashboard')}
            onRefresh={() => void refreshAllProbes().then(() => showToast('Checks updated'))}
            onOpenSettings={() => setSettingsOpen(true)}
            onToast={showToast}
          />
        )}
      </main>

      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        prefs={prefs}
        onChangePrefs={setPrefs}
        isFullscreen={isFullscreen}
        onToggleFullscreen={toggleFullscreen}
        permissions={permissionEntries}
        requestingKey={requestingKey}
        secureContext={telemetry.secureContext}
        onRequestPermission={(key) => void requestPermission(key)}
        onRequestAllMissing={() => void requestAllMissingPermissions()}
        onRefreshPermissions={() => void readPermissions().then(() => showToast('Permissions refreshed'))}
      />

      <ConnectPhoneModal
        open={connectOpen}
        onClose={() => setConnectOpen(false)}
        onToast={showToast}
      />

      {pixelIdx !== null && (
        <div
          role="button"
          tabIndex={0}
          onClick={advancePixelTest}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
              if (e.key === 'Escape') setPixelIdx(null);
              else advancePixelTest();
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center cursor-pointer"
          style={PIXEL_PATTERNS[pixelIdx].style}>
          <div className="bg-black/75 text-white px-4 py-2.5 rounded-full text-xs sm:text-sm font-medium text-center max-w-[90vw]">
            {PIXEL_PATTERNS[pixelIdx].label} · Tap to advance ({pixelIdx + 1}/{PIXEL_PATTERNS.length})
          </div>
        </div>
      )}

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#141814] text-[#f3f5f3] border border-emerald-500/35 px-4 py-2.5 rounded-full text-xs font-medium shadow-xl max-w-[calc(100vw-32px)] text-center">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
