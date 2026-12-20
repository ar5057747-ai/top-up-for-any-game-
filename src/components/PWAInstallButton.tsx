import { Download, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'default' | 'compact' | 'block';
  className?: string;
}

export function PWAInstallButton({
  variant = 'default',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const baseClasses =
    variant === 'block'
      ? 'w-full justify-center py-2.5 px-4 text-sm'
      : variant === 'compact'
        ? 'py-2 px-3 text-xs'
        : 'py-2.5 px-4 text-xs sm:text-sm';

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-600/15 font-semibold text-blue-200 hover:bg-blue-600/25 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${baseClasses} ${className}`}
      >
        {isIOS ? (
          <Smartphone className="w-4 h-4 shrink-0" />
        ) : (
          <Download className="w-4 h-4 shrink-0" />
        )}
        <span>{isInstallable ? 'Install App' : isIOS ? 'Add to Home Screen' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="install-guide-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#0E111A] p-6 text-left shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <img
                  src="/pwa-192x192.png"
                  alt="SENGRA TOP-UP icon"
                  className="h-11 w-11 rounded-xl border border-white/10"
                />
                <div>
                  <h2 id="install-guide-title" className="font-display text-lg font-bold text-white">
                    Install SENGRA TOP-UP
                  </h2>
                  <p className="text-xs text-slate-400">Add to your phone home screen</p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close install instructions"
                onClick={() => setShowGuide(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-white/[0.06] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-5 space-y-3 text-sm text-slate-300 leading-relaxed">
              {isIOS ? (
                <>
                  <p>1. Tap the <strong>Share</strong> icon in Safari at the bottom of your screen.</p>
                  <p>2. Scroll down and select <strong>Add to Home Screen</strong>.</p>
                  <p>3. Tap <strong>Add</strong> to launch SENGRA TOP-UP as a standalone app.</p>
                </>
              ) : (
                <>
                  <p>1. Open this site in <strong>Chrome</strong> or <strong>Edge</strong> on Android.</p>
                  <p>2. Tap the browser menu (<strong>⋮</strong>) in the top-right corner.</p>
                  <p>3. Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="sengra-gradient-btn mt-6 w-full rounded-lg py-2.5 text-sm font-semibold text-white cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
