import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Compass,
  Copy,
  Cpu,
  Download,
  MapPin,
  Mic,
  Monitor,
  Play,
  RotateCcw,
  Settings,
  Share2,
  ShieldCheck,
  Smartphone,
  Vibrate,
  Volume2,
  X,
} from 'lucide-react';
import {
  type CpuBenchmarkResult,
  type PingResult,
  type StorageSpeedResult,
  type WebGlAuditResult,
  checkExtraApis,
  runCpuBenchmark,
  runPingTest,
  runStorageSpeedTest,
  runWebGlAudit,
} from '../utils/benchmarks';
import {formatBytesMb} from '../hooks/useTelemetry';
import type {DeviceTelemetry, LiveFrameSnapshot, PermissionEntry, ViewId} from '../types/telemetry';

type CheckState = 'pending' | 'running' | 'pass' | 'fail' | 'skip';

interface ManualCheckItem {
  id: string;
  title: string;
  subtitle: string;
  state: CheckState;
  detail: string;
}

interface QuickTestViewProps {
  telemetry: DeviceTelemetry;
  frameSnapshot: LiveFrameSnapshot;
  permissions: PermissionEntry[];
  onBack: () => void;
  onNavigate: (view: ViewId) => void;
  onOpenSettings: () => void;
  onStartPixelTest: () => void;
  onTestGps: () => Promise<'granted' | 'denied' | 'timeout' | 'unavailable'>;
  onRequestAllPermissions: () => Promise<void>;
  onToast: (msg: string) => void;
}

const INITIAL_CHECKS: ManualCheckItem[] = [
  {id: 'display', title: 'Display & Dead Pixels', subtitle: 'Check RGBW, grey & burn-in uniformity', state: 'pending', detail: 'Not tested yet'},
  {id: 'touch', title: 'Touchscreen Digitizer', subtitle: 'Swipe across grid & verify multi-touch', state: 'pending', detail: 'Not tested yet'},
  {id: 'speakers', title: 'Stereo Speakers & Sweep', subtitle: 'Left 440Hz, Right 523Hz & frequency sweep', state: 'pending', detail: 'Not tested yet'},
  {id: 'microphone', title: 'Microphone Input & Auto-Detect', subtitle: 'Speak or clap to auto-verify mic pickup', state: 'pending', detail: 'Not tested yet'},
  {id: 'camera', title: 'Rear & Front Cameras + Torch', subtitle: 'Verify live video sensor & lens switching', state: 'pending', detail: 'Not tested yet'},
  {id: 'haptics', title: 'Vibration & Haptic Motor', subtitle: 'Trigger tactile vibration pulse', state: 'pending', detail: 'Not tested yet'},
  {id: 'sensors', title: 'Accelerometer & Gyroscope', subtitle: 'Tilt phone to auto-verify live IMU', state: 'pending', detail: 'Not tested yet'},
  {id: 'gps', title: 'GPS / GNSS Location Fix', subtitle: 'Acquire satellite or network position lock', state: 'pending', detail: 'Not tested yet'},
  {id: 'buttons', title: 'Hardware Keys & Extras', subtitle: 'Press any key / verify Wake Lock & radios', state: 'pending', detail: 'Not tested yet'},
];

