import {
  Briefcase,
  Camera,
  Car,
  Dumbbell,
  Moon,
  Music,
  Star,
  Sun,
  Sunset,
  Trophy,
} from 'lucide-react';
import { ShiftIconId } from '../types';

export const SHIFT_ICON_LIST: { id: ShiftIconId; label: string }[] = [
  { id: 'moon', label: 'Lua' },
  { id: 'sun', label: 'Sol' },
  { id: 'sunset', label: 'Tarde' },
  { id: 'camera', label: 'Câmera' },
  { id: 'trophy', label: 'Troféu' },
  { id: 'briefcase', label: 'Trabalho' },
  { id: 'star', label: 'Estrela' },
  { id: 'car', label: 'Viagem' },
  { id: 'music', label: 'Música' },
  { id: 'dumbbell', label: 'Treino' },
];

export function ShiftIcon({
  icon,
  size = 14,
  className,
}: {
  icon?: string;
  size?: number;
  className?: string;
}) {
  switch (icon) {
    case 'sun':
      return <Sun size={size} className={className} />;
    case 'sunset':
      return <Sunset size={size} className={className} />;
    case 'camera':
      return <Camera size={size} className={className} />;
    case 'trophy':
      return <Trophy size={size} className={className} />;
    case 'briefcase':
      return <Briefcase size={size} className={className} />;
    case 'star':
      return <Star size={size} className={className} />;
    case 'car':
      return <Car size={size} className={className} />;
    case 'music':
      return <Music size={size} className={className} />;
    case 'dumbbell':
      return <Dumbbell size={size} className={className} />;
    case 'moon':
    default:
      return <Moon size={size} className={className} />;
  }
}
