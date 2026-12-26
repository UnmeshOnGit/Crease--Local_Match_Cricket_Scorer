import React from 'react';

export function CricketBallIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="14" fill="#b91c1c" />
      <path
        d="M11 3.2C14.8 9.2 14.8 22.8 11 28.8"
        stroke="#fef2f2"
        strokeWidth="1.6"
        strokeDasharray="2.2 2"
        fill="none"
        strokeLinecap="round"
      />
      <path
        d="M21 3.2C17.2 9.2 17.2 22.8 21 28.8"
        stroke="#fef2f2"
        strokeWidth="1.6"
        strokeDasharray="2.2 2"
        fill="none"
        strokeLinecap="round"
      />
    </svg>
  );
}
