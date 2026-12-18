import { Bookmark, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { getInitials } from '../utils/format';

interface UserAvatarProps {
  name: string;
  src?: string;
  color?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  kind?: 'user' | 'group' | 'notes';
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarProps['size']>, string> = {
  xs: 'w-7 h-7 text-[10px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-xs',
  lg: 'w-12 h-12 text-sm',
  xl: 'w-16 h-16 text-lg',
};

export function UserAvatar({
  name,
  src,
  color = '#18181B',
  size = 'md',
  kind = 'user',
}: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [src]);

  const sizeCls = SIZE_CLASSES[size];

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`${sizeCls} rounded-full object-cover shrink-0 bg-neutral-200 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-800`}
      />
    );
  }

  if (kind === 'notes') {
    return (
      <div
        className={`${sizeCls} rounded-full flex items-center justify-center shrink-0 bg-neutral-900 dark:bg-neutral-200 text-white dark:text-neutral-950 font-semibold`}
      >
        <Bookmark className={size === 'sm' || size === 'xs' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </div>
    );
  }

  if (kind === 'group' && !src) {
    return (
      <div
        className={`${sizeCls} rounded-full flex items-center justify-center shrink-0 bg-neutral-800 dark:bg-neutral-700 text-white font-semibold`}
      >
        <Users className={size === 'sm' || size === 'xs' ? 'w-3.5 h-3.5' : 'w-4 h-4'} />
      </div>
    );
  }

  return (
    <div
      className={`${sizeCls} rounded-full flex items-center justify-center shrink-0 text-white font-semibold tracking-tight select-none`}
      style={{ backgroundColor: color || '#18181B' }}
    >
      {getInitials(name)}
    </div>
  );
}
