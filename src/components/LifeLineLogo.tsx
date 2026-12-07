import React, { useId } from 'react';

interface LifeLineLogoProps {
  size?: 'sm' | 'md';
  lang?: 'en' | 'bn';
  className?: string;
}

export const LifeLineLogo: React.FC<LifeLineLogoProps> = ({
  size = 'md',
  lang = 'en',
  className = '',
}) => {
  const gradId = useId();
  const isSm = size === 'sm';

  return (
    <div className={`inline-flex items-center ${isSm ? 'gap-2' : 'gap-2.5'} shrink-0 ${className}`}>
      <svg
        viewBox="0 0 40 40"
        className={`${isSm ? 'w-7 h-7' : 'w-9 h-9'} shrink-0`}
        role="img"
        aria-label="LifeLine Bangladesh Logo"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#058462" />
            <stop offset="100%" stopColor="#00563E" />
          </linearGradient>
        </defs>

        {/* Emerald Medical Crest */}
        <rect
          x="2"
          y="2"
          width="36"
          height="36"
          rx="10"
          fill={`url(#${gradId})`}
        />
        <rect
          x="2.75"
          y="2.75"
          width="34.5"
          height="34.5"
          rx="9.25"
          fill="none"
          stroke="rgba(255,255,255,0.18)"
          strokeWidth="1"
        />

        {/* Subtle Integrated Medical Cross */}
        <path
          d="M17.5 8 H22.5 V17.5 H32 V22.5 H22.5 V32 H17.5 V22.5 H8 V17.5 H17.5 Z"
          fill="rgba(255,255,255,0.09)"
        />

        {/* Bangladesh Crimson Sun Centerpiece */}
        <circle cx="19" cy="20" r="8.8" fill="#F42A41" />

        {/* Continuous Lifeline ECG Pulse */}
        <path
          d="M5.5 20.5 H12.2 L15.2 12.6 L18.9 27.2 L22.4 15.2 L24.8 20.5 H34.5"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      <span
        className={`font-display font-bold tracking-tight whitespace-nowrap shrink-0 leading-none ${
          isSm ? 'text-[15px]' : 'text-lg'
        }`}
      >
        {lang === 'bn' ? (
          <>
            <span className="text-slate-900 dark:text-white">লাইফলাইন </span>
            <span className="text-[#006A4E] dark:text-emerald-400">বাংলাদেশ</span>
          </>
        ) : (
          <>
            <span className="text-slate-900 dark:text-white">LifeLine </span>
            <span className="text-[#006A4E] dark:text-emerald-400">Bangladesh</span>
          </>
        )}
      </span>
    </div>
  );
};
