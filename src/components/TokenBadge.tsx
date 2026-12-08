import {
  Anchor,
  Car,
  Cat,
  Crown,
  Footprints,
  Landmark,
  PawPrint,
  Shield,
  ShoppingCart,
} from 'lucide-react';
import type { PlayerTokenId } from '../types/monopoly';
import { PLAYER_TOKENS } from '../types/monopoly';

interface TokenBadgeProps {
  token: PlayerTokenId;
  size?: 'sm' | 'md' | 'lg';
}

export function TokenBadge({ token, size = 'md' }: TokenBadgeProps) {
  const meta = PLAYER_TOKENS.find((t) => t.id === token) || PLAYER_TOKENS[0];
  const sizeClass =
    size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const iconSize = size === 'sm' ? 15 : size === 'lg' ? 20 : 17;

  const renderIcon = () => {
    switch (token) {
      case 'top_hat':
        return <Crown size={iconSize} strokeWidth={2} />;
      case 'racecar':
        return <Car size={iconSize} strokeWidth={2} />;
      case 'battleship':
        return <Anchor size={iconSize} strokeWidth={2} />;
      case 'scottish_terrier':
        return <PawPrint size={iconSize} strokeWidth={2} />;
      case 'cat':
        return <Cat size={iconSize} strokeWidth={2} />;
      case 'boot':
        return <Footprints size={iconSize} strokeWidth={2} />;
      case 'thimble':
        return <Shield size={iconSize} strokeWidth={2} />;
      case 'wheelbarrow':
        return <ShoppingCart size={iconSize} strokeWidth={2} />;
      default:
        return <Landmark size={iconSize} strokeWidth={2} />;
    }
  };

  return (
    <span
      className={`${sizeClass} rounded-xl inline-flex items-center justify-center text-white shrink-0`}
      style={{ backgroundColor: meta.color }}
      aria-hidden="true"
    >
      {renderIcon()}
    </span>
  );
}
