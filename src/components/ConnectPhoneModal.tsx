import React, {useEffect, useMemo, useState} from 'react';
import {Check, Copy, QrCode, Share2, Smartphone, X} from 'lucide-react';
import {generateQrMatrix} from '../utils/qrCode';

interface ConnectPhoneModalProps {
  open: boolean;
  onClose: () => void;
  onToast: (msg: string) => void;
}

export const ConnectPhoneModal: React.FC<ConnectPhoneModalProps> = ({open, onClose, onToast}) => {
  const [autoLaunchQuickTest, setAutoLaunchQuickTest] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const targetUrl = useMemo(() => {
    try {
      const url = new URL(window.location.href);
      if (autoLaunchQuickTest) url.searchParams.set('quicktest', '1');
      else url.searchParams.delete('quicktest');
      return url.toString();
    } catch {
      return window.location.href;
    }
  }, [autoLaunchQuickTest]);

  const qrMatrix = useMemo(() => (open ? generateQrMatrix(targetUrl) : null), [open, targetUrl]);

  if (!open) return null;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopied(true);
      onToast('Test link copied');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Clipboard unavailable — copy the URL below');
    }
  };

  const shareLink = async () => {
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'OpenPhone Manager — Quick Phone Test',
          text: 'Open on your phone to run the instant hardware diagnostic suite.',
          url: targetUrl,
        });
      } catch {
        // User dismissed share sheet
      }
    } else {
      await copyLink();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="connect-phone-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}>
      <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-3xl bg-[var(--surface)] text-[var(--text)] border border-[var(--border)] p-5 shadow-2xl">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h2 id="connect-phone-title" className="text-base font-bold tracking-tight">
                Connect Any Phone
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Scan with any phone camera to test immediately
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close connect phone modal"
            className="w-10 h-10 rounded-full border border-[var(--border)] bg-[var(--surface-2)] hover:bg-[var(--surface-hover)] flex items-center justify-center cursor-pointer shrink-0">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Toggle for auto-starting Quick Test */}
        <label className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-[var(--surface-2)] border border-[var(--border)] mb-4 cursor-pointer">
          <div className="min-w-0">
            <div className="text-xs font-semibold">Auto-start 60-Second Quick Test</div>
            <div className="text-[11px] text-[var(--text-muted)]">
              Connected phones jump straight into hardware diagnostics
            </div>
          </div>
          <input
            type="checkbox"
            checked={autoLaunchQuickTest}
            onChange={(e) => setAutoLaunchQuickTest(e.target.checked)}
            className="w-4 h-4 accent-emerald-500 shrink-0"
          />
        </label>

        {/* Crisp SVG QR Code */}
        <div className="flex flex-col items-center justify-center p-5 rounded-2xl bg-white border border-black/10 mb-4">
          {qrMatrix ? (
            <svg
              width="210"
              height="210"
              viewBox={`-4 -4 ${qrMatrix.length + 8} ${qrMatrix.length + 8}`}
              shapeRendering="crispEdges"
              role="img"
              aria-label="QR code to open OpenPhone Manager on another phone">
              <rect x="-4" y="-4" width={qrMatrix.length + 8} height={qrMatrix.length + 8} fill="#ffffff" />
              {qrMatrix.map((row, r) =>
                row.map((dark, c) =>
                  dark ? <rect key={`${r}-${c}`} x={c} y={r} width="1" height="1" fill="#111811" /> : null,
                ),
              )}
            </svg>
          ) : (
            <div className="text-xs text-slate-600 py-8 text-center">
              URL exceeds compact QR capacity — use Copy Link below.
            </div>
          )}
          <div className="flex items-center gap-1.5 mt-3 text-[11px] font-medium text-slate-600">
            <Smartphone className="w-3.5 h-3.5" />
            <span>Works on iOS Safari &amp; Android Chrome · No app install</span>
          </div>
        </div>

        {/* Direct URL box */}
        <div className="p-2.5 rounded-xl bg-[var(--surface-2)] border border-[var(--border)] font-mono-tabular text-[11px] text-[var(--text-muted)] break-all mb-3">
          {targetUrl}
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => void copyLink()}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--green-bright)] text-[#072011] hover:opacity-95 inline-flex items-center justify-center gap-1.5 cursor-pointer">
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy Link'}
          </button>
          <button
            type="button"
            onClick={() => void shareLink()}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-[var(--surface-2)] border border-[var(--border)] hover:bg-[var(--surface-hover)] inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Share2 className="w-4 h-4" />
            Share Link
          </button>
        </div>
      </div>
    </div>
  );
};
