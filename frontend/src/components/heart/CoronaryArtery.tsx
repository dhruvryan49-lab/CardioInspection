import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import type { TargetName, TargetPrediction } from '../../types/api';
import { interpolateRiskColor } from '../../utils/riskColors';
import type { VesselCurveBundle } from './coronaryGeometry';

interface CoronaryArteryProps {
  bundle: VesselCurveBundle;
  prediction?: TargetPrediction;
  isSelected: boolean;
  dimmed?: boolean;
  pulseEnabled?: boolean;
  bpm?: number;
  tubeRadius?: number;
  isHoveredExternal?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  onSelect: (target: TargetName) => void;
}

const DIM_TARGET_COLOR = new THREE.Color('#3f3f46');

export function CoronaryArtery({
  bundle,
  prediction,
  isSelected,
  dimmed = false,
  pulseEnabled = true,
  bpm = 70,
  tubeRadius = 0.04,
  isHoveredExternal = false,
  onHoverChange,
  onSelect,
}: CoronaryArteryProps) {
  const [hoveredInternal, setHoveredInternal] = useState(false);
  const mainMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const branchMatRefs = useRef<(THREE.MeshPhysicalMaterial | null)[]>([]);

  const hovered = hoveredInternal || isHoveredExternal;
  const probability = prediction?.probability ?? 0.25;

  const { mainGeo, branchGeos } = useMemo(() => {
    const mGeo = new THREE.TubeGeometry(bundle.mainCurve, 44, tubeRadius, 14, false);
    const bGeos = bundle.branchCurves.map(
      (curve, idx) =>
        new THREE.TubeGeometry(
          curve,
          24,
          tubeRadius * (idx === 0 ? 0.62 : 0.48),
          10,
          false,
        ),
    );
    return { mainGeo: mGeo, branchGeos: bGeos };
  }, [bundle, tubeRadius]);

  useEffect(() => {
    return () => {
      mainGeo.dispose();
      branchGeos.forEach((g) => g.dispose());
    };
  }, [mainGeo, branchGeos]);

  const baseRiskColor = useMemo(() => interpolateRiskColor(probability), [probability]);
  const displayColor = useMemo(
    () => (dimmed && !hovered ? baseRiskColor.clone().lerp(DIM_TARGET_COLOR, 0.48) : baseRiskColor),
    [baseRiskColor, dimmed, hovered],
  );
  const targetOpacity = dimmed && !hovered ? 0.34 : 1;

  useFrame(({ clock }) => {
    let beatWave = 0;
    if (pulseEnabled) {
      const beatsPerSec = Math.max(40, Math.min(130, bpm)) / 60;
      const phase = (clock.getElapsedTime() * beatsPerSec) % 1;
      const systole = Math.exp(-Math.pow((phase - 0.16) / 0.085, 2));
      const diastoleRipple = 0.35 * Math.exp(-Math.pow((phase - 0.37) / 0.095, 2));
      beatWave = systole + diastoleRipple;
    }

    const pulseAmplitude = dimmed ? 0.04 : 0.16 + probability * 0.26;
    const restingEmissive = dimmed && !hovered
      ? 0.08
      : isSelected
        ? 0.62
        : hovered
          ? 0.48
          : 0.22 + probability * 0.3;
    const emissiveIntensity = restingEmissive + beatWave * pulseAmplitude;

    if (mainMatRef.current) {
      mainMatRef.current.emissiveIntensity = emissiveIntensity;
    }
    for (const mat of branchMatRefs.current) {
      if (mat) {
        mat.emissiveIntensity = emissiveIntensity * 0.85;
      }
    }
  });

  const handlePointerOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHoveredInternal(true);
    onHoverChange?.(true);
    document.body.style.cursor = 'pointer';
  };

  const handlePointerOut = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHoveredInternal(false);
    onHoverChange?.(false);
    document.body.style.cursor = 'auto';
  };

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onSelect(bundle.name);
  };

  const scaleFactor = isSelected ? 1.08 : hovered ? 1.04 : 1;

  return (
    <group scale={scaleFactor}>
      <mesh
        geometry={mainGeo}
        onClick={handleClick}
        onPointerOver={handlePointerOver}
        onPointerOut={handlePointerOut}
      >
        <meshPhysicalMaterial
          ref={mainMatRef}
          color={displayColor}
          emissive={displayColor}
          emissiveIntensity={0.35}
          transparent={targetOpacity < 1}
          opacity={targetOpacity}
          roughness={0.26}
          metalness={0.08}
          clearcoat={0.65}
          clearcoatRoughness={0.22}
        />
      </mesh>

      {branchGeos.map((geo, idx) => (
        <mesh
          key={`${bundle.name}-branch-${idx}`}
          geometry={geo}
          onClick={handleClick}
          onPointerOver={handlePointerOver}
          onPointerOut={handlePointerOut}
        >
          <meshPhysicalMaterial
            ref={(el) => {
              branchMatRefs.current[idx] = el;
            }}
            color={displayColor}
            emissive={displayColor}
            emissiveIntensity={0.3}
            transparent={targetOpacity < 1}
            opacity={targetOpacity}
            roughness={0.3}
            metalness={0.08}
            clearcoat={0.5}
          />
        </mesh>
      ))}
    </group>
  );
}
