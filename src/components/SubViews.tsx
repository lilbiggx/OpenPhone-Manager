import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  ArrowLeft,
  Bluetooth,
  Camera,
  Cpu,
  Download,
  Flashlight,
  Gamepad2,
  Keyboard,
  Mic,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  Share2,
  ShieldCheck,
  Sun,
  SwitchCamera,
  Volume2,
} from 'lucide-react';
import {formatBytesMb, formatDuration} from '../hooks/useTelemetry';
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
import type {
  DeviceTelemetry,
  DiagnosticCheck,
  LiveFrameSnapshot,
  PermissionEntry,
  PermissionKey,
  ViewId,
} from '../types/telemetry';

interface SubViewHeaderProps {
  title: string;
  onBack: () => void;
  onRefresh?: () => void;
  onOpenSettings: () => void;
}

const SubViewHeader: React.FC<SubViewHeaderProps> = ({title, onBack, onRefresh, onOpenSettings}) => (
  <header className="sticky top-0 z-30 bg-[var(--bg)]/95 backdrop-blur-sm flex items-center justify-between gap-3 py-3 mb-4">
    <button
      type="button"
      onClick={onBack}
      aria-label="Back to dashboard"
      className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer shrink-0">
      <ArrowLeft className="w-5 h-5" />
    </button>
    <h1 className="text-base font-semibold tracking-tight truncate">{title}</h1>
    <div className="flex items-center gap-2 shrink-0">
      {onRefresh && (
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Refresh telemetry"
          className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer">
          <RefreshCw className="w-4 h-4" />
        </button>
      )}
      <button
        type="button"
        onClick={onOpenSettings}
        aria-label="Open settings"
        className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer">
        <Settings className="w-4 h-4" />
      </button>
    </div>
  </header>
);

export const BatteryView: React.FC<{
  telemetry: DeviceTelemetry;
  onBack: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
}> = ({telemetry, onBack, onRefresh, onOpenSettings}) => (
  <div>
    <SubViewHeader title="Battery & Power" onBack={onBack} onRefresh={onRefresh} onOpenSettings={onOpenSettings} />
    <div className="surface-card p-5 mb-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
        <div>
          <div className="font-mono-tabular text-lg font-bold">
            {telemetry.batteryLevel != null ? `${telemetry.batteryLevel}%` : 'N/A'}
          </div>
          <div className="text-xs text-[var(--text-muted)]">Level</div>
        </div>
        <div>
          <div className="text-lg font-bold">
            {telemetry.charging == null ? 'N/A' : telemetry.charging ? 'Yes' : 'No'}
          </div>
          <div className="text-xs text-[var(--text-muted)]">Charging</div>
        </div>
        <div>
          <div className="font-mono-tabular text-lg font-bold">
            {formatDuration(telemetry.chargingTime) || '—'}
          </div>
          <div className="text-xs text-[var(--text-muted)]">To Full</div>
        </div>
        <div>
          <div className="font-mono-tabular text-lg font-bold">
            {formatDuration(telemetry.dischargingTime) || '—'}
          </div>
          <div className="text-xs text-[var(--text-muted)]">Remaining</div>
        </div>
      </div>
      <div className="text-center text-xs text-[var(--text-muted)] mt-4 pt-3 border-t border-[var(--border)]">
        {telemetry.batterySupported
          ? 'Live readings from Web Battery Status API.'
          : 'Your browser restricts Battery Status API access. Open in Android Chrome for live readings.'}
      </div>
    </div>

    <div className="surface-card p-5">
      <div className="font-bold text-sm mb-1">OS-level telemetry note</div>
      <p className="text-xs text-[var(--text-muted)] leading-relaxed">
        Web browsers do not expose battery cell temperature, voltage, or cycle count for privacy and security. Only level, charging status, and charge/discharge time are provided by the OS to the browser.
      </p>
    </div>
  </div>
);

export const StorageView: React.FC<{
  telemetry: DeviceTelemetry;
  frameSnapshot: LiveFrameSnapshot;
  onBack: () => void;
  onRefresh: () => void;
  onRequestPersist: () => void;
  onClearPrefs: () => void;
  onOpenSettings: () => void;
}> = ({telemetry, frameSnapshot, onBack, onRefresh, onRequestPersist, onClearPrefs, onOpenSettings}) => {
  const [ioResult, setIoResult] = useState<StorageSpeedResult | null>(null);
  const pct =
    telemetry.storageQuotaMb && telemetry.storageUsageMb != null
      ? Math.min(100, (telemetry.storageUsageMb / telemetry.storageQuotaMb) * 100)
      : 0;

  return (
    <div>
      <SubViewHeader title="Storage & Quota" onBack={onBack} onRefresh={onRefresh} onOpenSettings={onOpenSettings} />
      <div className="surface-card p-5 mb-3">
        <div className="text-xs font-medium text-[var(--text-muted)]">Origin storage estimate (real)</div>
        <div className="font-mono-tabular text-xl font-bold mt-1.5 mb-2.5">
          {formatBytesMb(telemetry.storageUsageMb)}{' '}
          <span className="text-xs font-normal text-[var(--text-muted)]">
            of {formatBytesMb(telemetry.storageQuotaMb)}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--green-bright)] transition-all duration-300"
            style={{width: `${pct.toFixed(1)}%`}}
          />
        </div>
        <div className="text-xs text-[var(--text-muted)] mt-3">
          Persistent storage:{' '}
          <strong className="text-[var(--text)]">
            {telemetry.storagePersisted === true
              ? 'Granted'
              : telemetry.storagePersisted === false
                ? 'Not granted'
                : 'Unavailable'}
          </strong>
        </div>
        <div className="flex flex-wrap gap-2 mt-4">
          <button
            type="button"
            onClick={onRequestPersist}
            className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 cursor-pointer">
            Request persistent storage
          </button>
          <button
            type="button"
            onClick={() => setIoResult(runStorageSpeedTest())}
            className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
            Test 64 KB Read/Write
          </button>
          <button
            type="button"
            onClick={onClearPrefs}
            className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/25 hover:bg-red-500/20 cursor-pointer">
            Clear app data
          </button>
        </div>

        {ioResult && (
          <div className="mt-3 p-3 rounded-xl bg-[var(--surface-2)] font-mono-tabular text-xs">
            {ioResult.ok
              ? `Storage R/W PASS · Write ${ioResult.writeMs} ms · Read ${ioResult.readMs} ms (${Math.round(ioResult.bytesTested / 1024)} KB)`
              : 'Storage write blocked or quota exceeded'}
          </div>
        )}
      </div>

      <div className="surface-card p-5">
        <div className="font-bold text-sm mb-1">Memory snapshot</div>
        <p className="font-mono-tabular text-xs text-[var(--text-muted)]">
          Device RAM: {telemetry.ramGb ? `~${telemetry.ramGb} GB` : 'Restricted by browser'} · JS Heap Used:{' '}
          {frameSnapshot.heapUsedMb != null && frameSnapshot.heapLimitMb != null
            ? `${frameSnapshot.heapUsedMb.toFixed(2)} MB / ${frameSnapshot.heapLimitMb.toFixed(0)} MB`
            : 'Restricted in this browser'}
        </p>
      </div>
    </div>
  );
};