export const QuickTestView: React.FC<QuickTestViewProps> = ({
  telemetry,
  frameSnapshot,
  permissions,
  onBack,
  onNavigate,
  onOpenSettings,
  onStartPixelTest,
  onTestGps,
  onRequestAllPermissions,
  onToast,
}) => {
  const [autoRunning, setAutoRunning] = useState(false);
  const [autoDone, setAutoDone] = useState(false);
  const [cpuRes, setCpuRes] = useState<CpuBenchmarkResult | null>(null);
  const [gpuRes, setGpuRes] = useState<WebGlAuditResult | null>(null);
  const [pingRes, setPingRes] = useState<PingResult | null>(null);
  const [ioRes, setIoRes] = useState<StorageSpeedResult | null>(null);
  const [checks, setChecks] = useState<ManualCheckItem[]>(INITIAL_CHECKS);

  // Active inline hardware testers
  const [activeMicTest, setActiveMicTest] = useState(false);
  const [micPeak, setMicPeak] = useState(0);
  const [activeCamFacing, setActiveCamFacing] = useState<'environment' | 'user' | null>(null);
  const [activeImuTest, setActiveImuTest] = useState(false);
  const [imuDelta, setImuDelta] = useState(0);
  const [lastKeyPressed, setLastKeyPressed] = useState<string | null>(null);
  const [touchCells, setTouchCells] = useState<boolean[]>(() => Array(12).fill(false));

  const audioCtxRef = useRef<AudioContext | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const micRafRef = useRef<number>(0);
  const camStreamRef = useRef<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const extraApis = checkExtraApis();

  const updateCheck = useCallback((id: string, state: CheckState, detail?: string) => {
    setChecks((prev) =>
      prev.map((c) => (c.id === id ? {...c, state, detail: detail ?? c.detail} : c)),
    );
  }, []);

  const runAutoSuite = useCallback(async () => {
    setAutoRunning(true);
    try {
      const gl = runWebGlAudit();
      setGpuRes(gl);
      const io = runStorageSpeedTest();
      setIoRes(io);
      const [cpu, ping] = await Promise.all([runCpuBenchmark(), runPingTest(4)]);
      setCpuRes(cpu);
      setPingRes(ping);
      setAutoDone(true);
      onToast('Automated hardware scan complete');
    } finally {
      setAutoRunning(false);
    }
  }, [onToast]);

  // Auto-run the fast non-intrusive hardware scan immediately when entering Quick Test
  useEffect(() => {
    void runAutoSuite();
  }, [runAutoSuite]);

  const stopInlineMic = useCallback(() => {
    if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = 0;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    setActiveMicTest(false);
  }, []);

  const stopInlineCam = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setActiveCamFacing(null);
  }, []);

  useEffect(() => {
    return () => {
      stopInlineMic();
      stopInlineCam();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    };
  }, [stopInlineCam, stopInlineMic]);

  // Live hardware key detector
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const label = e.key === ' ' ? 'Space' : e.key;
      setLastKeyPressed(label);
      updateCheck('buttons', 'pass', `Detected key: ${label}`);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [updateCheck]);

  // Live IMU auto-detector when active
  useEffect(() => {
    if (!activeImuTest) return;
    let baseline: {x: number; y: number; z: number} | null = null;
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (!a || a.x == null || a.y == null || a.z == null) return;
      if (!baseline) {
        baseline = {x: a.x, y: a.y, z: a.z};
        return;
      }
      const delta = Math.sqrt(
        (a.x - baseline.x) ** 2 + (a.y - baseline.y) ** 2 + (a.z - baseline.z) ** 2,
      );
      setImuDelta(Number(delta.toFixed(2)));
      if (delta > 1.2) {
        updateCheck('sensors', 'pass', `Motion verified (Δ ${delta.toFixed(1)} m/s²)`);
        setActiveImuTest(false);
        onToast('Motion sensors verified');
      }
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [activeImuTest, onToast, updateCheck]);

  const playAudioTest = (mode: 'left' | 'right' | 'sweep') => {
    try {
      const Ctx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') void ctx.resume();

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const now = ctx.currentTime;

      if (mode === 'sweep') {
        osc.frequency.setValueAtTime(220, now);
        osc.frequency.exponentialRampToValueAtTime(1800, now + 0.85);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.18, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.92);
        onToast('Playing 220 Hz → 1.8 kHz speaker sweep');
      } else {
        const pan = mode === 'left' ? -1 : 1;
        osc.frequency.value = pan < 0 ? 440 : 523.25;
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.18, now + 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
        if (ctx.createStereoPanner) {
          const panner = ctx.createStereoPanner();
          panner.pan.value = pan;
          osc.connect(gain).connect(panner).connect(ctx.destination);
        } else {
          osc.connect(gain).connect(ctx.destination);
        }
        osc.start(now);
        osc.stop(now + 0.48);
        onToast(mode === 'left' ? 'Left channel (440 Hz)' : 'Right channel (523 Hz)');
      }
      updateCheck('speakers', 'running', 'Tone played — confirm you heard clear audio');
    } catch {
      updateCheck('speakers', 'fail', 'Web Audio blocked or unavailable');
    }
  };

  const startInlineMic = async () => {
    if (activeMicTest) {
      stopInlineMic();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      micStreamRef.current = stream;
      const Ctx = window.AudioContext || (window as unknown as {webkitAudioContext: typeof AudioContext}).webkitAudioContext;
      if (!audioCtxRef.current) audioCtxRef.current = new Ctx();
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') await ctx.resume();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.frequencyBinCount);
      setActiveMicTest(true);
      setMicPeak(0);
      updateCheck('microphone', 'running', 'Listening — speak or tap near the microphone...');

      let maxSeen = 0;
      const step = () => {
        if (!micStreamRef.current) return;
        analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const level = Math.min(100, Math.round((sum / buf.length / 128) * 100));
        if (level > maxSeen) {
          maxSeen = level;
          setMicPeak(maxSeen);
        }
        if (maxSeen >= 18) {
          updateCheck('microphone', 'pass', `Voice/audio pickup verified (peak ${maxSeen}%)`);
          stopInlineMic();
          onToast('Microphone verified automatically');
          return;
        }
        micRafRef.current = requestAnimationFrame(step);
      };
      micRafRef.current = requestAnimationFrame(step);
    } catch {
      updateCheck('microphone', 'fail', 'Microphone permission denied or unavailable');
      onToast('Allow Microphone in Settings to test');
    }
  };

  const startInlineCam = async (facing: 'environment' | 'user') => {
    if (activeCamFacing === facing) {
      stopInlineCam();
      return;
    }
    stopInlineCam();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: facing}});
      camStreamRef.current = stream;
      setActiveCamFacing(facing);
      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings?.();
      const resLabel = settings?.width && settings?.height ? `${settings.width}×${settings.height}` : 'Active';
      updateCheck('camera', 'running', `${facing === 'environment' ? 'Rear' : 'Front'} camera live (${resLabel})`);
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    } catch {
      updateCheck('camera', 'fail', 'Camera permission denied or lens unavailable');
      onToast('Allow Camera in Settings to test');
    }
  };

  const triggerHaptics = () => {
    if (navigator.vibrate) {
      navigator.vibrate([90, 50, 90, 50, 160]);
      updateCheck('haptics', 'running', 'Pulse sent — confirm you felt vibration');
      onToast('Vibration pattern sent');
    } else {
      updateCheck('haptics', 'skip', 'Browser/iOS does not expose Web Vibration API');
      onToast('Vibration API unsupported on this browser');
    }
  };

  const startImuCheck = async () => {
    if (activeImuTest) {
      setActiveImuTest(false);
      return;
    }
    try {
      const dm = DeviceMotionEvent as unknown as {requestPermission?: () => Promise<'granted' | 'denied'>};
      if (typeof dm !== 'undefined' && typeof dm.requestPermission === 'function') {
        const res = await dm.requestPermission();
        if (res !== 'granted') {
          updateCheck('sensors', 'fail', 'Motion permission denied');
          return;
        }
      }
      setImuDelta(0);
      setActiveImuTest(true);
      updateCheck('sensors', 'running', 'Tilt or shake the phone to verify...');
    } catch {
      updateCheck('sensors', 'fail', 'Sensors blocked (requires HTTPS)');
    }
  };

  const runGpsCheck = async () => {
    updateCheck('gps', 'running', 'Acquiring GNSS fix...');
    const res = await onTestGps();
    if (res === 'granted') {
      updateCheck('gps', 'pass', 'Location fix acquired');
    } else if (res === 'denied') {
      updateCheck('gps', 'fail', 'Location permission denied');
    } else {
      updateCheck('gps', 'fail', 'GPS timed out or unavailable');
    }
  };

  const markTouchCell = (idx: number) => {
    setTouchCells((prev) => {
      if (prev[idx]) return prev;
      const next = [...prev];
      next[idx] = true;
      const hitCount = next.filter(Boolean).length;
      if (hitCount === next.length) {
        updateCheck('touch', 'pass', 'All 12 touch zones verified');
      } else {
        updateCheck('touch', 'running', `${hitCount}/12 touch zones tapped`);
      }
      return next;
    });
  };

  const resetAll = () => {
    stopInlineMic();
    stopInlineCam();
    setActiveImuTest(false);
    setTouchCells(Array(12).fill(false));
    setChecks(INITIAL_CHECKS);
    void runAutoSuite();
  };

  // Summary counts (Auto checks + Manual checks)
  const autoItems = [
    {
      name: 'CPU Compute',
      pass: Boolean(cpuRes && cpuRes.score > 0),
      detail: cpuRes ? `${cpuRes.score} pts (${cpuRes.durationMs} ms · ${cpuRes.rating})` : 'Running...',
    },
    {
      name: 'GPU / WebGL',
      pass: Boolean(gpuRes?.supported),
      detail: gpuRes
        ? `${gpuRes.webgl2 ? 'WebGL2' : 'WebGL1'} · Max tex ${gpuRes.maxTextureSize}px`
        : 'Checking...',
    },
    {
      name: 'Network & Latency',
      pass: Boolean(telemetry.online && pingRes && pingRes.status !== 'Offline'),
      detail: pingRes
        ? pingRes.status === 'Offline'
          ? 'Offline'
          : `${pingRes.avgMs} ms avg · ${pingRes.jitterMs} ms jitter (${pingRes.status})`
        : 'Pinging...',
    },
    {
      name: 'Storage Read/Write',
      pass: Boolean(ioRes?.ok),
      detail: ioRes
        ? ioRes.ok
          ? `64 KB R/W OK (${ioRes.writeMs}ms W / ${ioRes.readMs}ms R)`
          : 'Storage write blocked'
        : 'Testing...',
    },
    {
      name: 'Display Refresh',
      pass: frameSnapshot.fps >= 30 || frameSnapshot.fps === 0,
      detail: `${telemetry.screenW}×${telemetry.screenH} @ ${telemetry.dpr}x · ${frameSnapshot.fps || '—'} FPS`,
    },
    {
      name: 'Battery Telemetry',
      pass: telemetry.batteryLevel != null,
      detail:
        telemetry.batteryLevel != null
          ? `${telemetry.batteryLevel}% · ${telemetry.charging ? 'Charging' : 'On battery'}`
          : 'Restricted by browser',
    },
  ];

  const manualPassed = checks.filter((c) => c.state === 'pass').length;
  const manualFailed = checks.filter((c) => c.state === 'fail').length;
  const manualDone = checks.filter((c) => c.state === 'pass' || c.state === 'fail' || c.state === 'skip').length;
  const autoPassed = autoItems.filter((a) => a.pass).length;
  const totalItems = autoItems.length + checks.length;
  const totalCompleted = (autoDone ? autoItems.length : 0) + manualDone;
  const progressPct = Math.round((totalCompleted / totalItems) * 100);

  const buildReportText = () => {
    const lines = [
      'OpenPhone Manager — Quick Phone QC Report',
      `Device: ${telemetry.deviceName} (${telemetry.platform} ${telemetry.osVersion})`,
      `GPU: ${telemetry.gpu}`,
      `Screen: ${telemetry.screenW}x${telemetry.screenH} @ ${telemetry.dpr}x (${telemetry.maxTouchPoints}-pt touch)`,
      `Storage Quota: ${formatBytesMb(telemetry.storageUsageMb)} / ${formatBytesMb(telemetry.storageQuotaMb)}`,
      `Timestamp: ${new Date().toISOString()}`,
      '',
      '--- Automated Hardware Scan ---',
      ...autoItems.map((a) => `[${a.pass ? 'PASS' : 'INFO'}] ${a.name}: ${a.detail}`),
      '',
      '--- Interactive Phone Checks ---',
      ...checks.map((c) => `[${c.state.toUpperCase()}] ${c.title}: ${c.detail}`),
      '',
      `Summary: Auto ${autoPassed}/${autoItems.length} · Interactive ${manualPassed} Pass, ${manualFailed} Fail (${manualDone}/${checks.length} tested)`,
    ];
    return lines.join('\n');
  };

  const shareReport = async () => {
    const text = buildReportText();
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({title: `Phone QC Report — ${telemetry.deviceName}`, text});
        return;
      } catch {
        // Fallback to copy
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      onToast('Full QC report copied to clipboard');
    } catch {
      onToast('Export using .txt or .json below');
    }
  };

  const downloadReport = (format: 'txt' | 'json') => {
    const content =
      format === 'txt'
        ? buildReportText()
        : JSON.stringify(
            {
              timestamp: new Date().toISOString(),
              device: telemetry.deviceName,
              platform: telemetry.platform,
              osVersion: telemetry.osVersion,
              gpu: telemetry.gpu,
              autoScan: autoItems,
              interactiveChecks: checks,
              extraApis,
            },
            null,
            2,
          );
    const blob = new Blob([content], {type: format === 'txt' ? 'text/plain' : 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `quick-phone-qc.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast(`QC report exported (.${format})`);
  };

  const missingPerms = permissions.filter((p) => p.state === 'prompt' && p.canRequest).length;

  return (
    <div>
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[var(--bg)]/95 backdrop-blur-sm flex items-center justify-between gap-3 py-3 mb-4">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to dashboard"
          className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center cursor-pointer shrink-0">
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h1 className="text-base font-semibold tracking-tight truncate">60-Second Quick Phone Test</h1>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={resetAll}
            aria-label="Restart quick test"
            className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center cursor-pointer">
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open settings and permissions"
            className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center cursor-pointer">
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* QC Progress Banner */}
      <section className="surface-card-dark p-5 mb-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-[#8e978e]">
              {telemetry.deviceName} · {telemetry.platform} {telemetry.osVersion}
            </div>
            <div className="flex items-baseline gap-3 mt-1">
              <span className="font-mono-tabular text-3xl font-bold">{progressPct}%</span>
              <span className="text-xs text-[#9aa89a]">
                {totalCompleted}/{totalItems} checks completed · {manualPassed + autoPassed} passed
                {manualFailed > 0 ? ` · ${manualFailed} failed` : ''}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {missingPerms > 0 && (
              <button
                type="button"
                onClick={() => void onRequestAllPermissions()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 inline-flex items-center gap-1.5 cursor-pointer">
                <ShieldCheck className="w-3.5 h-3.5" />
                Unlock {missingPerms} Permissions
              </button>
            )}
            <button
              type="button"
              onClick={() => void shareReport()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#232823] text-[#f3f5f3] hover:bg-[#2d332d] inline-flex items-center gap-1.5 cursor-pointer">
              <Share2 className="w-3.5 h-3.5" />
              Share QC
            </button>
            <button
              type="button"
              onClick={() => downloadReport('txt')}
              className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#232823] text-[#f3f5f3] hover:bg-[#2d332d] inline-flex items-center gap-1.5 cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              .txt
            </button>
            <button
              type="button"
              onClick={() => downloadReport('json')}
              className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[#232823] text-[#f3f5f3] hover:bg-[#2d332d] inline-flex items-center gap-1.5 cursor-pointer">
              <Copy className="w-3.5 h-3.5" />
              .json
            </button>
          </div>
        </div>

        <div className="h-2 rounded-full bg-[#262c26] overflow-hidden mt-4">
          <div
            className="h-full rounded-full bg-[var(--green-bright)] transition-all duration-300"
            style={{width: `${progressPct}%`}}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Instant Automated Hardware Scan */}
        <div className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold">1. Instant Auto Scan</h2>
            <button
              type="button"
              disabled={autoRunning}
              onClick={() => void runAutoSuite()}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer">
              <Play className="w-3 h-3" />
              {autoRunning ? 'Scanning...' : 'Re-run Auto Scan'}
            </button>
          </div>

          <section className="surface-card divide-y divide-[var(--border)] overflow-hidden">
            {autoItems.map((item) => (
              <div key={item.name} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold">{item.name}</div>
                  <div className="font-mono-tabular text-xs text-[var(--text-muted)] truncate mt-0.5">
                    {item.detail}
                  </div>
                </div>
                <span
                  className={`text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                    item.pass
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                      : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                  }`}>
                  {item.pass ? 'PASS' : 'INFO'}
                </span>
              </div>
            ))}
          </section>

          {/* Detected Radio & Hardware API Support */}
          <section className="surface-card p-4">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold">Hardware Radio &amp; API Matrix</span>
              <button
                type="button"
                onClick={() => onNavigate('benchmarks')}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                Deep Benchmarks
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {[
                {label: 'Bluetooth BLE', ok: extraApis.bluetooth},
                {label: 'Web NFC', ok: extraApis.nfc},
                {label: 'Wake Lock', ok: extraApis.wakeLock},
                {label: 'WebUSB', ok: extraApis.webUsb},
                {label: 'WebRTC', ok: extraApis.webRtc},
                {label: 'Vibration', ok: extraApis.vibrate},
                {label: 'Web Share', ok: extraApis.webShare},
                {label: 'Speech TTS', ok: extraApis.speechSynthesis},
              ].map((api) => (
                <div
                  key={api.label}
                  className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-[var(--surface-2)]">
                  <span className="text-[var(--text-muted)]">{api.label}</span>
                  <span
                    className={`font-mono-tabular font-semibold ${
                      api.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-[var(--text-subtle)]'
                    }`}>
                    {api.ok ? 'Yes' : 'No'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right: Fast Interactive Hardware Verification */}
        <div className="lg:col-span-7 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold">2. Interactive Phone Hardware Verification</h2>
            <span className="text-xs text-[var(--text-muted)]">Tap test, then mark Pass / Fail</span>
          </div>

          {checks.map((item) => (
            <div key={item.id} className="surface-card p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[var(--surface-2)] flex items-center justify-center shrink-0 mt-0.5">
                    {item.id === 'display' && <Monitor className="w-4 h-4" />}
                    {item.id === 'touch' && <Smartphone className="w-4 h-4" />}
                    {item.id === 'speakers' && <Volume2 className="w-4 h-4" />}
                    {item.id === 'microphone' && <Mic className="w-4 h-4" />}
                    {item.id === 'camera' && <Camera className="w-4 h-4" />}
                    {item.id === 'haptics' && <Vibrate className="w-4 h-4" />}
                    {item.id === 'sensors' && <Compass className="w-4 h-4" />}
                    {item.id === 'gps' && <MapPin className="w-4 h-4" />}
                    {item.id === 'buttons' && <Cpu className="w-4 h-4" />}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold">{item.title}</span>
                      <span
                        className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                          item.state === 'pass'
                            ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                            : item.state === 'fail'
                              ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                              : item.state === 'running'
                                ? 'bg-blue-500/15 text-blue-700 dark:text-blue-400'
                                : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                        }`}>
                        {item.state}
                      </span>
                    </div>
                    <div className="text-xs text-[var(--text-muted)] mt-0.5">{item.detail}</div>
                  </div>
                </div>

                {/* Pass / Fail quick toggles */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    aria-label={`Mark ${item.title} as Pass`}
                    onClick={() => updateCheck(item.id, 'pass', 'Verified by tester')}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      item.state === 'pass'
                        ? 'bg-[var(--green-bright)] text-[#072011]'
                        : 'bg-[var(--surface-2)] border border-[var(--border)] hover:bg-emerald-500/15'
                    }`}>
                    <Check className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Mark ${item.title} as Fail`}
                    onClick={() => updateCheck(item.id, 'fail', 'Marked failed by tester')}
                    className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
                      item.state === 'fail'
                        ? 'bg-red-500 text-white'
                        : 'bg-[var(--surface-2)] border border-[var(--border)] hover:bg-red-500/15'
                    }`}>
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Inline interactive controls per check */}
              <div className="mt-3 pt-3 border-t border-[var(--border)]">
                {item.id === 'display' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        updateCheck('display', 'running', 'Inspecting screen patterns...');
                        onStartPixelTest();
                      }}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer">
                      Run Dead-Pixel &amp; Burn-In Sweep
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('display')}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer">
                      Full Display Lab
                    </button>
                  </div>
                )}

                {item.id === 'touch' && (
                  <div>
                    <div className="grid grid-cols-6 gap-1.5 mb-2.5">
                      {touchCells.map((hit, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onPointerDown={() => markTouchCell(idx)}
                          onPointerEnter={(e) => {
                            if (e.buttons > 0) markTouchCell(idx);
                          }}
                          className={`h-9 rounded-lg text-[11px] font-mono-tabular font-semibold transition-colors cursor-pointer ${
                            hit
                              ? 'bg-[var(--green-bright)] text-[#072011]'
                              : 'bg-[var(--surface-2)] border border-[var(--border)] text-[var(--text-muted)]'
                          }`}>
                          {idx + 1}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-xs text-[var(--text-muted)]">
                      <span>Tap or drag across all 12 zones</span>
                      <button
                        type="button"
                        onClick={() => onNavigate('display')}
                        className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                        Open Full Multi-Touch Pad
                      </button>
                    </div>
                  </div>
                )}

                {item.id === 'speakers' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => playAudioTest('left')}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
                      Left Speaker
                    </button>
                    <button
                      type="button"
                      onClick={() => playAudioTest('right')}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
                      Right Speaker
                    </button>
                    <button
                      type="button"
                      onClick={() => playAudioTest('sweep')}
                      className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer">
                      Frequency Sweep
                    </button>
                  </div>
                )}

                {item.id === 'microphone' && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void startInlineMic()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer">
                      {activeMicTest ? 'Stop Listening' : 'Auto-Detect Voice'}
                    </button>
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                      Peak level: {micPeak}%
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('media')}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline ml-auto cursor-pointer">
                      Voice Loopback
                    </button>
                  </div>
                )}

                {item.id === 'camera' && (
                  <div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => void startInlineCam('environment')}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                          activeCamFacing === 'environment'
                            ? 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/25'
                            : 'bg-[var(--green-bright)] text-[#072011]'
                        }`}>
                        {activeCamFacing === 'environment' ? 'Stop Rear' : 'Rear Camera'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void startInlineCam('user')}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                          activeCamFacing === 'user'
                            ? 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/25'
                            : 'bg-[var(--surface-2)] border border-[var(--border)]'
                        }`}>
                        {activeCamFacing === 'user' ? 'Stop Front' : 'Front Camera'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigate('media')}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] cursor-pointer ml-auto">
                        Torch &amp; Snapshot
                      </button>
                    </div>
                    <video
                      ref={videoRef}
                      className={`w-full max-h-[180px] rounded-2xl bg-[#0d100d] object-cover mt-3 ${
                        activeCamFacing ? 'block' : 'hidden'
                      }`}
                      autoPlay
                      playsInline
                      muted
                    />
                  </div>
                )}

                {item.id === 'haptics' && (
                  <button
                    type="button"
                    onClick={triggerHaptics}
                    className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer">
                    Send Vibration Pattern
                  </button>
                )}

                {item.id === 'sensors' && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void startImuCheck()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer">
                      {activeImuTest ? 'Listening (Tilt Phone)...' : 'Auto-Verify Tilt Sensor'}
                    </button>
                    <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                      Δ Motion: {imuDelta} m/s²
                    </span>
                  </div>
                )}

                {item.id === 'gps' && (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void runGpsCheck()}
                      className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer">
                      Acquire GPS Fix
                    </button>
                    {telemetry.gps && (
                      <span className="font-mono-tabular text-xs text-[var(--text-muted)]">
                        {telemetry.gps.lat.toFixed(4)}, {telemetry.gps.lon.toFixed(4)} (±{Math.round(telemetry.gps.acc)}m)
                      </span>
                    )}
                  </div>
                )}

                {item.id === 'buttons' && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
                    <span>
                      {lastKeyPressed
                        ? `Last key captured: ${lastKeyPressed}`
                        : 'Press volume/media/keyboard button or open Hardware Lab'}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('benchmarks')}
                      className="font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer">
                      Open Keys, Audio &amp; Wake Lock Lab
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
