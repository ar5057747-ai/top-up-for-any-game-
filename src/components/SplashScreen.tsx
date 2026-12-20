import { useEffect, useState } from 'react';

interface SplashScreenProps {
  onFinish: () => void;
}

export function SplashScreen({ onFinish }: SplashScreenProps) {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFading(true), 650);
    const doneTimer = setTimeout(() => onFinish(), 950);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#07080D] transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="relative flex flex-col items-center">
        <div
          className="mb-5 h-20 w-20 overflow-hidden rounded-2xl border border-white/15 bg-[#0E111A] shadow-[0_18px_50px_-14px_rgba(37,99,235,0.55)]"
        >
          <img
            src="/pwa-192x192.png"
            alt=""
            className="h-full w-full object-cover"
          />
        </div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-white">
          SENGRA TOP-UP
        </h1>
        <p className="mt-1.5 text-xs font-medium tracking-[0.2em] uppercase text-blue-400">
          Gaming Recharge App
        </p>
      </div>
    </div>
  );
}
