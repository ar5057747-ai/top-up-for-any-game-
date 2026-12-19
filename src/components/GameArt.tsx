import { Gamepad2 } from 'lucide-react';
import { useState } from 'react';

interface GameArtProps {
  src?: string | null;
  alt: string;
  title: string;
  accentColor?: string;
  className?: string;
}

export function GameArt({
  src,
  alt,
  title,
  accentColor = '#2563EB',
  className = 'w-full h-full object-cover',
}: GameArtProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`relative flex flex-col items-center justify-center overflow-hidden bg-[#111524] text-slate-300 ${className}`}
        style={{
          backgroundImage: `radial-gradient(circle at 30% 25%, ${accentColor}33 0%, rgba(124,58,237,0.18) 50%, #0d101b 100%)`,
        }}
        role="img"
        aria-label={alt}
      >
        <Gamepad2 className="w-10 h-10 text-blue-400/80 mb-2" strokeWidth={1.6} />
        <span className="font-display text-sm font-semibold tracking-tight text-slate-200 px-4 text-center">
          {title}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
