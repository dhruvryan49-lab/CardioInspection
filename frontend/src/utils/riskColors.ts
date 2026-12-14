import * as THREE from 'three';
import type { RiskTier } from '../types/api';

const LOW_COLOR = new THREE.Color('#10b981'); // emerald-500
const MODERATE_COLOR = new THREE.Color('#f59e0b'); // amber-500
const HIGH_COLOR = new THREE.Color('#ef4444'); // red-500

export function interpolateRiskColor(probability: number): THREE.Color {
  const p = Math.min(1, Math.max(0, probability));
  if (p <= 0.3) {
    const t = p / 0.3;
    return LOW_COLOR.clone().lerp(MODERATE_COLOR, t * 0.25);
  }
  if (p < 0.7) {
    const t = (p - 0.3) / 0.4;
    return LOW_COLOR.clone().lerp(MODERATE_COLOR, 0.25 + t * 0.75);
  }
  const t = (p - 0.7) / 0.3;
  return MODERATE_COLOR.clone().lerp(HIGH_COLOR, t);
}

export function getRiskColorHex(probability: number): string {
  return `#${interpolateRiskColor(probability).getHexString()}`;
}

export function getRiskTierBadgeClasses(tier: RiskTier): string {
  switch (tier) {
    case 'high':
      return 'border-red-500/40 bg-red-500/15 text-red-300';
    case 'moderate':
      return 'border-amber-500/40 bg-amber-500/15 text-amber-300';
    case 'low':
    default:
      return 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  }
}

export function getRiskBarHex(tier: RiskTier): string {
  switch (tier) {
    case 'high':
      return '#ef4444';
    case 'moderate':
      return '#f59e0b';
    case 'low':
    default:
      return '#10b981';
  }
}
