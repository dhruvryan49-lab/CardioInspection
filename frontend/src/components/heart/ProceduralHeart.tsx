import { useMemo, useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { createLeftMainCurve, createMyocardiumGeometry } from './coronaryGeometry';

interface ProceduralHeartProps {
  pulseEnabled: boolean;
  xrayMode?: boolean;
  bpm: number;
  onSelectOverall: () => void;
  children?: ReactNode;
}

/**
 * Procedural cardiac silhouette + great vessels with physiological systolic/diastolic beat.
 * Structured as a drop-in anatomical wrapper so a compressed `/models/heart.glb` mesh
 * via `@react-three/drei`'s `useGLTF` can replace the procedural geometries later while
 * preserving the identical coronary overlay and selection callbacks.
 */
export function ProceduralHeart({
  pulseEnabled,
  xrayMode = false,
  bpm,
  onSelectOverall,
  children,
}: ProceduralHeartProps) {
  const heartGroupRef = useRef<THREE.Group>(null);

  const { myocardiumGeo, aortaGeo, pulmonaryGeo, svcGeo, leftMainGeo } = useMemo(() => {
    const myo = createMyocardiumGeometry();

    // Ascending aorta arch rising from superior base
    const aortaCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.06, 0.72, 0.04),
      new THREE.Vector3(0.08, 1.18, 0.06),
      new THREE.Vector3(0.18, 1.52, -0.04),
      new THREE.Vector3(0.32, 1.56, -0.28),
      new THREE.Vector3(0.28, 1.24, -0.48),
    ]);
    const aorta = new THREE.TubeGeometry(aortaCurve, 28, 0.21, 16, false);

    // Pulmonary trunk rising anteriorly & leftwards
    const pulmCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.08, 0.76, 0.26),
      new THREE.Vector3(0.06, 1.16, 0.24),
      new THREE.Vector3(0.36, 1.32, 0.06),
    ]);
    const pulmonary = new THREE.TubeGeometry(pulmCurve, 20, 0.16, 14, false);

    // Superior vena cava on anatomical right (-X)
    const svcCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.56, 0.66, -0.06),
      new THREE.Vector3(-0.6, 1.12, -0.1),
      new THREE.Vector3(-0.58, 1.46, -0.14),
    ]);
    const svc = new THREE.TubeGeometry(svcCurve, 14, 0.14, 12, false);

    const lm = new THREE.TubeGeometry(createLeftMainCurve(), 14, 0.048, 12, false);

    return {
      myocardiumGeo: myo,
      aortaGeo: aorta,
      pulmonaryGeo: pulmonary,
      svcGeo: svc,
      leftMainGeo: lm,
    };
  }, []);

  useFrame(({ clock }) => {
    if (!heartGroupRef.current) {
      return;
    }
    if (!pulseEnabled) {
      heartGroupRef.current.scale.setScalar(1);
      return;
    }
    const beatsPerSec = Math.max(40, Math.min(130, bpm)) / 60;
    const phase = (clock.getElapsedTime() * beatsPerSec) % 1;
    // Double-bump physiological contraction envelope (systole + atrial kick)
    const systole = Math.exp(-Math.pow((phase - 0.16) / 0.08, 2));
    const diastoleRipple = 0.35 * Math.exp(-Math.pow((phase - 0.36) / 0.09, 2));
    const scale = 1 + 0.022 * (systole + diastoleRipple);
    heartGroupRef.current.scale.set(scale, 1 + 0.014 * (systole + diastoleRipple), scale);
  });

  return (
    <group ref={heartGroupRef} position={[0, -0.12, 0]}>
      {/* Main Myocardium */}
      <mesh
        geometry={myocardiumGeo}
        onClick={(e) => {
          e.stopPropagation();
          onSelectOverall();
        }}
      >
        <meshPhysicalMaterial
          color="#2c131d"
          emissive="#12050a"
          emissiveIntensity={0.45}
          roughness={0.5}
          metalness={0.05}
          clearcoat={0.28}
          clearcoatRoughness={0.45}
          transparent={xrayMode}
          opacity={xrayMode ? 0.24 : 1}
          depthWrite={!xrayMode}
        />
      </mesh>

      {/* Left Atrium / Auricle accent */}
      <mesh position={[0.42, 0.68, -0.12]} scale={[0.46, 0.38, 0.44]}>
        <sphereGeometry args={[1, 24, 18]} />
        <meshPhysicalMaterial
          color="#341623"
          roughness={0.54}
          clearcoat={0.2}
          transparent={xrayMode}
          opacity={xrayMode ? 0.24 : 1}
          depthWrite={!xrayMode}
        />
      </mesh>

      {/* Right Atrium accent */}
      <mesh position={[-0.48, 0.56, 0.04]} scale={[0.48, 0.42, 0.44]}>
        <sphereGeometry args={[1, 24, 18]} />
        <meshPhysicalMaterial
          color="#2a1624"
          roughness={0.54}
          clearcoat={0.2}
          transparent={xrayMode}
          opacity={xrayMode ? 0.24 : 1}
          depthWrite={!xrayMode}
        />
      </mesh>

      {/* Ascending Aorta */}
      <mesh geometry={aortaGeo}>
        <meshPhysicalMaterial
          color="#4d1d2a"
          roughness={0.45}
          metalness={0.05}
          clearcoat={0.25}
          transparent={xrayMode}
          opacity={xrayMode ? 0.24 : 1}
          depthWrite={!xrayMode}
        />
      </mesh>

      {/* Pulmonary Trunk */}
      <mesh geometry={pulmonaryGeo}>
        <meshPhysicalMaterial
          color="#24334a"
          roughness={0.5}
          metalness={0.05}
          clearcoat={0.2}
          transparent={xrayMode}
          opacity={xrayMode ? 0.24 : 1}
          depthWrite={!xrayMode}
        />
      </mesh>

      {/* Superior Vena Cava */}
      <mesh geometry={svcGeo}>
        <meshPhysicalMaterial
          color="#1e2d42"
          roughness={0.55}
          metalness={0.04}
          transparent={xrayMode}
          opacity={xrayMode ? 0.24 : 1}
          depthWrite={!xrayMode}
        />
      </mesh>

      {/* Left Main Coronary Ostium */}
      <mesh geometry={leftMainGeo}>
        <meshPhysicalMaterial
          color="#64748b"
          roughness={0.35}
          metalness={0.1}
          clearcoat={0.4}
        />
      </mesh>

      {/* Coronary Artery Trees */}
      {children}
    </group>
  );
}
