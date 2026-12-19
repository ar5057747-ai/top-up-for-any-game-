import { useEffect, useState } from 'react';

interface GameLogoProps {
  logoUrl?: string | null;
  name: string;
  shortName: string;
  currencyName: string;
  accentColor?: string;
  variant?: 'card' | 'header' | 'thumb';
  placeholderHint?: string;
}

export function GameLogo({
  logoUrl,
  name,
  shortName,
  currencyName,
  accentColor = '#2563EB',
  variant = 'card',
  placeholderHint,
}: GameLogoProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [logoUrl]);

  const hasValidLogo = Boolean(logoUrl && logoUrl.trim() && !failed);

  const sizeClasses =
    variant === 'header'
      ? 'w-24 h-24 sm:w-28 sm:h-28 rounded-2xl p-3.5'
      : variant === 'thumb'
        ? 'w-20 h-20 rounded-xl p-2.5'
        : 'w-full h-full rounded-xl p-6 sm:p-7';

  const titleClasses =
    variant === 'header'
      ? 'text-sm sm:text-base leading-tight'
      : variant === 'thumb'
        ? 'text-[11px] leading-tight'
        : 'text-2xl sm:text-[1.7rem] leading-tight tracking-tight';

  const subtitleClasses =
    variant === 'header'
      ? 'text-[10px] mt-1'
      : variant === 'thumb'
        ? 'text-[9px] mt-0.5'
        : 'text-xs mt-2';

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden border border-white/[0.1] bg-[#0A0D16] shadow-[0_18px_40px_-18px_rgba(0,0,0,0.85)] transition-transform duration-300 ${sizeClasses}`}
      style={{
        backgroundImage: `radial-gradient(ellipse 75% 65% at 50% 0%, ${accentColor}28 0%, rgba(124,58,237,0.12) 45%, rgba(10,13,22,0) 80%), linear-gradient(180deg, rgba(255,255,255,0.035) 0%, rgba(255,255,255,0) 100%)`,
        boxShadow: `inset 0 1px 0 rgba(255,255,255,0.08), 0 14px 36px -14px ${accentColor}40`,
      }}
      role={hasValidLogo ? undefined : 'img'}
      aria-label={hasValidLogo ? undefined : `${shortName} official logo slot`}
    >
      {/* Subtle accent top edge highlight */}
      <div
        className="pointer-events-none absolute inset-x-6 top-0 h-px opacity-80"
        style={{
          backgroundImage: `linear-gradient(90deg, transparent 0%, ${accentColor} 50%, transparent 100%)`,
        }}
      />

      {hasValidLogo ? (
        <img
          src={logoUrl!}
          alt={`${name} official logo`}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="relative z-10 max-h-full max-w-full w-auto h-auto object-contain select-none transition-transform duration-300 group-hover:scale-[1.04]"
        />
      ) : (
        <div className="relative z-10 flex flex-col items-center justify-center text-center select-none px-2">
          <span
            className={`font-display font-bold text-white/95 text-balance ${titleClasses}`}
            style={{
              textShadow: `0 2px 18px ${accentColor}55`,
            }}
          >
            {shortName}
          </span>
          {variant !== 'thumb' && (
            <span
              className={`font-medium tracking-[0.14em] uppercase text-slate-400 ${subtitleClasses}`}
            >
              {placeholderHint || currencyName}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
