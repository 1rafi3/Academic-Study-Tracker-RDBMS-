import React from 'react';

interface BangladeshFlagIconProps {
  className?: string;
  title?: string;
}

/**
 * Crisp vector icon for the national flag of Bangladesh (#006A4E green rectangle
 * with a slightly left-offset #F42A41 red circle) so it renders consistently
 * across Windows, macOS, and Linux instead of regional-indicator "BD" text fallback.
 */
export const BangladeshFlagIcon: React.FC<BangladeshFlagIconProps> = ({
  className = 'w-3.5 h-2.5 shrink-0',
  title = 'Bangladesh Public Holiday',
}) => (
  <svg
    viewBox="0 0 20 14"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={`inline-block rounded-[2px] shadow-[0_0_0_0.5px_rgba(0,0,0,0.12)] ${className}`}
    role="img"
    aria-label={title}
  >
    {title ? <title>{title}</title> : null}
    <rect width="20" height="14" rx="1.5" fill="#006A4E" />
    <circle cx="8.8" cy="7" r="4.1" fill="#F42A41" />
  </svg>
);
