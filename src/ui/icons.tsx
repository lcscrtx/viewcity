import { Construction, Flame, GraduationCap, HeartPulse, ShieldCheck, Wrench, type LucideIcon } from 'lucide-react';
import type { LayerId } from '../map/types';

export const LAYER_ICON: Record<LayerId, LucideIcon> = {
  demanda: Flame,
  zeladoria: Wrench,
  obras: Construction,
  saude: HeartPulse,
  educacao: GraduationCap,
  seguranca: ShieldCheck,
};
