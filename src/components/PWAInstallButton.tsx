import { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export function PWAInstallButton({ compact = false }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => {
          void install();
        }}
        className={`flex cursor-pointer items-center gap-2 rounded-lg border border-sky-400/40 bg-slate-950/80 font-semibold text-sky-200 transition-colors hover:border-sky-300 hover:bg-slate-900/90 ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-3.5 text-sm'
        }`}
      >
        <Download className="h-4 w-4 text-sky-300" />
        <span className="whitespace-nowrap">Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`flex cursor-pointer items-center gap-2 rounded-lg border border-white/20 bg-slate-950/75 font-semibold text-slate-100 transition-colors hover:border-sky-300/60 hover:bg-slate-900/90 ${
          compact ? 'px-3 py-2 text-xs' : 'px-4 py-3.5 text-sm'
        }`}
      >
        <Smartphone className="h-4 w-4 text-sky-300" />
        <span className="whitespace-nowrap">{isIOS ? 'Add to Home' : 'Android / APK'}</span>
      </button>

      {showGuide && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ backgroundColor: 'rgba(6, 10, 18, 0.8)' }}
        >
          <div
            className="w-full max-w-md rounded-xl border border-white/15 p-5 text-white"
            style={{ backgroundColor: 'rgba(12, 18, 30, 0.96)' }}
          >
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-display text-lg font-bold tracking-wide">
                {isIOS ? 'Install on iPhone / iPad' : 'Install on Android / Build APK'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="cursor-pointer rounded-md p-1 text-slate-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="mt-3 space-y-2 text-xs leading-relaxed text-slate-300">
                <li>1. Tap the <strong>Share</strong> button in Safari.</li>
                <li>2. Choose <strong>Add to Home Screen</strong>.</li>
                <li>3. Open Biscayne Drive and rotate horizontally for landscape fullscreen.</li>
              </ol>
            ) : (
              <div className="mt-3 space-y-3 text-xs leading-relaxed text-slate-300">
                <p>
                  <strong className="text-white">Direct Android Install (Landscape Fullscreen):</strong>{' '}
                  Open this game in Chrome on Android, tap the browser menu (<strong>⋮</strong>), and choose{' '}
                  <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                </p>
                <p>
                  <strong className="text-white">Standalone .APK File:</strong>{' '}
                  This project includes <code className="text-teal-300">capacitor.config.ts</code> and an automated{' '}
                  <code className="text-teal-300">.github/workflows/android-apk.yml</code> workflow. Push to GitHub (or use PWABuilder with your deployed URL) to download a signed landscape-locked <code className="text-amber-300">.apk</code>.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="mt-4 w-full cursor-pointer rounded-lg bg-teal-400 py-2.5 text-xs font-bold text-slate-950 hover:bg-teal-300"
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      className="pointer-events-none fixed left-4 top-4 z-50 rounded-md border border-amber-400/40 px-3 py-1.5 text-xs font-medium text-amber-200"
      style={{ backgroundColor: 'rgba(15, 23, 42, 0.9)' }}
    >
      Offline mode · Cached assets active
    </div>
  );
}
