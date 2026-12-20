import React from 'react';

interface BrandMarkProps {
  variant?: 'dark' | 'light';
  compact?: boolean;
  subtitle?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  variant = 'dark',
  compact = false,
  subtitle = 'SamTeck Digital',
}) => {
  const isLight = variant === 'light';
  return (
    <div className="flex items-center gap-3 shrink-0">
      <div
        className={`flex h-10 w-10 items-center justify-center rounded-xl shrink-0 ${
          isLight ? 'bg-white/12' : 'bg-[#064E3B]'
        }`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 36 36" className="h-6 w-6" fill="none">
          <rect x="4" y="20" width="5" height="11" rx="1.5" fill={isLight ? '#34D399' : '#6EE7B7'} />
          <rect x="11.5" y="15" width="5" height="16" rx="1.5" fill={isLight ? '#10B981' : '#34D399'} />
          <rect x="19" y="10" width="5" height="21" rx="1.5" fill={isLight ? '#FFFFFF' : '#FFFFFF'} />
          <path
            d="M4 17.5L13.5 11.5L19.5 13L30 5.5M30 5.5H23.5M30 5.5V12"
            stroke={isLight ? '#A7F3D0' : '#A7F3D0'}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight min-w-0">
          <div
            className={`font-display text-[15px] font-bold tracking-tight whitespace-nowrap ${
              isLight ? 'text-white' : 'text-[#080B09]'
            }`}
          >
            Business Finance OS
          </div>
          <div
            className={`text-[11px] font-medium whitespace-nowrap ${
              isLight ? 'text-emerald-200/80' : 'text-[#064E3B]/75'
            }`}
          >
            {subtitle}
          </div>
        </div>
      )}
    </div>
  );
};
