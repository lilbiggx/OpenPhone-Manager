export interface CpuBenchmarkResult {
  durationMs: number;
  score: number;
  primesFound: number;
  rating: 'Fast' | 'Good' | 'Moderate';
}

export interface WebGlAuditResult {
  supported: boolean;
  webgl2: boolean;
  renderer: string;
  vendor: string;
  maxTextureSize: number;
  maxViewport: string;
  antialias: boolean;
}

export interface PingResult {
  samplesMs: number[];
  avgMs: number;
  minMs: number;
  maxMs: number;
  jitterMs: number;
  status: 'Excellent' | 'Good' | 'Fair' | 'Offline';
}

export interface StorageSpeedResult {
  ok: boolean;
  writeMs: number;
  readMs: number;
  bytesTested: number;
}

export interface ExtraApiCapabilities {
  wakeLock: boolean;
  webShare: boolean;
  webUsb: boolean;
  gamepad: boolean;
  speechSynthesis: boolean;
  clipboard: boolean;
  webRtc: boolean;
  webAudio: boolean;
  bluetooth: boolean;
  nfc: boolean;
  vibrate: boolean;
}

export function checkExtraApis(): ExtraApiCapabilities {
  return {
    wakeLock: 'wakeLock' in navigator,
    webShare: typeof navigator.share === 'function',
    webUsb: 'usb' in navigator,
    gamepad: typeof navigator.getGamepads === 'function',
    speechSynthesis: 'speechSynthesis' in window,
    clipboard: Boolean(navigator.clipboard),
    webRtc: typeof RTCPeerConnection !== 'undefined',
    webAudio: typeof AudioContext !== 'undefined' || 'webkitAudioContext' in window,
    bluetooth: 'bluetooth' in navigator,
    nfc: 'NDEFReader' in window,
    vibrate: typeof navigator.vibrate === 'function',
  };
}

// Runs a short, real prime sieve + floating-point matrix pass split across frames so the UI stays responsive
export async function runCpuBenchmark(): Promise<CpuBenchmarkResult> {
  const start = performance.now();
  const limit = 140000;
  const sieve = new Uint8Array(limit + 1);
  let primesFound = 0;

  // Chunk 1: Prime sieve
  for (let i = 2; i * i <= limit; i++) {
    if (!sieve[i]) {
      for (let j = i * i; j <= limit; j += i) sieve[j] = 1;
    }
  }
  for (let i = 2; i <= limit; i++) {
    if (!sieve[i]) primesFound++;
  }

  await new Promise((r) => setTimeout(r, 0));

  // Chunk 2: Floating-point trigonometric & multiply-add loop
  let acc = 0;
  for (let i = 1; i <= 250000; i++) {
    acc += Math.sin(i * 0.001) * Math.cos(i * 0.002) + Math.sqrt(i);
  }
  if (acc === -1) primesFound = 0; // prevent dead-code elimination

  const durationMs = Math.max(1, Number((performance.now() - start).toFixed(1)));
  // Normalized score where ~20ms -> ~5000 pts, ~50ms -> ~2000 pts
  const score = Math.round(100000 / durationMs);
  const rating: CpuBenchmarkResult['rating'] = score >= 2800 ? 'Fast' : score >= 1300 ? 'Good' : 'Moderate';

  return {durationMs, score, primesFound, rating};
}

export function runWebGlAudit(): WebGlAuditResult {
  try {
    const canvas = document.createElement('canvas');
    const gl2 = canvas.getContext('webgl2') as WebGL2RenderingContext | null;
    const gl =
      gl2 ||
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    if (!gl) {
      return {
        supported: false,
        webgl2: false,
        renderer: 'WebGL unavailable',
        vendor: 'Unknown',
        maxTextureSize: 0,
        maxViewport: 'N/A',
        antialias: false,
      };
    }

    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(
      (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null) || gl.getParameter(gl.RENDERER) || 'WebGL GPU',
    );
    const vendor = String(
      (ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null) || gl.getParameter(gl.VENDOR) || 'Unknown',
    );
    const maxTextureSize = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0);
    const vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | number[] | null;
    const maxViewport = vp && vp.length >= 2 ? `${vp[0]}×${vp[1]}` : 'N/A';
    const antialias = Boolean(gl.getContextAttributes()?.antialias);

    gl.getExtension('WEBGL_lose_context')?.loseContext();

    return {
      supported: true,
      webgl2: Boolean(gl2),
      renderer,
      vendor,
      maxTextureSize,
      maxViewport,
      antialias,
    };
  } catch {
    return {
      supported: false,
      webgl2: false,
      renderer: 'WebGL error',
      vendor: 'Unknown',
      maxTextureSize: 0,
      maxViewport: 'N/A',
      antialias: false,
    };
  }
}

export async function runPingTest(count = 5): Promise<PingResult> {
  if (!navigator.onLine) {
    return {samplesMs: [], avgMs: 0, minMs: 0, maxMs: 0, jitterMs: 0, status: 'Offline'};
  }

  const samplesMs: number[] = [];
  for (let i = 0; i < count; i++) {
    const t0 = performance.now();
    try {
      await fetch(`${window.location.origin}/?_ping=${Date.now()}_${i}`, {
        method: 'HEAD',
        cache: 'no-store',
      });
      samplesMs.push(Number((performance.now() - t0).toFixed(1)));
    } catch {
      try {
        await fetch(`${window.location.origin}/?_ping=${Date.now()}_${i}`, {
          method: 'GET',
          cache: 'no-store',
        });
        samplesMs.push(Number((performance.now() - t0).toFixed(1)));
      } catch {
        // Skip failed sample
      }
    }
  }

  if (!samplesMs.length) {
    return {samplesMs: [], avgMs: 0, minMs: 0, maxMs: 0, jitterMs: 0, status: 'Offline'};
  }

  const minMs = Math.min(...samplesMs);
  const maxMs = Math.max(...samplesMs);
  const avgMs = Number((samplesMs.reduce((a, b) => a + b, 0) / samplesMs.length).toFixed(1));
  let diffSum = 0;
  for (let i = 1; i < samplesMs.length; i++) {
    diffSum += Math.abs(samplesMs[i] - samplesMs[i - 1]);
  }
  const jitterMs = samplesMs.length > 1 ? Number((diffSum / (samplesMs.length - 1)).toFixed(1)) : 0;
  const status: PingResult['status'] = avgMs <= 60 ? 'Excellent' : avgMs <= 160 ? 'Good' : 'Fair';

  return {samplesMs, avgMs, minMs, maxMs, jitterMs, status};
}

export function runStorageSpeedTest(): StorageSpeedResult {
  const key = '__openphone_io_test__';
  const payload = 'A'.repeat(65536); // 64 KB
  try {
    const t0 = performance.now();
    localStorage.setItem(key, payload);
    const t1 = performance.now();
    const readBack = localStorage.getItem(key);
    const t2 = performance.now();
    localStorage.removeItem(key);
    return {
      ok: readBack?.length === payload.length,
      writeMs: Number((t1 - t0).toFixed(2)),
      readMs: Number((t2 - t1).toFixed(2)),
      bytesTested: payload.length,
    };
  } catch {
    return {ok: false, writeMs: 0, readMs: 0, bytesTested: 0};
  }
}
