import React, {useEffect} from 'react';
import {Check, Lock, Maximize2, RefreshCw, ShieldAlert, X} from 'lucide-react';
import type {PermissionEntry, PermissionKey, PermissionStateValue, UserPrefs} from '../types/telemetry';

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  prefs: UserPrefs;
  onChangePrefs: (next: UserPrefs) => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  permissions: PermissionEntry[];
  requestingKey: PermissionKey | 'all' | null;
  secureContext: boolean;
  onRequestPermission: (key: PermissionKey) => void;
  onRequestAllMissing: () => void;
  onRefreshPermissions: () => void;
}

const STATE_META: Record<PermissionStateValue, {label: string; cls: string}> = {
  granted: {label: 'Granted', cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'},
  prompt: {label: 'Not asked', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300'},
  denied: {label: 'Blocked', cls: 'bg-red-500/15 text-red-700 dark:text-red-400'},
  unavailable: {label: 'Unavailable', cls: 'bg-[var(--surface-2)] text-[var(--text-muted)]'},
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  onClose,
  prefs,
  onChangePrefs,
  isFullscreen,
  onToggleFullscreen,
  permissions,
  requestingKey,
  secureContext,
  onRequestPermission,
  onRequestAllMissing,
  onRefreshPermissions,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const missingCount = permissions.filter((p) => p.state === 'prompt' && p.canRequest).length;
  const blockedCount = permissions.filter((p) => p.state === 'denied').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}>
      <div className="w-full max-w-lg max-h-[88vh] overflow-y-auto rounded-3xl bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div>
            <h2 id="settings-modal-title" className="text-lg font-bold tracking-tight">
              Settings &amp; Permissions
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Display preferences and device hardware access
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-11 h-11 rounded-full border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Appearance & Scale */}
        <div className="space-y-4 pb-5 border-b border-[var(--border)]">
          <div>
            <div className="text-xs font-semibold text-[var(--text-muted)] mb-2">Appearance</div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onChangePrefs({...prefs, themeMode: 'light'})}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  prefs.themeMode === 'light'
                    ? 'bg-[var(--green-bright)] text-[#072011]'
                    : 'bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)]'
                }`}>
                Light
              </button>
              <button
                type="button"
                onClick={() => onChangePrefs({...prefs, themeMode: 'dark'})}
                className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  prefs.themeMode === 'dark'
                    ? 'bg-[var(--green-bright)] text-[#072011]'
                    : 'bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)]'
                }`}>
                Dark
              </button>
              <button
                type="button"
                onClick={onToggleFullscreen}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ml-auto">
                <Maximize2 className="w-3.5 h-3.5" />
                {isFullscreen ? 'Exit Full Screen' : 'Full Screen'}
              </button>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-semibold text-[var(--text-muted)] mb-2">
              <span>Text scale</span>
              <span className="font-mono-tabular">{Math.round(prefs.textScale * 100)}%</span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() =>
                  onChangePrefs({
                    ...prefs,
                    textScale: Math.max(0.8, Number((prefs.textScale - 0.1).toFixed(2))),
                  })
                }
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer">
                A-
              </button>
              <button
                type="button"
                onClick={() => onChangePrefs({...prefs, textScale: 1})}
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer">
                100%
              </button>
              <button
                type="button"
                onClick={() =>
                  onChangePrefs({
                    ...prefs,
                    textScale: Math.min(1.4, Number((prefs.textScale + 0.1).toFixed(2))),
                  })
                }
                className="min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] transition-colors cursor-pointer">
                A+
              </button>
            </div>
          </div>
        </div>

        {/* Device Permissions */}
        <div className="pt-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm font-bold tracking-tight">Device Permissions</h3>
              <p className="text-xs text-[var(--text-muted)]">
                Grant browser access for camera, mic, GPS, sensors &amp; storage
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onRefreshPermissions}
                aria-label="Refresh permission states"
                className="w-10 h-10 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] flex items-center justify-center transition-colors cursor-pointer">
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              {missingCount > 0 && (
                <button
                  type="button"
                  disabled={requestingKey !== null}
                  onClick={onRequestAllMissing}
                  className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 disabled:opacity-50 transition-opacity cursor-pointer whitespace-nowrap">
                  {requestingKey === 'all' ? 'Prompting...' : `Allow Missing (${missingCount})`}
                </button>
              )}
            </div>
          </div>

          {!secureContext && (
            <div className="mb-3 p-3 rounded-2xl bg-amber-500/12 border border-amber-500/25 text-xs flex items-start gap-2.5 text-amber-800 dark:text-amber-200">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                This page is not running in a secure HTTPS context. Camera, microphone, GPS, and motion sensors require HTTPS or localhost.
              </span>
            </div>
          )}

          {blockedCount > 0 && (
            <div className="mb-3 p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] text-xs flex items-start gap-2.5 text-[var(--text-muted)]">
              <Lock className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Blocked permissions cannot be re-prompted by web pages. Open your browser site settings (lock icon in the address bar) to change them to Allow.
              </span>
            </div>
          )}

          <div className="rounded-2xl border border-[var(--border)] overflow-hidden divide-y divide-[var(--border)] bg-[var(--surface-2)]/40">
            {permissions.map((perm) => {
              const meta = STATE_META[perm.state];
              const isBusy = requestingKey === perm.key || requestingKey === 'all';
              const isGranted = perm.state === 'granted';
              const isDenied = perm.state === 'denied';
              const isUnavailable = !perm.canRequest || perm.state === 'unavailable';

              return (
                <div key={perm.key} className="px-3.5 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold">{perm.label}</span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">{perm.description}</p>
                  </div>

                  <div className="shrink-0">
                    {isGranted ? (
                      <span
                        className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold text-emerald-700 dark:text-emerald-400 bg-emerald-500/10"
                        aria-label={`${perm.label} granted`}>
                        <Check className="w-3.5 h-3.5" />
                        Allowed
                      </span>
                    ) : isUnavailable ? (
                      <span className="text-xs text-[var(--text-subtle)] px-2">N/A</span>
                    ) : (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onRequestPermission(perm.key)}
                        className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 ${
                          isDenied
                            ? 'bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] text-[var(--text)]'
                            : 'bg-[var(--green-bright)] text-[#072011] hover:opacity-95'
                        }`}>
                        {isBusy ? 'Waiting...' : isDenied ? 'Retry' : 'Allow'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
