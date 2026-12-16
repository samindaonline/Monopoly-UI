import { Crown } from 'lucide-react';
import { useEffect, useState } from 'react';

interface PlayerAvatarProps {
  name: string;
  color: string;
  photoUrl?: string;
  size?: 'sm' | 'md' | 'lg';
  isBanker?: boolean;
}

export function PlayerAvatar({
  name,
  color,
  photoUrl,
  size = 'md',
  isBanker = false,
}: PlayerAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [photoUrl]);

  const sizeClass =
    size === 'sm'
      ? 'w-8 h-8 text-xs'
      : size === 'lg'
        ? 'w-12 h-12 text-base'
        : 'w-10 h-10 text-sm';

  const trimmed = name.trim();
  const parts = trimmed.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0][0]}${parts[1][0]}`.toUpperCase()
      : trimmed.slice(0, 2).toUpperCase() || 'P';

  const showPhoto = Boolean(photoUrl && !imgError);

  return (
    <span className="relative inline-flex shrink-0">
      {showPhoto ? (
        <img
          src={photoUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className={`${sizeClass} rounded-xl object-cover select-none bg-slate-100 dark:bg-slate-800 ring-1 ring-slate-200/80 dark:ring-slate-700`}
        />
      ) : (
        <span
          className={`${sizeClass} rounded-xl inline-flex items-center justify-center text-white font-display font-bold tracking-tight select-none`}
          style={{ backgroundColor: color || '#059669' }}
          aria-hidden="true"
        >
          {initials}
        </span>
      )}
      {isBanker && (
        <span
          className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-slate-900 inline-flex items-center justify-center ring-2 ring-white dark:ring-slate-900"
          title="Banker"
        >
          <Crown size={9} strokeWidth={2.6} />
        </span>
      )}
    </span>
  );
}
