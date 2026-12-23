import React, { useEffect, useState } from 'react';

export interface UserAvatarProps {
  firstName?: string;
  lastName?: string;
  initials?: string;
  avatarUrl?: string | null;
  alt?: string;
  className?: string;
  imgClassName?: string;
}

const SAFE_SELF_AVATAR_RE = /^\/api\/auth\/profile\/avatar(\?v=[A-Za-z0-9._:%-]+)?$/;
const SAFE_RECIPIENT_AVATAR_RE =
  /^\/api\/wallet\/recipient-avatar\/\d{10}(\?v=[A-Za-z0-9._:%-]+)?$/;

function isSafeAvatarSrc(src?: string | null): src is string {
  if (!src || typeof src !== 'string') return false;
  const trimmed = src.trim();
  // Restrict strictly to same-origin avatar API paths (blocks javascript:, data:, traversal, external hosts)
  return SAFE_SELF_AVATAR_RE.test(trimmed) || SAFE_RECIPIENT_AVATAR_RE.test(trimmed);
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  firstName = '',
  lastName = '',
  initials: initialsProp,
  avatarUrl,
  alt,
  className = 'w-10 h-10 rounded-full bg-[#001B40] dark:bg-[#0046AD] text-white font-display font-bold text-sm',
  imgClassName = '',
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  const initials =
    initialsProp?.trim().toUpperCase() ||
    `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() ||
    'BF';
  const showImage = isSafeAvatarSrc(avatarUrl) && !imageFailed;
  const label = alt || `${firstName} ${lastName}`.trim() || 'User profile picture';

  return (
    <div
      className={`relative overflow-hidden inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt={label}
          onError={() => setImageFailed(true)}
          className={`w-full h-full object-cover ${imgClassName}`}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </div>
  );
};
