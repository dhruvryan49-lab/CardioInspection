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
  isHoveredExternal?: boolean;
  onHoverChange?: (hovered: boolean) => void;
  onSelect: (target: TargetName) => void;
}

export function CoronaryArtery({
  bundle,
  prediction,
  isSelected,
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
    const mGeo = new THREE.TubeGeometry(bundle.mainCurve, 44, 0.042, 14, false);
    const bGeos = bundle.branchCurves.map(
      (curve, idx) =>
        new THREE.TubeGeometry(curve, 24, idx === 0 ? 0.026 : 0.02, 10, false),
    );
    return { mainGeo: mGeo, branchGeos: bGeos };
  }, [bundle]);

  useEffect(() => {
    return () => {
      mainGeo.dispose();
      branchGeos.forEach((g) => g.dispose());
    };
  }, [mainGeo, branchGeos]);

  const riskColor = useMemo(() => interpolateRiskColor(probability), [probability]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const elevatedPulse =
      probability >= 0.3 ? 0.14 * Math.sin(t * 3.2) * Math.min(1, probability) : 0;
    const baseEmissive =
      (isSelected ? 0.58 : hovered ? 0.45 : 0.18 + probability * 0.32) + elevatedPulse;

    if (mainMatRef.current) {
      mainMatRef.current.emissiveIntensity = baseEmissive;
    }
    for (const mat of branchMatRefs.current) {
      if (mat) {
        mat.emissiveIntensity = baseEmissive * 0.85;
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

  const scaleFactor = isSelected ? 1.09 : hovered ? 1.05 : 1;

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
          color={riskColor}
          emissive={riskColor}
          emissiveIntensity={0.35}
          roughness={0.28}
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
            color={riskColor}
            emissive={riskColor}
            emissiveIntensity={0.3}
            roughness={0.32}
            metalness={0.08}
            clearcoat={0.5}
          />
        </mesh>
      ))}
    </group>
  );
}
