export type ViewId =
  | 'dashboard'
  | 'quicktest'
  | 'benchmarks'
  | 'battery'
  | 'storage'
  | 'network'
  | 'sensors'
  | 'display'
  | 'media'
  | 'security'
  | 'diagnostics';

export type ThemeMode = 'light' | 'dark';

export interface UserPrefs {
  themeMode: ThemeMode;
  textScale: number;
}

export type PermissionKey =
  | 'camera'
  | 'microphone'
  | 'geolocation'
  | 'notifications'
  | 'motion'
  | 'persistent-storage'
  | 'clipboard-read';

export type PermissionStateValue = 'granted' | 'denied' | 'prompt' | 'unavailable';

export interface PermissionEntry {
  key: PermissionKey;
  label: string;
  description: string;
  state: PermissionStateValue;
  canRequest: boolean;
}

export interface GpsFix {
  lat: number;
  lon: number;
  acc: number;
  alt: number | null;
  speed: number | null;
}

export interface MediaDevicesSummary {
  video: number;
  audioIn: number;
  audioOut: number;
  labels: string[];
  checked: boolean;
}

export interface DeviceTelemetry {
  startedAt: number;
  deviceName: string;
  platform: string;
  osVersion: string;
  arch: string;
  gpu: string;
  cores: number | null;
  ramGb: number | null;
  online: boolean;
  netType: string;
  netEff: string;
  downlink: number | null;
  rtt: number | null;
  saveData: boolean;
  batterySupported: boolean;
  batteryLevel: number | null;
  charging: boolean | null;
  chargingTime: number | null;
  dischargingTime: number | null;
  storageUsageMb: number | null;
  storageQuotaMb: number | null;
  storagePersisted: boolean | null;
  screenW: number;
  screenH: number;
  viewportW: number;
  viewportH: number;
  dpr: number;
  colorDepth: number;
  orientation: string;
  gamutP3: boolean;
  hdr: boolean;
  maxTouchPoints: number;
  gpsStatus: string;
  gps: GpsFix | null;
  mediaDevices: MediaDevicesSummary;
  bluetoothSupported: boolean;
  nfcSupported: boolean;
  vibrateSupported: boolean;
  secureContext: boolean;
  cookiesEnabled: boolean;
  serviceWorkerSupported: boolean;
}

export interface LiveFrameSnapshot {
  fps: number;
  frameMs: number;
  maxObservedFps: number;
  fpsHistory: number[];
  heapUsedMb: number | null;
  heapLimitMb: number | null;
  sessionSec: number;
}

export interface DiagnosticCheck {
  name: string;
  status: 'PASS' | 'WARN' | 'INFO';
  detail: string;
}
