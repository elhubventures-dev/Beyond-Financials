import React, { useEffect, useState } from 'react';

export interface UserAvatarProps {
  firstName?: string;
  lastName?: string;
  avatarUrl?: string | null;
  alt?: string;
  className?: string;
  imgClassName?: string;
}

function isSafeAvatarSrc(src?: string | null): src is string {
  if (!src || typeof src !== 'string') return false;
  const trimmed = src.trim();
  // Restrict strictly to same-origin avatar API paths (blocks javascript:, data:, external hosts)
  return trimmed.startsWith('/api/auth/profile/avatar');
}

export const UserAvatar: React.FC<UserAvatarProps> = ({
  firstName = '',
  lastName = '',
  avatarUrl,
  alt,
  className = 'w-10 h-10 rounded-full bg-[#001B40] dark:bg-[#0046AD] text-white font-display font-bold text-sm',
  imgClassName = '',
}) => {
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    setImageFailed(false);
  }, [avatarUrl]);

  const initials = `${firstName?.[0] || ''}${lastName?.[0] || ''}`.toUpperCase() || 'BF';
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
