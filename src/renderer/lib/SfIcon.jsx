import React from 'react';

const ASSETS = import.meta.glob('../assets/sf/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
});

const URLS = Object.fromEntries(
  Object.entries(ASSETS).map(([file, url]) => [
    file.split('/').pop().replace(/\.png$/, ''),
    url,
  ]),
);

const SIZE = { xsm: 12, sm: 16, md: 20, lg: 24 };
const COLOR = {
  inherit: 'currentColor',
  primary: 'var(--color-text-primary)',
  secondary: 'var(--color-text-secondary)',
  accent: 'var(--color-text-accent)',
  success: 'var(--color-text-success)',
  warning: 'var(--color-text-warning)',
  error: 'var(--color-text-error)',
  red: 'var(--color-text-error)',
  info: 'var(--color-text-info)',
};

export default function SfIcon({
  name,
  size = 'sm',
  color = 'inherit',
  className = '',
  style,
  ...props
}) {
  const key = name || 'sparkles';
  const url = URLS[key] || URLS.sparkles;
  const dimension = typeof size === 'number' ? size : (SIZE[size] || SIZE.sm);
  return (
    <span
      aria-hidden="true"
      className={`sf-icon ${className}`.trim()}
      style={{
        display: 'inline-block',
        flexShrink: 0,
        verticalAlign: 'middle',
        backgroundColor: 'currentColor',
        maskImage: 'var(--sf-icon)',
        WebkitMaskImage: 'var(--sf-icon)',
        maskPosition: 'center',
        WebkitMaskPosition: 'center',
        maskRepeat: 'no-repeat',
        WebkitMaskRepeat: 'no-repeat',
        maskSize: 'contain',
        WebkitMaskSize: 'contain',
        '--sf-icon': `url("${url}")`,
        width: dimension,
        height: dimension,
        color: COLOR[color] || color,
        ...style,
      }}
      {...props}
    />
  );
}
