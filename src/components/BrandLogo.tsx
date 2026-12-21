import React, { useId } from 'react';

interface BrandLogoProps {
  size?: number;
  className?: string;
}

/**
 * hTracker brand mark: a geometric lowercase "h" (ore) paired with an
 * emerald "+" (straordinari) on a blue squircle.
 * Keep in sync with public/icon.svg and the PWA icons in public/.
 */
const SQUIRCLE =
  'M512 256L511.8 342L511.1 369.4L510 389.1L508.5 405.1L506.5 418.6L504 430.3L501.1 440.7L497.7 450L493.8 458.4L489.4 465.9L484.4 472.7L478.9 478.9L472.7 484.4L465.9 489.4L458.4 493.8L450 497.7L440.7 501.1L430.3 504L418.6 506.5L405.1 508.5L389.1 510L369.4 511.1L342 511.8L256 512L170 511.8L142.6 511.1L122.9 510L106.9 508.5L93.4 506.5L81.7 504L71.3 501.1L62 497.7L53.6 493.8L46.1 489.4L39.3 484.4L33.1 478.9L27.6 472.7L22.6 465.9L18.2 458.4L14.3 450L10.9 440.7L8 430.3L5.5 418.6L3.5 405.1L2 389.1L0.9 369.4L0.2 342L0 256L0.2 170L0.9 142.6L2 122.9L3.5 106.9L5.5 93.4L8 81.7L10.9 71.3L14.3 62L18.2 53.6L22.6 46.1L27.6 39.3L33.1 33.1L39.3 27.6L46.1 22.6L53.6 18.2L62 14.3L71.3 10.9L81.7 8L93.4 5.5L106.9 3.5L122.9 2L142.6 0.9L170 0.2L256 0L342 0.2L369.4 0.9L389.1 2L405.1 3.5L418.6 5.5L430.3 8L440.7 10.9L450 14.3L458.4 18.2L465.9 22.6L472.7 27.6L478.9 33.1L484.4 39.3L489.4 46.1L493.8 53.6L497.7 62L501.1 71.3L504 81.7L506.5 93.4L508.5 106.9L510 122.9L511.1 142.6L511.8 170Z';

export const BrandLogo: React.FC<BrandLogoProps> = ({ size = 40, className = '' }) => {
  const uid = useId().replace(/:/g, '');
  const bgId = `ht-bg-${uid}`;
  const sheenId = `ht-sheen-${uid}`;
  const plusId = `ht-plus-${uid}`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="96" y1="0" x2="416" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#3B82F6" />
          <stop offset="0.55" stopColor="#2557D6" />
          <stop offset="1" stopColor="#1E3A8A" />
        </linearGradient>
        <radialGradient id={sheenId} cx="256" cy="0" r="380" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.22" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={plusId} x1="318" y1="100" x2="414" y2="196" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#6EE7B7" />
          <stop offset="1" stopColor="#10B981" />
        </linearGradient>
      </defs>

      {/* Squircle container */}
      <path d={SQUIRCLE} fill={`url(#${bgId})`} />
      <path d={SQUIRCLE} fill={`url(#${sheenId})`} />

      {/* Monogram "h" */}
      <path
        d="M124 120 V392 M124 284 A84 84 0 0 1 292 284 V392"
        stroke="#fff"
        strokeWidth="60"
        strokeLinecap="round"
        strokeLinejoin="round"
      />

      {/* Overtime "+" */}
      <path
        d="M366 100 V196 M318 148 H414"
        stroke={`url(#${plusId})`}
        strokeWidth="38"
        strokeLinecap="round"
      />
    </svg>
  );
};