export const NetworkView: React.FC<{
  telemetry: DeviceTelemetry;
  onBack: () => void;
  onRefresh: () => void;
  onTestGps: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}> = ({telemetry, onBack, onRefresh, onTestGps, onOpenSettings, onToast}) => {
  const [pingLoading, setPingLoading] = useState(false);
  const [pingResult, setPingResult] = useState<PingResult | null>(null);
  const [bleStatus, setBleStatus] = useState<string>('Hardware BLE scan capability');
  const [nfcStatus, setNfcStatus] = useState<string>('Android Chrome NDEF reader');

  const handlePing = async () => {
    setPingLoading(true);
    try {
      const res = await runPingTest(5);
      setPingResult(res);
      onToast(res.status === 'Offline' ? 'Network offline' : `Ping avg ${res.avgMs} ms (${res.status})`);
    } finally {
      setPingLoading(false);
    }
  };

  const handleBleScan = async () => {
    const nav = navigator as Navigator & {
      bluetooth?: {requestDevice: (opts: {acceptAllDevices: boolean}) => Promise<{name?: string; id?: string}>};
    };
    if (!nav.bluetooth?.requestDevice) {
      onToast('Web Bluetooth unsupported in this browser');
      return;
    }
    try {
      setBleStatus('Scanning for nearby BLE devices...');
      const dev = await nav.bluetooth.requestDevice({acceptAllDevices: true});
      const label = dev.name || dev.id || 'Unnamed BLE device';
      setBleStatus(`Detected: ${label}`);
      onToast(`Bluetooth device found: ${label}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Cancelled';
      setBleStatus(`Scan ended: ${msg}`);
    }
  };

  const handleNfcScan = async () => {
    const win = window as unknown as {
      NDEFReader?: new () => {
        scan: () => Promise<void>;
        onreading: ((ev: {serialNumber?: string}) => void) | null;
      };
    };
    if (!win.NDEFReader) {
      onToast('Web NFC requires Android Chrome over HTTPS');
      return;
    }
    try {
      const reader = new win.NDEFReader();
      await reader.scan();
      setNfcStatus('NFC active — tap an NFC tag to the back of your phone');
      reader.onreading = (ev) => {
        setNfcStatus(`Tag read! Serial: ${ev.serialNumber || 'Detected'}`);
        onToast('NFC tag detected');
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Blocked';
      setNfcStatus(`NFC error: ${msg}`);
    }
  };

  return (
    <div>
      <SubViewHeader
        title="Network, GPS & Radios"
        onBack={onBack}
        onRefresh={onRefresh}
        onOpenSettings={onOpenSettings}
      />
      <div className="surface-card p-5 mb-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div>
            <div className="text-base font-bold">{telemetry.online ? 'Online' : 'Offline'}</div>
            <div className="text-xs text-[var(--text-muted)]">Status</div>
          </div>
          <div>
            <div className="font-mono-tabular text-base font-bold">{telemetry.netEff || telemetry.netType}</div>
            <div className="text-xs text-[var(--text-muted)]">Link</div>
          </div>
          <div>
            <div className="font-mono-tabular text-base font-bold">
              {telemetry.downlink != null ? `${telemetry.downlink} Mbps` : 'N/A'}
            </div>
            <div className="text-xs text-[var(--text-muted)]">Downlink</div>
          </div>
          <div>
            <div className="font-mono-tabular text-base font-bold">
              {telemetry.rtt != null ? `${telemetry.rtt} ms` : 'N/A'}
            </div>
            <div className="text-xs text-[var(--text-muted)]">RTT</div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 mt-4 pt-3 border-t border-[var(--border)]">
          <span className="text-xs text-[var(--text-muted)]">
            Data Saver: {telemetry.saveData ? 'Enabled' : 'Off'}
          </span>
          <button
            type="button"
            disabled={pingLoading}
            onClick={() => void handlePing()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 disabled:opacity-50 cursor-pointer">
            {pingLoading ? 'Pinging (5x)...' : 'Run Live Ping & Jitter Test'}
          </button>
        </div>

        {pingResult && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
            <div className="p-2.5 rounded-xl bg-[var(--surface-2)] text-center">
              <div className="font-mono-tabular text-sm font-bold">{pingResult.avgMs} ms</div>
              <div className="text-[11px] text-[var(--text-muted)]">Avg Ping</div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--surface-2)] text-center">
              <div className="font-mono-tabular text-sm font-bold">{pingResult.minMs} ms</div>
              <div className="text-[11px] text-[var(--text-muted)]">Min</div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--surface-2)] text-center">
              <div className="font-mono-tabular text-sm font-bold">{pingResult.jitterMs} ms</div>
              <div className="text-[11px] text-[var(--text-muted)]">Jitter</div>
            </div>
            <div className="p-2.5 rounded-xl bg-[var(--surface-2)] text-center">
              <div className="text-sm font-bold">{pingResult.status}</div>
              <div className="text-[11px] text-[var(--text-muted)]">Quality</div>
            </div>
          </div>
        )}
      </div>

      <div className="surface-card divide-y divide-[var(--border)] mb-3 overflow-hidden">
        <div className="px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold flex items-center gap-1.5">
              <Bluetooth className="w-4 h-4 shrink-0" />
              Web Bluetooth API
            </div>
            <div className="text-xs text-[var(--text-muted)] truncate">{bleStatus}</div>
          </div>
          {telemetry.bluetoothSupported ? (
            <button
              type="button"
              onClick={() => void handleBleScan()}
              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer shrink-0">
              Scan BLE
            </button>
          ) : (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[var(--surface-2)] text-[var(--text-muted)] shrink-0">
              Unsupported
            </span>
          )}
        </div>

        <div className="px-5 py-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold flex items-center gap-1.5">
              <Radio className="w-4 h-4 shrink-0" />
              Web NFC API
            </div>
            <div className="text-xs text-[var(--text-muted)] truncate">{nfcStatus}</div>
          </div>
          {telemetry.nfcSupported ? (
            <button
              type="button"
              onClick={() => void handleNfcScan()}
              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] cursor-pointer shrink-0">
              Scan NFC
            </button>
          ) : (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-[var(--surface-2)] text-[var(--text-muted)] shrink-0">
              Unsupported
            </span>
          )}
        </div>
      </div>

      <div className="surface-card p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm">GNSS / GPS Hardware Fix</div>
            <div className="text-xs text-[var(--text-muted)]">{telemetry.gpsStatus}</div>
          </div>
          <button
            type="button"
            onClick={onTestGps}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 cursor-pointer shrink-0">
            Test GPS
          </button>
        </div>
        {telemetry.gps && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="text-xs text-[var(--text-muted)]">Coordinates</div>
              <div className="font-mono-tabular text-sm font-bold mt-1">
                {telemetry.gps.lat.toFixed(5)}, {telemetry.gps.lon.toFixed(5)}
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)]">
              <div className="text-xs text-[var(--text-muted)]">Accuracy &amp; Altitude</div>
              <div className="font-mono-tabular text-sm font-bold mt-1">
                ±{Math.round(telemetry.gps.acc)} m
                {telemetry.gps.alt != null ? ` · ${Math.round(telemetry.gps.alt)}m alt` : ''}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export const SensorsView: React.FC<{
  telemetry: DeviceTelemetry;
  onBack: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}> = ({telemetry, onBack, onOpenSettings, onToast}) => {
  const [active, setActive] = useState(false);
  const [status, setStatus] = useState('Tap "Start live sensors" to read IMU');
  const [imu, setImu] = useState<{
    accel: {x: number | null; y: number | null; z: number | null};
    gyro: {a: number | null; b: number | null; g: number | null};
    orient: {a: number | null; b: number | null; g: number | null};
  }>({
    accel: {x: null, y: null, z: null},
    gyro: {a: null, b: null, g: null},
    orient: {a: null, b: null, g: null},
  });

  const latestImuRef = useRef(imu);
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (!active) return;

    const onMotion = (e: DeviceMotionEvent) => {
      if (e.accelerationIncludingGravity) {
        latestImuRef.current.accel = {
          x: e.accelerationIncludingGravity.x,
          y: e.accelerationIncludingGravity.y,
          z: e.accelerationIncludingGravity.z,
        };
      }
      if (e.rotationRate) {
        latestImuRef.current.gyro = {
          a: e.rotationRate.alpha,
          b: e.rotationRate.beta,
          g: e.rotationRate.gamma,
        };
      }
      dirtyRef.current = true;
    };

    const onOrientation = (e: DeviceOrientationEvent) => {
      latestImuRef.current.orient = {a: e.alpha, b: e.beta, g: e.gamma};
      dirtyRef.current = true;
    };

    window.addEventListener('devicemotion', onMotion);
    window.addEventListener('deviceorientation', onOrientation);

    const timer = window.setInterval(() => {
      if (dirtyRef.current) {
        dirtyRef.current = false;
        setStatus('Receiving live IMU data');
        setImu({
          accel: {...latestImuRef.current.accel},
          gyro: {...latestImuRef.current.gyro},
          orient: {...latestImuRef.current.orient},
        });
      }
    }, 60);

    return () => {
      window.removeEventListener('devicemotion', onMotion);
      window.removeEventListener('deviceorientation', onOrientation);
      window.clearInterval(timer);
    };
  }, [active]);

  const toggle = async () => {
    if (active) {
      setActive(false);
      setStatus('Paused');
      return;
    }
    try {
      const dm = DeviceMotionEvent as unknown as {requestPermission?: () => Promise<'granted' | 'denied'>};
      if (typeof dm !== 'undefined' && typeof dm.requestPermission === 'function') {
        const res = await dm.requestPermission();
        if (res !== 'granted') {
          onToast('Motion sensor permission denied');
          return;
        }
      }
      setActive(true);
      setStatus('Listening (tilt or move your phone; requires HTTPS on mobile Chrome)');
    } catch {
      setStatus('Sensor access blocked in this context');
    }
  };

  const fmt = (v: number | null, digits = 2) => (v == null ? '—' : v.toFixed(digits));
  const gravityMag =
    imu.accel.x != null && imu.accel.y != null && imu.accel.z != null
      ? Math.sqrt(imu.accel.x ** 2 + imu.accel.y ** 2 + imu.accel.z ** 2).toFixed(2)
      : '—';

  const bubbleX = Math.max(-42, Math.min(42, (imu.orient.g || 0) * 1.1));
  const bubbleY = Math.max(-42, Math.min(42, (imu.orient.b || 0) * 0.8));

  return (
    <div>
      <SubViewHeader title="Live Sensors & IMU" onBack={onBack} onOpenSettings={onOpenSettings} />
      <div className="surface-card p-5 mb-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm">Hardware Motion &amp; Orientation</div>
            <div className="text-xs text-[var(--text-muted)]">{status}</div>
          </div>
          <button
            type="button"
            onClick={toggle}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 cursor-pointer shrink-0">
            {active ? 'Stop' : 'Start live sensors'}
          </button>
        </div>

        {/* Visual Bubble Level */}
        <div className="mt-4 flex flex-wrap items-center gap-5 pt-4 border-t border-[var(--border)]">
          <div
            className="relative w-28 h-28 rounded-full border border-[var(--border)] bg-[var(--surface-2)] flex items-center justify-center shrink-0"
            aria-label="Live tilt level bubble">
            <div className="w-8 h-8 rounded-full border border-dashed border-[var(--text-subtle)]" />
            <div
              className="absolute w-4 h-4 rounded-full bg-[var(--green-bright)] shadow-sm transition-transform duration-75"
              style={{transform: `translate(${bubbleX}px, ${bubbleY}px)`}}
            />
          </div>
          <div className="space-y-1 text-xs">
            <div className="font-semibold text-sm">Live Spirit Level &amp; Gravity Check</div>
            <div className="font-mono-tabular text-[var(--text-muted)]">
              Gravity vector |a|: <strong className="text-[var(--text)]">{gravityMag} m/s²</strong> (nominal 9.81)
            </div>
            <div className="font-mono-tabular text-[var(--text-muted)]">
              Compass heading: <strong className="text-[var(--text)]">{fmt(imu.orient.a, 0)}°</strong>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-muted)]">Accelerometer (m/s²)</div>
          <div className="font-mono-tabular text-sm font-bold mt-1.5">
            X {fmt(imu.accel.x)} · Y {fmt(imu.accel.y)} · Z {fmt(imu.accel.z)}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-muted)]">Gyroscope (°/s)</div>
          <div className="font-mono-tabular text-sm font-bold mt-1.5">
            α {fmt(imu.gyro.a)} · β {fmt(imu.gyro.b)} · γ {fmt(imu.gyro.g)}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-muted)]">Compass / Tilt (°)</div>
          <div className="font-mono-tabular text-sm font-bold mt-1.5">
            α {fmt(imu.orient.a, 1)} · β {fmt(imu.orient.b, 1)} · γ {fmt(imu.orient.g, 1)}
          </div>
        </div>
        <div className="surface-card p-4">
          <div className="text-xs text-[var(--text-muted)]">Screen Orientation</div>
          <div className="font-mono-tabular text-sm font-bold mt-1.5">{telemetry.orientation}</div>
        </div>
      </div>
    </div>
  );
};

export const DisplayView: React.FC<{
  telemetry: DeviceTelemetry;
  fps: number;
  onBack: () => void;
  onStartPixelTest: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}> = ({telemetry, fps, onBack, onStartPixelTest, onOpenSettings, onToast}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const wakeLockRef = useRef<{release: () => Promise<void>} | null>(null);
  const visitedGridRef = useRef<Set<string>>(new Set());

  const [touchCount, setTouchCount] = useState(0);
  const [coveragePct, setCoveragePct] = useState(0);
  const [wakeLocked, setWakeLocked] = useState(false);

  const COLS = 6;
  const ROWS = 4;

  const playTone = (mode: 'left' | 'right' | 'sweep') => {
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
        osc.frequency.setValueAtTime(180, now);
        osc.frequency.exponentialRampToValueAtTime(2400, now + 0.9);
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.exponentialRampToValueAtTime(0.18, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
        osc.connect(gain).connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 1);
        onToast('180 Hz → 2.4 kHz speaker sweep');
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
        onToast(pan < 0 ? '440 Hz left channel' : '523 Hz right channel');
      }
    } catch {
      onToast('Audio output unavailable');
    }
  };

  const testVoiceSpeech = () => {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance('Speaker clarity test. Left and right audio check.');
      u.rate = 1.05;
      window.speechSynthesis.speak(u);
      onToast('Playing voice clarity sample');
    } else {
      onToast('Speech synthesis unsupported on this browser');
    }
  };

  const toggleWakeLock = async () => {
    const nav = navigator as Navigator & {
      wakeLock?: {request: (type: 'screen') => Promise<{release: () => Promise<void>}>};
    };
    if (wakeLocked && wakeLockRef.current) {
      await wakeLockRef.current.release();
      wakeLockRef.current = null;
      setWakeLocked(false);
      onToast('Screen Wake Lock released');
      return;
    }
    if (!nav.wakeLock?.request) {
      onToast('Screen Wake Lock unsupported in this browser');
      return;
    }
    try {
      wakeLockRef.current = await nav.wakeLock.request('screen');
      setWakeLocked(true);
      onToast('Screen Wake Lock active (screen will stay awake)');
    } catch {
      onToast('Wake Lock request rejected');
    }
  };

  const drawCanvasRef = useRef<(() => void) | null>(null);

  const resetTouchGrid = () => {
    visitedGridRef.current.clear();
    setCoveragePct(0);
    drawCanvasRef.current?.();
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let latestPoints: Array<{x: number; y: number}> = [];
    let pointerDown = false;

    const draw = () => {
      rafId = 0;
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.width;
      const h = canvas.height;
      const cellW = w / COLS;
      const cellH = h / ROWS;

      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = '#101410';
      ctx.fillRect(0, 0, w, h);

      // Draw digitizer zone grid
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const hit = visitedGridRef.current.has(`${r}:${c}`);
          if (hit) {
            ctx.fillStyle = 'rgba(46, 204, 113, 0.22)';
            ctx.fillRect(c * cellW + 1, r * cellH + 1, cellW - 2, cellH - 2);
          }
          ctx.strokeStyle = hit ? 'rgba(46, 204, 113, 0.45)' : 'rgba(255, 255, 255, 0.08)';
          ctx.lineWidth = dpr;
          ctx.strokeRect(c * cellW, r * cellH, cellW, cellH);
        }
      }

      ctx.fillStyle = '#8aa894';
      ctx.font = `${12 * dpr}px monospace`;
      if (!latestPoints.length && visitedGridRef.current.size === 0) {
        ctx.fillText('Swipe across every grid square to verify digitizer', 14 * dpr, 24 * dpr);
      }

      latestPoints.forEach((p, i) => {
        ctx.beginPath();
        ctx.arc(p.x * dpr, p.y * dpr, 20 * dpr, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(46, 204, 113, 0.35)';
        ctx.fill();
        ctx.strokeStyle = '#2ecc71';
        ctx.lineWidth = 2 * dpr;
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`#${i + 1}`, (p.x + 24) * dpr, p.y * dpr);
      });
    };

    drawCanvasRef.current = draw;

    const recordPoints = (pts: Array<{x: number; y: number}>) => {
      const cw = canvas.clientWidth || 1;
      const ch = canvas.clientHeight || 1;
      let changed = false;
      for (const p of pts) {
        const c = Math.max(0, Math.min(COLS - 1, Math.floor((p.x / cw) * COLS)));
        const r = Math.max(0, Math.min(ROWS - 1, Math.floor((p.y / ch) * ROWS)));
        const k = `${r}:${c}`;
        if (!visitedGridRef.current.has(k)) {
          visitedGridRef.current.add(k);
          changed = true;
        }
      }
      if (changed) {
        setCoveragePct(Math.round((visitedGridRef.current.size / (COLS * ROWS)) * 100));
      }
      latestPoints = pts;
      setTouchCount(pts.length);
      if (!rafId) rafId = requestAnimationFrame(draw);
    };

    const syncSize = () => {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
      draw();
    };

    const handleTouch = (e: TouchEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const pts = Array.from(e.touches).map((t) => ({x: t.clientX - rect.left, y: t.clientY - rect.top}));
      recordPoints(pts);
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointerDown = true;
      const rect = canvas.getBoundingClientRect();
      recordPoints([{x: e.clientX - rect.left, y: e.clientY - rect.top}]);
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || !pointerDown) return;
      const rect = canvas.getBoundingClientRect();
      recordPoints([{x: e.clientX - rect.left, y: e.clientY - rect.top}]);
    };

    const handlePointerUp = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      pointerDown = false;
      recordPoints([]);
    };

    const ro = new ResizeObserver(syncSize);
    ro.observe(canvas);

    canvas.addEventListener('touchstart', handleTouch, {passive: false});
    canvas.addEventListener('touchmove', handleTouch, {passive: false});
    canvas.addEventListener('touchend', handleTouch, {passive: false});
    canvas.addEventListener('pointerdown', handlePointerDown);
    canvas.addEventListener('pointermove', handlePointerMove);
    canvas.addEventListener('pointerup', handlePointerUp);
    canvas.addEventListener('pointerleave', handlePointerUp);
    syncSize();

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      canvas.removeEventListener('touchstart', handleTouch);
      canvas.removeEventListener('touchmove', handleTouch);
      canvas.removeEventListener('touchend', handleTouch);
      canvas.removeEventListener('pointerdown', handlePointerDown);
      canvas.removeEventListener('pointermove', handlePointerMove);
      canvas.removeEventListener('pointerup', handlePointerUp);
      canvas.removeEventListener('pointerleave', handlePointerUp);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
      if (wakeLockRef.current) {
        void wakeLockRef.current.release();
      }
    };
  }, []);

  return (
    <div>
      <SubViewHeader title="Display, Touch & Audio" onBack={onBack} onOpenSettings={onOpenSettings} />
      <div className="surface-card p-5 mb-3">
        <div className="text-xs font-medium text-[var(--text-muted)]">Detected panel specs</div>
        <div className="font-mono-tabular text-xl font-bold mt-1">
          {telemetry.screenW} × {telemetry.screenH}{' '}
          <span className="text-xs font-normal text-[var(--text-muted)]">@ {telemetry.dpr}x DPR</span>
        </div>
        <div className="text-xs text-[var(--text-muted)] mt-1">
          Viewport {telemetry.viewportW}×{telemetry.viewportH} · {telemetry.colorDepth}-bit ·{' '}
          {telemetry.gamutP3 ? 'Display P3' : 'sRGB'} · Measured {fps} Hz
        </div>

        <div className="flex flex-wrap gap-2 mt-4">
          <button
            type="button"
            onClick={onStartPixelTest}
            className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 cursor-pointer">
            Dead-pixel &amp; burn-in test
          </button>
          <button
            type="button"
            onClick={() => void toggleWakeLock()}
            className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
              wakeLocked
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-[var(--surface-2)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
            }`}>
            <Sun className="w-3.5 h-3.5" />
            {wakeLocked ? 'Wake Lock Active' : 'Test Wake Lock'}
          </button>
        </div>

        <div className="mt-4 pt-4 border-t border-[var(--border)]">
          <div className="text-xs font-semibold text-[var(--text-muted)] mb-2">Speakers &amp; Haptics</div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => playTone('left')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
              Left speaker
            </button>
            <button
              type="button"
              onClick={() => playTone('right')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
              Right speaker
            </button>
            <button
              type="button"
              onClick={() => playTone('sweep')}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
              Freq sweep
            </button>
            <button
              type="button"
              onClick={testVoiceSpeech}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 cursor-pointer">
              <Volume2 className="w-3.5 h-3.5" />
              Voice clarity
            </button>
            <button
              type="button"
              onClick={() => {
                if (navigator.vibrate) {
                  navigator.vibrate([80, 40, 80, 40, 180]);
                  onToast('Vibration pulse triggered');
                } else {
                  onToast('Vibration API unsupported on this browser');
                }
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
              Test vibration
            </button>
          </div>
        </div>
      </div>

      <div className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <div className="font-bold text-sm">Multi-touch digitizer coverage grid</div>
            <div className="text-xs text-[var(--text-muted)]">
              Max touch points: {telemetry.maxTouchPoints} · Coverage:{' '}
              <strong className="font-mono-tabular text-[var(--text)]">{coveragePct}%</strong>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono-tabular text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400">
              {touchCount} active
            </span>
            <button
              type="button"
              onClick={resetTouchGrid}
              aria-label="Reset touch grid"
              className="min-h-[32px] px-2.5 rounded-lg text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1 cursor-pointer">
              <RotateCcw className="w-3 h-3" />
              Reset
            </button>
          </div>
        </div>
        <canvas
          ref={canvasRef}
          className="w-full h-[240px] rounded-2xl bg-[#101410] border border-[var(--pcb-border)] touch-none block"
        />
      </div>
    </div>
  );
};

export const MediaView: React.FC<{
  telemetry: DeviceTelemetry;
  onBack: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}> = ({telemetry, onBack, onRefresh, onOpenSettings, onToast}) => {
  const [micActive, setMicActive] = useState(false);
  const [recordingClip, setRecordingClip] = useState(false);
  const [clipUrl, setClipUrl] = useState<string | null>(null);
  const [camActive, setCamActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [camMeta, setCamMeta] = useState<string>('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [snapshotUrl, setSnapshotUrl] = useState<string | null>(null);

  const micBarRef = useRef<HTMLDivElement | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const camStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const micRafRef = useRef<number>(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const stopMic = useCallback(() => {
    if (micRafRef.current) cancelAnimationFrame(micRafRef.current);
    micRafRef.current = 0;
    micStreamRef.current?.getTracks().forEach((t) => t.stop());
    micStreamRef.current = null;
    if (micBarRef.current) micBarRef.current.style.width = '0%';
    setMicActive(false);
  }, []);

  const stopCam = useCallback(() => {
    camStreamRef.current?.getTracks().forEach((t) => t.stop());
    camStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setCamActive(false);
    setTorchSupported(false);
    setTorchOn(false);
    setCamMeta('');
  }, []);

  useEffect(() => {
    return () => {
      stopMic();
      stopCam();
      if (clipUrl) URL.revokeObjectURL(clipUrl);
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close();
      }
    };
  }, [clipUrl, stopCam, stopMic]);

  const toggleMic = async () => {
    if (micActive) {
      stopMic();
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
      setMicActive(true);
      onRefresh();

      const step = () => {
        if (!micStreamRef.current) return;
        analyser.getByteFrequencyData(buf);
        let sum = 0;
        for (let i = 0; i < buf.length; i++) sum += buf[i];
        const avg = sum / buf.length;
        const pct = Math.min(100, Math.round((avg / 128) * 100));
        if (micBarRef.current) micBarRef.current.style.width = `${pct}%`;
        micRafRef.current = requestAnimationFrame(step);
      };
      micRafRef.current = requestAnimationFrame(step);
    } catch {
      onToast('Microphone blocked — allow it in Settings');
    }
  };

  const recordVoiceLoopback = async () => {
    if (recordingClip) return;
    if (typeof MediaRecorder === 'undefined') {
      onToast('MediaRecorder unsupported in this browser');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({audio: true});
      const chunks: BlobPart[] = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, {type: recorder.mimeType || 'audio/webm'});
        if (clipUrl) URL.revokeObjectURL(clipUrl);
        setClipUrl(URL.createObjectURL(blob));
        setRecordingClip(false);
        onToast('2.5s voice clip recorded — press Play to verify mic & speaker');
      };
      setRecordingClip(true);
      recorder.start();
      setTimeout(() => {
        if (recorder.state === 'recording') recorder.stop();
      }, 2500);
    } catch {
      setRecordingClip(false);
      onToast('Microphone permission required for voice loopback');
    }
  };

  const startCam = async (targetFacing: 'environment' | 'user') => {
    stopCam();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({video: {facingMode: targetFacing}});
      camStreamRef.current = stream;
      setFacingMode(targetFacing);
      setCamActive(true);
      onRefresh();

      const track = stream.getVideoTracks()[0];
      const settings = track?.getSettings?.();
      if (settings?.width && settings?.height) {
        setCamMeta(`${settings.width}×${settings.height}${settings.frameRate ? ` @ ${Math.round(settings.frameRate)}fps` : ''}`);
      }
      const caps = track?.getCapabilities?.() as MediaTrackCapabilities & {torch?: boolean};
      setTorchSupported(Boolean(caps?.torch));

      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    } catch {
      onToast('Camera blocked or lens unavailable — check Settings');
    }
  };

  const toggleTorch = async () => {
    const track = camStreamRef.current?.getVideoTracks()[0];
    if (!track || !torchSupported) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({advanced: [{torch: next} as MediaTrackConstraintSet]});
      setTorchOn(next);
      onToast(next ? 'Flashlight ON' : 'Flashlight OFF');
    } catch {
      onToast('Flashlight toggle rejected by camera driver');
    }
  };

  const captureSnapshot = () => {
    const vid = videoRef.current;
    if (!vid || !vid.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = vid.videoWidth;
    c.height = vid.videoHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(vid, 0, 0);
    setSnapshotUrl(c.toDataURL('image/jpeg', 0.85));
    onToast(`Snapshot captured (${vid.videoWidth}×${vid.videoHeight})`);
  };

  const m = telemetry.mediaDevices;

  return (
    <div>
      <SubViewHeader title="Camera & Microphone" onBack={onBack} onRefresh={onRefresh} onOpenSettings={onOpenSettings} />
      <div className="surface-card p-5 mb-3">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
          <div>
            <div className="font-mono-tabular text-lg font-bold">{m.video}</div>
            <div className="text-xs text-[var(--text-muted)]">Cameras</div>
          </div>
          <div>
            <div className="font-mono-tabular text-lg font-bold">{m.audioIn}</div>
            <div className="text-xs text-[var(--text-muted)]">Mics</div>
          </div>
          <div>
            <div className="font-mono-tabular text-lg font-bold">{m.audioOut}</div>
            <div className="text-xs text-[var(--text-muted)]">Outputs</div>
          </div>
          <div>
            <div className="text-lg font-bold">{telemetry.vibrateSupported ? 'Yes' : 'No'}</div>
            <div className="text-xs text-[var(--text-muted)]">Haptics</div>
          </div>
        </div>
        <div className="text-center text-xs text-[var(--text-muted)] mt-4 pt-3 border-t border-[var(--border)]">
          {m.labels.length > 0
            ? `Detected: ${m.labels.slice(0, 3).join(' · ')}${m.labels.length > 3 ? ` +${m.labels.length - 3} more` : ''}`
            : 'Real hardware counts from MediaDevices API (allow camera/mic in Settings to see device names).'}
        </div>
      </div>

      <div className="surface-card p-5 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm">Microphone Meter &amp; Voice Loopback</div>
            <div className="text-xs text-[var(--text-muted)]">
              {recordingClip
                ? 'Recording 2.5s voice sample — speak now...'
                : micActive
                  ? 'Listening to live microphone input'
                  : 'Verify mic input level or record a loopback clip'}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void toggleMic()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 cursor-pointer">
              {micActive ? 'Stop mic' : 'Live meter'}
            </button>
            <button
              type="button"
              disabled={recordingClip}
              onClick={() => void recordVoiceLoopback()}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer">
              <Mic className="w-3.5 h-3.5" />
              {recordingClip ? 'Recording...' : '2.5s Loopback'}
            </button>
          </div>
        </div>
        <div className="mt-3.5 h-2.5 rounded-full bg-[var(--surface-2)] overflow-hidden">
          <div
            ref={micBarRef}
            className="h-full rounded-full bg-[var(--green-bright)] transition-[width] duration-75"
            style={{width: '0%'}}
          />
        </div>
        {clipUrl && (
          <div className="mt-3 pt-3 border-t border-[var(--border)]">
            <audio src={clipUrl} controls className="w-full h-9" />
          </div>
        )}
      </div>

      <div className="surface-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm">Camera Sensor, Lens Switch &amp; Flashlight</div>
            <div className="text-xs text-[var(--text-muted)]">
              {camActive
                ? `${facingMode === 'environment' ? 'Rear' : 'Front'} camera active${camMeta ? ` · ${camMeta}` : ''}`
                : 'Test rear/front lenses, capture snapshot & verify torch'}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => (camActive ? stopCam() : void startCam(facingMode))}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 cursor-pointer">
              {camActive ? 'Stop camera' : 'Start camera'}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = facingMode === 'environment' ? 'user' : 'environment';
                if (camActive) void startCam(next);
                else setFacingMode(next);
              }}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 cursor-pointer">
              <SwitchCamera className="w-3.5 h-3.5" />
              {facingMode === 'environment' ? 'Use Front' : 'Use Rear'}
            </button>
            {camActive && (
              <button
                type="button"
                onClick={captureSnapshot}
                className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 cursor-pointer">
                <Camera className="w-3.5 h-3.5" />
                Snapshot
              </button>
            )}
            {camActive && torchSupported && (
              <button
                type="button"
                onClick={() => void toggleTorch()}
                className={`min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 cursor-pointer ${
                  torchOn
                    ? 'bg-amber-400 text-[#1c1705] border-amber-500'
                    : 'bg-[var(--surface-2)] border-[var(--border)]'
                }`}>
                <Flashlight className="w-3.5 h-3.5" />
                {torchOn ? 'Torch ON' : 'Torch'}
              </button>
            )}
          </div>
        </div>

        <video
          ref={videoRef}
          className={`w-full max-h-[260px] rounded-2xl bg-[#0d100d] object-cover mt-3 ${camActive ? 'block' : 'hidden'}`}
          autoPlay
          playsInline
          muted
        />

        {snapshotUrl && (
          <div className="mt-3 pt-3 border-t border-[var(--border)]">
            <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-2">
              <span>Captured sensor snapshot</span>
              <button
                type="button"
                onClick={() => setSnapshotUrl(null)}
                className="font-semibold hover:underline cursor-pointer">
                Clear
              </button>
            </div>
            <img
              src={snapshotUrl}
              alt="Camera sensor test capture"
              className="w-full max-h-[200px] rounded-xl object-cover border border-[var(--border)]"
            />
          </div>
        )}
      </div>
    </div>
  );
};

