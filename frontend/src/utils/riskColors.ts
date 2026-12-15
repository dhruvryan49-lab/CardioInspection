import * as THREE from 'three';
import type { RiskTier } from '../types/api';

const LOW_COLOR = new THREE.Color('#2dd47e'); // Mint Emerald
const MODERATE_COLOR = new THREE.Color('#f4c41f'); // Marigold Amber
const HIGH_COLOR = new THREE.Color('#ff4d24'); // Vermilion Coral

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
      return 'border-[#ff4d24]/35 bg-[#ff4d24]/15 text-[#ff7959]';
    case 'moderate':
      return 'border-[#f4c41f]/35 bg-[#f4c41f]/15 text-[#f7d44c]';
    case 'low':
    default:
      return 'border-[#2dd47e]/35 bg-[#2dd47e]/15 text-[#4ade95]';
  }
}

export function getRiskBarHex(tier: RiskTier): string {
  switch (tier) {
    case 'high':
      return '#ff4d24';
    case 'moderate':
      return '#f4c41f';
    case 'low':
    default:
      return '#2dd47e';
  }
}
