import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

/** Square icon tile: key-blue with white icon (action items) or soft tint with key-blue icon (panel headers). */
export function IconTile({ icon, tone = 'key', size = 40, children }: { icon?: IconName; tone?: 'key' | 'soft'; size?: number; children?: ReactNode }) {
  const key = tone === 'key';
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        flex: 'none',
        borderRadius: 8,
        background: key ? 'var(--blue-key)' : 'var(--blue-tint-soft)',
        color: key ? '#fff' : 'var(--blue-key)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontWeight: 700,
        border: '1px solid transparent',
      }}
    >
      {icon ? <Icon name={icon} size={20} /> : children}
    </span>
  );
}

export function VisuallyHidden({ children }: { children: ReactNode }) {
  return <span className="sr-only">{children}</span>;
}