export const BenchmarksView: React.FC<{
  onBack: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}> = ({onBack, onOpenSettings, onToast}) => {
  const [cpuLoading, setCpuLoading] = useState(false);
  const [cpuRes, setCpuRes] = useState<CpuBenchmarkResult | null>(null);
  const [gpuRes] = useState<WebGlAuditResult>(() => runWebGlAudit());
  const [keyLog, setKeyLog] = useState<string[]>([]);
  const [gamepads, setGamepads] = useState<string[]>([]);
  const [clipStatus, setClipStatus] = useState<string>('Verify clipboard write & read');
  const apis = checkExtraApis();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const label = `${e.key === ' ' ? 'Space' : e.key} (${e.code})`;
      setKeyLog((prev) => [label, ...prev.slice(0, 7)]);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleCpuBench = async () => {
    setCpuLoading(true);
    try {
      const res = await runCpuBenchmark();
      setCpuRes(res);
      onToast(`CPU score: ${res.score} (${res.rating})`);
    } finally {
      setCpuLoading(false);
    }
  };

  const scanGamepads = () => {
    if (!navigator.getGamepads) {
      onToast('Gamepad API unavailable');
      return;
    }
    const found = Array.from(navigator.getGamepads())
      .filter((g): g is Gamepad => Boolean(g))
      .map((g) => `${g.id} (${g.buttons.length} buttons)`);
    setGamepads(found);
    onToast(found.length ? `Found ${found.length} controller(s)` : 'No controllers connected');
  };

  const testClipboard = async () => {
    if (!navigator.clipboard) {
      setClipStatus('Clipboard API unavailable');
      return;
    }
    try {
      const marker = `OpenPhone-OK-${Date.now().toString().slice(-4)}`;
      await navigator.clipboard.writeText(marker);
      setClipStatus(`Write PASS ("${marker}")`);
      onToast('Clipboard write verified');
    } catch {
      setClipStatus('Clipboard write blocked by browser');
    }
  };

  const testShare = async () => {
    if (typeof navigator.share !== 'function') {
      onToast('Web Share API unsupported on this browser');
      return;
    }
    try {
      await navigator.share({
        title: 'OpenPhone Manager Test',
        text: 'Web Share Sheet hardware test successful.',
      });
      onToast('Share sheet verified');
    } catch {
      // Dismissed
    }
  };

  return (
    <div>
      <SubViewHeader title="Benchmarks & Hardware Lab" onBack={onBack} onOpenSettings={onOpenSettings} />

      {/* CPU Benchmark */}
      <div className="surface-card p-5 mb-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-bold text-sm flex items-center gap-1.5">
              <Cpu className="w-4 h-4" />
              CPU Compute Benchmark
            </div>
            <div className="text-xs text-[var(--text-muted)]">
              Prime sieve (140k) + 250k floating-point math loop
            </div>
          </div>
          <button
            type="button"
            disabled={cpuLoading}
            onClick={() => void handleCpuBench()}
            className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 disabled:opacity-50 cursor-pointer">
            {cpuLoading ? 'Running...' : 'Run CPU Test'}
          </button>
        </div>

        {cpuRes && (
          <div className="grid grid-cols-3 gap-2.5 mt-4">
            <div className="p-3 rounded-xl bg-[var(--surface-2)] text-center">
              <div className="font-mono-tabular text-lg font-bold">{cpuRes.score}</div>
              <div className="text-[11px] text-[var(--text-muted)]">Score</div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--surface-2)] text-center">
              <div className="font-mono-tabular text-lg font-bold">{cpuRes.durationMs} ms</div>
              <div className="text-[11px] text-[var(--text-muted)]">Elapsed</div>
            </div>
            <div className="p-3 rounded-xl bg-[var(--surface-2)] text-center">
              <div className="text-lg font-bold">{cpuRes.rating}</div>
              <div className="text-[11px] text-[var(--text-muted)]">Tier</div>
            </div>
          </div>
        )}
      </div>

      {/* GPU Deep Audit */}
      <div className="surface-card p-5 mb-3">
        <div className="font-bold text-sm mb-3">GPU &amp; WebGL2 Capabilities</div>
        <div className="space-y-2 text-xs">
          <div className="flex justify-between gap-3 py-1 border-b border-[var(--border)]">
            <span className="text-[var(--text-muted)]">Renderer</span>
            <span className="font-mono-tabular text-right break-words">{gpuRes.renderer}</span>
          </div>
          <div className="flex justify-between gap-3 py-1 border-b border-[var(--border)]">
            <span className="text-[var(--text-muted)]">WebGL2 Support</span>
            <span className="font-mono-tabular font-semibold">{gpuRes.webgl2 ? 'Yes (WebGL 2.0)' : 'WebGL 1.0 / No'}</span>
          </div>
          <div className="flex justify-between gap-3 py-1 border-b border-[var(--border)]">
            <span className="text-[var(--text-muted)]">Max Texture Size</span>
            <span className="font-mono-tabular font-semibold">{gpuRes.maxTextureSize} × {gpuRes.maxTextureSize} px</span>
          </div>
          <div className="flex justify-between gap-3 py-1">
            <span className="text-[var(--text-muted)]">Max Viewport</span>
            <span className="font-mono-tabular font-semibold">{gpuRes.maxViewport}</span>
          </div>
        </div>
      </div>

      {/* Hardware Key & Accessory Tester */}
      <div className="surface-card p-5 mb-3">
        <div className="flex items-center justify-between gap-3 mb-2">
          <div className="font-bold text-sm flex items-center gap-1.5">
            <Keyboard className="w-4 h-4" />
            Hardware Keys &amp; Controller Listener
          </div>
          <button
            type="button"
            onClick={scanGamepads}
            className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] inline-flex items-center gap-1.5 cursor-pointer">
            <Gamepad2 className="w-3.5 h-3.5" />
            Check Controllers
          </button>
        </div>
        <p className="text-xs text-[var(--text-muted)] mb-3">
          Press any physical button, Bluetooth keyboard key, or media control to verify key event delivery.
        </p>
        <div className="min-h-[44px] p-2.5 rounded-xl bg-[var(--surface-2)] flex flex-wrap items-center gap-1.5">
          {keyLog.length > 0 ? (
            keyLog.map((k, i) => (
              <span
                key={`${k}-${i}`}
                className="font-mono-tabular text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-[var(--surface)] border border-[var(--border)]">
                {k}
              </span>
            ))
          ) : (
            <span className="text-xs text-[var(--text-subtle)]">Waiting for keypress...</span>
          )}
        </div>
        {gamepads.length > 0 && (
          <div className="mt-2.5 font-mono-tabular text-xs text-emerald-700 dark:text-emerald-400">
            Connected: {gamepads.join(' · ')}
          </div>
        )}
      </div>

      {/* System Integration Checks */}
      <div className="surface-card p-5">
        <div className="font-bold text-sm mb-3">Clipboard, Share Sheet &amp; Extended APIs</div>
        <div className="flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            onClick={() => void testClipboard()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] cursor-pointer">
            Test Clipboard Write
          </button>
          <button
            type="button"
            onClick={() => void testShare()}
            className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 cursor-pointer">
            <Share2 className="w-3.5 h-3.5" />
            Test Native Share Sheet
          </button>
        </div>
        <div className="text-xs text-[var(--text-muted)] mb-3">{clipStatus}</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
          {Object.entries(apis).map(([name, supported]) => (
            <div key={name} className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-[var(--surface-2)]">
              <span className="capitalize text-[var(--text-muted)]">{name.replace(/([A-Z])/g, ' $1')}</span>
              <span
                className={`font-mono-tabular font-semibold ${
                  supported ? 'text-emerald-700 dark:text-emerald-400' : 'text-[var(--text-subtle)]'
                }`}>
                {supported ? 'Yes' : 'No'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const SecurityView: React.FC<{
  telemetry: DeviceTelemetry;
  permissions: PermissionEntry[];
  requestingKey: PermissionKey | 'all' | null;
  onRequestPermission: (key: PermissionKey) => void;
  onBack: () => void;
  onOpenSettings: () => void;
}> = ({telemetry, permissions, requestingKey, onRequestPermission, onBack, onOpenSettings}) => (
  <div>
    <SubViewHeader title="Environment & Permissions" onBack={onBack} onOpenSettings={onOpenSettings} />

    <div className="surface-card divide-y divide-[var(--border)] mb-4 overflow-hidden">
      <div className="px-5 py-3 flex items-center justify-between gap-3">
        <span className="text-sm">Secure Context (HTTPS)</span>
        <span
          className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
            telemetry.secureContext
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
              : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
          }`}>
          {telemetry.secureContext ? 'Secure' : 'Insecure'}
        </span>
      </div>
      <div className="px-5 py-3 flex items-center justify-between gap-3">
        <span className="text-sm">Cookies Enabled</span>
        <span
          className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
            telemetry.cookiesEnabled
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
              : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
          }`}>
          {telemetry.cookiesEnabled ? 'Yes' : 'No'}
        </span>
      </div>
      <div className="px-5 py-3 flex items-center justify-between gap-3">
        <span className="text-sm shrink-0">WebGL GPU</span>
        <span className="font-mono-tabular text-xs text-[var(--text-muted)] text-right truncate">
          {telemetry.gpu}
        </span>
      </div>
      <div className="px-5 py-3 flex items-center justify-between gap-3">
        <span className="text-sm">Service Workers</span>
        <span
          className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
            telemetry.serviceWorkerSupported
              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
              : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
          }`}>
          {telemetry.serviceWorkerSupported ? 'Supported' : 'No'}
        </span>
      </div>
    </div>

    <div className="flex items-center justify-between mb-3 px-1">
      <h2 className="text-sm font-bold">Browser permission states</h2>
      <button
        type="button"
        onClick={onOpenSettings}
        className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline inline-flex items-center gap-1 cursor-pointer">
        <ShieldCheck className="w-3.5 h-3.5" />
        Manage in Settings
      </button>
    </div>

    <div className="surface-card divide-y divide-[var(--border)] overflow-hidden">
      {permissions.map((p) => {
        const busy = requestingKey === p.key || requestingKey === 'all';
        return (
          <div key={p.key} className="px-5 py-3.5 flex items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold">{p.label}</div>
              <div className="text-xs text-[var(--text-muted)]">{p.description}</div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`text-[11px] font-bold px-2.5 py-1 rounded-full capitalize ${
                  p.state === 'granted'
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                    : p.state === 'denied'
                      ? 'bg-red-500/15 text-red-700 dark:text-red-400'
                      : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                }`}>
                {p.state}
              </span>
              {p.state !== 'granted' && p.canRequest && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onRequestPermission(p.key)}
                  className="min-h-[34px] px-3 rounded-lg text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 disabled:opacity-50 cursor-pointer">
                  {busy ? '...' : p.state === 'denied' ? 'Retry' : 'Allow'}
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  </div>
);

export const DiagnosticsView: React.FC<{
  telemetry: DeviceTelemetry;
  checks: DiagnosticCheck[];
  onBack: () => void;
  onRefresh: () => void;
  onOpenSettings: () => void;
  onToast: (msg: string) => void;
}> = ({telemetry, checks, onBack, onRefresh, onOpenSettings, onToast}) => {
  const passCount = checks.filter((c) => c.status === 'PASS').length;

  const exportTxt = () => {
    const text = [
      'OpenPhone Manager — Live Device Report',
      `Device: ${telemetry.deviceName} (${telemetry.platform} ${telemetry.osVersion})`,
      `Date: ${new Date().toISOString()}`,
      '',
      ...checks.map((c) => `[${c.status}] ${c.name}: ${c.detail}`),
    ].join('\n');
    const blob = new Blob([text], {type: 'text/plain'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'phone-hardware-report.txt';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast('Report exported (.txt)');
  };

  const exportJson = () => {
    const payload = {
      timestamp: new Date().toISOString(),
      device: telemetry.deviceName,
      platform: telemetry.platform,
      checks,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'phone-hardware-report.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onToast('Report exported (.json)');
  };

  return (
    <div>
      <SubViewHeader title="Hardware Report" onBack={onBack} onRefresh={onRefresh} onOpenSettings={onOpenSettings} />

      <div className="surface-card-dark p-5 mb-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[#8e978e] font-medium">Verified subsystems</div>
            <div className="font-mono-tabular text-4xl font-bold mt-1 leading-none">
              {passCount}
              <span className="text-[#7ea38c]">/{checks.length}</span>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={exportTxt}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 inline-flex items-center gap-1.5 cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              Export .txt
            </button>
            <button
              type="button"
              onClick={exportJson}
              className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#232823] text-[#f3f5f3] hover:bg-[#2d332d] inline-flex items-center gap-1.5 cursor-pointer">
              <Download className="w-3.5 h-3.5" />
              Export .json
            </button>
          </div>
        </div>
      </div>

      <div className="space-y-2.5">
        {checks.map((c) => (
          <div key={c.name} className="surface-card p-4 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-bold">{c.name}</div>
              <div className="text-xs text-[var(--text-muted)] break-words mt-0.5">{c.detail}</div>
            </div>
            <span
              className={`text-[11px] font-bold px-2.5 py-1 rounded-full shrink-0 ${
                c.status === 'PASS'
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : c.status === 'WARN'
                    ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
              }`}>
              {c.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

export interface NavEntry {
  id: ViewId;
  title: string;
  subtitle: string;
}
