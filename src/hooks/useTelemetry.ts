import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import type {
  DeviceTelemetry,
  DiagnosticCheck,
  LiveFrameSnapshot,
  PermissionEntry,
  PermissionKey,
  PermissionStateValue,
} from '../types/telemetry';

interface NavigatorBattery {
  level: number;
  charging: boolean;
  chargingTime: number;
  dischargingTime: number;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

interface NavigatorNetwork {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface ExtendedNavigator extends Navigator {
  deviceMemory?: number;
  getBattery?: () => Promise<NavigatorBattery>;
  connection?: NavigatorNetwork;
  mozConnection?: NavigatorNetwork;
  webkitConnection?: NavigatorNetwork;
  userAgentData?: {
    getHighEntropyValues: (hints: string[]) => Promise<{
      model?: string;
      platform?: string;
      platformVersion?: string;
      architecture?: string;
      bitness?: string;
    }>;
  };
}

interface ExtendedPerformance extends Performance {
  memory?: {
    usedJSHeapSize: number;
    jsHeapSizeLimit: number;
  };
}

interface DeviceMotionEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

function getNetSnapshot() {
  const nav = navigator as ExtendedNavigator;
  const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
  return {
    online: navigator.onLine,
    netType: conn ? conn.type || (conn.effectiveType ? conn.effectiveType.toUpperCase() : 'Connected') : 'Unknown',
    netEff: conn?.effectiveType ? conn.effectiveType.toUpperCase() : '',
    downlink: typeof conn?.downlink === 'number' ? conn.downlink : null,
    rtt: typeof conn?.rtt === 'number' ? conn.rtt : null,
    saveData: Boolean(conn?.saveData),
  };
}

function getHeapSnapshot() {
  const perf = performance as ExtendedPerformance;
  if (perf?.memory) {
    return {
      heapUsedMb: perf.memory.usedJSHeapSize / (1024 * 1024),
      heapLimitMb: perf.memory.jsHeapSizeLimit / (1024 * 1024),
    };
  }
  return {heapUsedMb: null, heapLimitMb: null};
}

function detectGpuOnce(): string {
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return 'WebGL unavailable';
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext
      ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || gl.getParameter(gl.RENDERER)
      : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return String(name || 'WebGL GPU');
  } catch {
    return 'WebGL unavailable';
  }
}

export function formatBytesMb(mb: number | null): string {
  if (mb == null || Number.isNaN(mb)) return 'Unavailable';
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

export function formatDuration(sec: number | null): string {
  if (sec == null || !Number.isFinite(sec) || sec <= 0) return '';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

export function useTelemetry(onToast: (msg: string) => void) {
  const startedAtRef = useRef<number>(Date.now());
  const gpuCachedRef = useRef<string | null>(null);
  const motionPermRef = useRef<PermissionStateValue>(
    typeof DeviceMotionEvent !== 'undefined'
      ? typeof (DeviceMotionEvent as unknown as DeviceMotionEventWithPermission).requestPermission === 'function'
        ? 'prompt'
        : window.isSecureContext
          ? 'granted'
          : 'unavailable'
      : 'unavailable',
  );

  const [telemetry, setTelemetry] = useState<DeviceTelemetry>(() => {
    const nav = navigator as ExtendedNavigator;
    const net = getNetSnapshot();
    if (!gpuCachedRef.current) gpuCachedRef.current = detectGpuOnce();
    return {
      startedAt: startedAtRef.current,
      deviceName: 'This Phone',
      platform: navigator.platform || 'Unknown',
      osVersion: '',
      arch: '',
      gpu: gpuCachedRef.current,
      cores: navigator.hardwareConcurrency || null,
      ramGb: nav.deviceMemory || null,
      ...net,
      batterySupported: Boolean(nav.getBattery),
      batteryLevel: null,
      charging: null,
      chargingTime: null,
      dischargingTime: null,
      storageUsageMb: null,
      storageQuotaMb: null,
      storagePersisted: null,
      screenW: window.screen.width,
      screenH: window.screen.height,
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      dpr: window.devicePixelRatio || 1,
      colorDepth: window.screen.colorDepth || 24,
      orientation: window.screen.orientation?.type || 'portrait',
      gamutP3: Boolean(window.matchMedia?.('(color-gamut: p3)').matches),
      hdr: Boolean(window.matchMedia?.('(dynamic-range: high)').matches),
      maxTouchPoints: navigator.maxTouchPoints || 0,
      gpsStatus: 'Idle',
      gps: null,
      mediaDevices: {video: 0, audioIn: 0, audioOut: 0, labels: [], checked: false},
      bluetoothSupported: 'bluetooth' in navigator,
      nfcSupported: 'NDEFReader' in window,
      vibrateSupported: typeof navigator.vibrate === 'function',
      secureContext: Boolean(window.isSecureContext),
      cookiesEnabled: Boolean(navigator.cookieEnabled),
      serviceWorkerSupported: 'serviceWorker' in navigator,
    };
  });

  const [frameSnapshot, setFrameSnapshot] = useState<LiveFrameSnapshot>(() => ({
    fps: 0,
    frameMs: 0,
    maxObservedFps: 60,
    fpsHistory: [0, 0, 0, 0, 0, 0, 0, 0],
    ...getHeapSnapshot(),
    sessionSec: 0,
  }));

  const [permStates, setPermStates] = useState<Record<PermissionKey, PermissionStateValue>>({
    camera: 'unavailable',
    microphone: 'unavailable',
    geolocation: 'unavailable',
    notifications: 'unavailable',
    motion: motionPermRef.current,
    'persistent-storage': 'unavailable',
    'clipboard-read': 'unavailable',
  });

  const [requestingKey, setRequestingKey] = useState<PermissionKey | 'all' | null>(null);

  const readClientHints = useCallback(async () => {
    const nav = navigator as ExtendedNavigator;
    try {
      if (nav.userAgentData?.getHighEntropyValues) {
        const h = await nav.userAgentData.getHighEntropyValues([
          'model',
          'platform',
          'platformVersion',
          'architecture',
          'bitness',
        ]);
        setTelemetry((prev) => ({
          ...prev,
          deviceName: h.model || prev.deviceName,
          platform: h.platform || prev.platform,
          osVersion: h.platformVersion || prev.osVersion,
          arch: h.architecture ? `${h.architecture}${h.bitness ? ` ${h.bitness}-bit` : ''}` : prev.arch,
        }));
      } else {
        const ua = navigator.userAgent || '';
        const androidMatch = ua.match(/Android\s([\d.]+);\s*([^;)]+)/i);
        if (androidMatch) {
          setTelemetry((prev) => ({
            ...prev,
            platform: 'Android',
            osVersion: androidMatch[1],
            deviceName: androidMatch[2].trim(),
          }));
        } else if (/iPhone/i.test(ua)) {
          setTelemetry((prev) => ({...prev, platform: 'iOS', deviceName: 'iPhone'}));
        }
      }
    } catch {
      // Ignore client hints denial
    }
  }, []);

  const readStorage = useCallback(async () => {
    try {
      let usageMb: number | null = null;
      let quotaMb: number | null = null;
      let persisted: boolean | null = null;
      if (navigator.storage?.estimate) {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number') usageMb = est.usage / (1024 * 1024);
        if (typeof est.quota === 'number') quotaMb = est.quota / (1024 * 1024);
      }
      if (navigator.storage?.persisted) {
        persisted = await navigator.storage.persisted();
      }
      setTelemetry((prev) => ({
        ...prev,
        storageUsageMb: usageMb ?? prev.storageUsageMb,
        storageQuotaMb: quotaMb ?? prev.storageQuotaMb,
        storagePersisted: persisted ?? prev.storagePersisted,
      }));
      setPermStates((prev) => ({
        ...prev,
        'persistent-storage': persisted === true ? 'granted' : persisted === false ? 'prompt' : 'unavailable',
      }));
    } catch {
      // Ignore storage estimate failure
    }
  }, []);

  const readMediaDevices = useCallback(async () => {
    try {
      if (navigator.mediaDevices?.enumerateDevices) {
        const list = await navigator.mediaDevices.enumerateDevices();
        const labels = list.map((d) => d.label).filter(Boolean);
        setTelemetry((prev) => ({
          ...prev,
          mediaDevices: {
            video: list.filter((d) => d.kind === 'videoinput').length,
            audioIn: list.filter((d) => d.kind === 'audioinput').length,
            audioOut: list.filter((d) => d.kind === 'audiooutput').length,
            labels,
            checked: true,
          },
        }));
      }
    } catch {
      // Ignore enumerate failure
    }
  }, []);

  const permCleanupsRef = useRef<Array<() => void>>([]);

  const readPermissions = useCallback(async () => {
    permCleanupsRef.current.forEach((fn) => fn());
    permCleanupsRef.current = [];

    const queryable: Array<{key: PermissionKey; name: PermissionName}> = [
      {key: 'camera', name: 'camera' as PermissionName},
      {key: 'microphone', name: 'microphone' as PermissionName},
      {key: 'geolocation', name: 'geolocation'},
      {key: 'notifications', name: 'notifications'},
      {key: 'clipboard-read', name: 'clipboard-read' as PermissionName},
    ];

    const next: Partial<Record<PermissionKey, PermissionStateValue>> = {};

    if (navigator.permissions?.query) {
      await Promise.all(
        queryable.map(async ({key, name}) => {
          try {
            const status = await navigator.permissions.query({name});
            next[key] = status.state as PermissionStateValue;
            const handleChange = () => {
              setPermStates((prev) => ({...prev, [key]: status.state as PermissionStateValue}));
              if (key === 'camera' || key === 'microphone') {
                void readMediaDevices();
              }
            };
            status.addEventListener('change', handleChange);
            permCleanupsRef.current.push(() => status.removeEventListener('change', handleChange));
          } catch {
            if (key === 'notifications' && 'Notification' in window) {
              next[key] =
                Notification.permission === 'default'
                  ? 'prompt'
                  : (Notification.permission as PermissionStateValue);
            } else if (key === 'camera' || key === 'microphone') {
              next[key] = typeof navigator.mediaDevices?.getUserMedia === 'function' ? 'prompt' : 'unavailable';
            } else if (key === 'geolocation') {
              next[key] = 'geolocation' in navigator ? 'prompt' : 'unavailable';
            } else {
              next[key] = 'unavailable';
            }
          }
        }),
      );
    } else {
      const hasMedia = typeof navigator.mediaDevices?.getUserMedia === 'function';
      next.camera = hasMedia ? 'prompt' : 'unavailable';
      next.microphone = hasMedia ? 'prompt' : 'unavailable';
      next.geolocation = 'geolocation' in navigator ? 'prompt' : 'unavailable';
      next.notifications =
        'Notification' in window
          ? Notification.permission === 'default'
            ? 'prompt'
            : (Notification.permission as PermissionStateValue)
          : 'unavailable';
      next['clipboard-read'] = typeof navigator.clipboard?.readText === 'function' ? 'prompt' : 'unavailable';
    }

    if (navigator.storage?.persisted) {
      try {
        const persisted = await navigator.storage.persisted();
        next['persistent-storage'] = persisted ? 'granted' : 'prompt';
      } catch {
        next['persistent-storage'] = 'unavailable';
      }
    } else {
      next['persistent-storage'] = 'unavailable';
    }

    next.motion = motionPermRef.current;

    setPermStates((prev) => ({...prev, ...next}));
  }, [readMediaDevices]);

  const refreshBattery = useCallback(async () => {
    const nav = navigator as ExtendedNavigator;
    if (!nav.getBattery) {
      setTelemetry((prev) => ({...prev, batterySupported: false}));
      return null;
    }
    try {
      const bat = await nav.getBattery();
      const sync = () => {
        setTelemetry((prev) => ({
          ...prev,
          batterySupported: true,
          batteryLevel: Math.round(bat.level * 100),
          charging: Boolean(bat.charging),
          chargingTime: bat.chargingTime,
          dischargingTime: bat.dischargingTime,
        }));
      };
      sync();
      return {bat, sync};
    } catch {
      setTelemetry((prev) => ({...prev, batterySupported: false}));
      return null;
    }
  }, []);

  const refreshNetwork = useCallback(() => {
    const net = getNetSnapshot();
    setTelemetry((prev) => ({...prev, ...net}));
  }, []);

  const refreshAllProbes = useCallback(async () => {
    refreshNetwork();
    await Promise.all([readClientHints(), refreshBattery(), readStorage(), readMediaDevices(), readPermissions()]);
  }, [readClientHints, readMediaDevices, readPermissions, readStorage, refreshBattery, refreshNetwork]);

  // Initial probes + event listeners
  useEffect(() => {
    let batteryCleanup: (() => void) | undefined;

    void readClientHints();
    void readStorage();
    void readMediaDevices();
    void readPermissions();

    void refreshBattery().then((res) => {
      if (!res) return;
      const {bat, sync} = res;
      bat.addEventListener('levelchange', sync);
      bat.addEventListener('chargingchange', sync);
      bat.addEventListener('chargingtimechange', sync);
      bat.addEventListener('dischargingtimechange', sync);
      batteryCleanup = () => {
        bat.removeEventListener('levelchange', sync);
        bat.removeEventListener('chargingchange', sync);
        bat.removeEventListener('chargingtimechange', sync);
        bat.removeEventListener('dischargingtimechange', sync);
      };
    });

    const onNet = () => refreshNetwork();
    const onResize = () => {
      setTelemetry((prev) => ({
        ...prev,
        viewportW: window.innerWidth,
        viewportH: window.innerHeight,
        screenW: window.screen.width,
        screenH: window.screen.height,
        dpr: window.devicePixelRatio || 1,
        orientation: window.screen.orientation?.type || prev.orientation,
      }));
    };

    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);
    window.addEventListener('resize', onResize, {passive: true});

    const nav = navigator as ExtendedNavigator;
    const conn = nav.connection || nav.mozConnection || nav.webkitConnection;
    conn?.addEventListener?.('change', onNet);

    return () => {
      batteryCleanup?.();
      permCleanupsRef.current.forEach((fn) => fn());
      window.removeEventListener('online', onNet);
      window.removeEventListener('offline', onNet);
      window.removeEventListener('resize', onResize);
      conn?.removeEventListener?.('change', onNet);
    };
  }, [readClientHints, readMediaDevices, readPermissions, readStorage, refreshBattery, refreshNetwork]);

  // Visibility-aware, isolated 1Hz FPS & frame-time loop
  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      frameCount++;
      const diff = now - lastTs;
      if (diff >= 1000) {
        const currentFps = Math.round((frameCount * 1000) / diff);
        const frameMs = Number((diff / Math.max(1, frameCount)).toFixed(1));
        const heap = getHeapSnapshot();
        const sessionSec = Math.floor((Date.now() - startedAtRef.current) / 1000);

        setFrameSnapshot((prev) => ({
          fps: currentFps,
          frameMs,
          maxObservedFps: Math.max(prev.maxObservedFps, currentFps),
          fpsHistory: [...prev.fpsHistory.slice(1), currentFps],
          heapUsedMb: heap.heapUsedMb,
          heapLimitMb: heap.heapLimitMb,
          sessionSec,
        }));

        frameCount = 0;
        lastTs = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    const startLoop = () => {
      if (rafId || document.visibilityState === 'hidden') return;
      frameCount = 0;
      lastTs = performance.now();
      rafId = requestAnimationFrame(tick);
    };

    const stopLoop = () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') stopLoop();
      else startLoop();
    };

    startLoop();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const testGps = useCallback(() => {
    return new Promise<'granted' | 'denied' | 'timeout' | 'unavailable'>((resolve) => {
      if (!navigator.geolocation) {
        setTelemetry((prev) => ({...prev, gpsStatus: 'Geolocation unsupported'}));
        resolve('unavailable');
        return;
      }
      setTelemetry((prev) => ({...prev, gpsStatus: 'Requesting GPS fix...'}));
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setTelemetry((prev) => ({
            ...prev,
            gps: {
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              acc: pos.coords.accuracy,
              alt: pos.coords.altitude,
              speed: pos.coords.speed,
            },
            gpsStatus: 'GPS fix acquired',
          }));
          setPermStates((prev) => ({...prev, geolocation: 'granted'}));
          resolve('granted');
        },
        (err) => {
          setTelemetry((prev) => ({...prev, gpsStatus: `GPS error: ${err.message}`}));
          if (err.code === err.PERMISSION_DENIED) {
            setPermStates((prev) => ({...prev, geolocation: 'denied'}));
            resolve('denied');
          } else {
            resolve('timeout');
          }
        },
        {enableHighAccuracy: true, timeout: 10000},
      );
    });
  }, []);

  const requestPersistentStorage = useCallback(async () => {
    if (!navigator.storage?.persist) {
      onToast('Persistent storage unsupported in this browser');
      return false;
    }
    try {
      const granted = await navigator.storage.persist();
      setTelemetry((prev) => ({...prev, storagePersisted: granted}));
      setPermStates((prev) => ({...prev, 'persistent-storage': granted ? 'granted' : 'prompt'}));
      onToast(granted ? 'Persistent storage granted' : 'Persistent storage not granted by browser');
      return granted;
    } catch {
      onToast('Failed to request persistent storage');
      return false;
    }
  }, [onToast]);

  const requestPermission = useCallback(
    async (key: PermissionKey, silent = false): Promise<PermissionStateValue> => {
      setRequestingKey(key);
      let result: PermissionStateValue = permStates[key];

      try {
        if (key === 'camera') {
          if (!navigator.mediaDevices?.getUserMedia) {
            result = 'unavailable';
          } else {
            const stream = await navigator.mediaDevices.getUserMedia({video: true});
            stream.getTracks().forEach((t) => t.stop());
            result = 'granted';
            await readMediaDevices();
          }
        } else if (key === 'microphone') {
          if (!navigator.mediaDevices?.getUserMedia) {
            result = 'unavailable';
          } else {
            const stream = await navigator.mediaDevices.getUserMedia({audio: true});
            stream.getTracks().forEach((t) => t.stop());
            result = 'granted';
            await readMediaDevices();
          }
        } else if (key === 'geolocation') {
          const gpsRes = await testGps();
          result = gpsRes === 'granted' ? 'granted' : gpsRes === 'denied' ? 'denied' : permStates.geolocation;
        } else if (key === 'notifications') {
          if (!('Notification' in window)) {
            result = 'unavailable';
          } else {
            const res = await Notification.requestPermission();
            result = res === 'default' ? 'prompt' : (res as PermissionStateValue);
          }
        } else if (key === 'motion') {
          const dm = DeviceMotionEvent as unknown as DeviceMotionEventWithPermission;
          if (typeof dm !== 'undefined' && typeof dm.requestPermission === 'function') {
            const res = await dm.requestPermission();
            motionPermRef.current = res;
            result = res;
          } else {
            result = window.isSecureContext ? 'granted' : 'unavailable';
            motionPermRef.current = result;
          }
        } else if (key === 'persistent-storage') {
          const granted = await requestPersistentStorage();
          result = granted ? 'granted' : 'prompt';
        } else if (key === 'clipboard-read') {
          if (!navigator.clipboard?.readText) {
            result = 'unavailable';
          } else {
            await navigator.clipboard.readText();
            result = 'granted';
          }
        }
      } catch (err) {
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'SecurityError' || name === 'PermissionDeniedError') {
          result = 'denied';
        } else if (name === 'NotFoundError') {
          result = 'unavailable';
        }
      } finally {
        setPermStates((prev) => ({...prev, [key]: result}));
        await readPermissions();
        setRequestingKey(null);
      }

      if (!silent) {
        if (result === 'granted') onToast(`${key} permission granted`);
        else if (result === 'denied') onToast(`${key} blocked — enable it in browser site settings`);
        else if (result === 'unavailable') onToast(`${key} unavailable in this browser context`);
      }

      return result;
    },
    [onToast, permStates, readMediaDevices, readPermissions, requestPersistentStorage, testGps],
  );

  const requestAllMissingPermissions = useCallback(async () => {
    setRequestingKey('all');
    const order: PermissionKey[] = ['camera', 'microphone', 'geolocation', 'notifications', 'motion', 'persistent-storage'];
    let grantedCount = 0;
    for (const key of order) {
      if (permStates[key] === 'prompt') {
        const res = await requestPermission(key, true);
        if (res === 'granted') grantedCount++;
      }
    }
    setRequestingKey(null);
    await readPermissions();
    onToast(grantedCount > 0 ? `Granted ${grantedCount} permission${grantedCount > 1 ? 's' : ''}` : 'No additional permissions granted');
  }, [onToast, permStates, readPermissions, requestPermission]);

  const permissionEntries: PermissionEntry[] = useMemo(
    () => [
      {
        key: 'camera',
        label: 'Camera',
        description: 'Live camera preview & hardware label detection',
        state: permStates.camera,
        canRequest: permStates.camera !== 'unavailable',
      },
      {
        key: 'microphone',
        label: 'Microphone',
        description: 'Live input audio meter & mic enumeration',
        state: permStates.microphone,
        canRequest: permStates.microphone !== 'unavailable',
      },
      {
        key: 'geolocation',
        label: 'Location (GPS)',
        description: 'GNSS / GPS coordinate & accuracy fix',
        state: permStates.geolocation,
        canRequest: permStates.geolocation !== 'unavailable',
      },
      {
        key: 'notifications',
        label: 'Notifications',
        description: 'System alert & diagnostic notification capability',
        state: permStates.notifications,
        canRequest: permStates.notifications !== 'unavailable',
      },
      {
        key: 'motion',
        label: 'Motion & Orientation',
        description: 'Accelerometer, gyroscope & compass IMU stream',
        state: permStates.motion,
        canRequest: permStates.motion !== 'unavailable',
      },
      {
        key: 'persistent-storage',
        label: 'Persistent Storage',
        description: 'Protect local diagnostics & preferences from eviction',
        state: permStates['persistent-storage'],
        canRequest: permStates['persistent-storage'] !== 'unavailable',
      },
      {
        key: 'clipboard-read',
        label: 'Clipboard Read',
        description: 'Verify browser clipboard permission state',
        state: permStates['clipboard-read'],
        canRequest: permStates['clipboard-read'] !== 'unavailable',
      },
    ],
    [permStates],
  );

  const diagnostics: DiagnosticCheck[] = useMemo(
    () => [
      {
        name: 'Network Connectivity',
        status: telemetry.online ? 'PASS' : 'WARN',
        detail: telemetry.online
          ? `${telemetry.netEff || telemetry.netType}${telemetry.downlink != null ? ` · ${telemetry.downlink} Mbps` : ''}`
          : 'Device is offline',
      },
      {
        name: 'Battery Status API',
        status: telemetry.batteryLevel != null ? 'PASS' : 'INFO',
        detail:
          telemetry.batteryLevel != null
            ? `${telemetry.batteryLevel}% · ${telemetry.charging ? 'Charging' : 'On battery'}`
            : 'Restricted by browser',
      },
      {
        name: 'CPU & Display Frame Rate',
        status: frameSnapshot.fps >= 45 ? 'PASS' : 'INFO',
        detail: `${telemetry.cores || '?'} logical cores · ${frameSnapshot.fps} FPS (${frameSnapshot.frameMs} ms)`,
      },
      {
        name: 'GPU Renderer (WebGL)',
        status: telemetry.gpu && !telemetry.gpu.includes('unavailable') ? 'PASS' : 'WARN',
        detail: telemetry.gpu,
      },
      {
        name: 'Storage Quota API',
        status: telemetry.storageQuotaMb != null ? 'PASS' : 'INFO',
        detail: `${formatBytesMb(telemetry.storageUsageMb)} used of ${formatBytesMb(telemetry.storageQuotaMb)}`,
      },
      {
        name: 'Display & Multi-Touch',
        status: 'PASS',
        detail: `${telemetry.screenW}×${telemetry.screenH} @ ${telemetry.dpr}x · ${telemetry.maxTouchPoints} touch points`,
      },
      {
        name: 'Media Hardware',
        status: telemetry.mediaDevices.checked ? 'PASS' : 'INFO',
        detail: `${telemetry.mediaDevices.video} camera(s), ${telemetry.mediaDevices.audioIn} mic(s), ${telemetry.mediaDevices.audioOut} output(s)`,
      },
      {
        name: 'Secure Context (HTTPS)',
        status: telemetry.secureContext ? 'PASS' : 'WARN',
        detail: telemetry.secureContext
          ? 'Required hardware APIs unlocked'
          : 'Open over HTTPS or localhost to unlock camera/mic/sensors',
      },
    ],
    [frameSnapshot.fps, frameSnapshot.frameMs, telemetry],
  );

  return {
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
  };
}
