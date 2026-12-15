import { useEffect, useMemo, useRef } from 'react';
import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { PredictResponse, TargetName, VesselName } from '../../types/api';
import { CoronaryArtery } from './CoronaryArtery';
import type { VesselCurveBundle } from './coronaryGeometry';

const HEART_GLB_PATH = '/models/heart.glb';
const DRACO_DECODER_PATH = '/draco/';
const TARGET_NORMALIZED_HEIGHT = 2.46;

interface AnatomicalHeartProps {
  prediction: PredictResponse | null;
  selectedTarget: TargetName;
  hoveredVessel: VesselName | null;
  pulseEnabled: boolean;
  xrayMode?: boolean;
  bpm: number;
  onHoverVessel: (vessel: VesselName | null) => void;
  onSelectTarget: (target: TargetName) => void;
  onAnchorsReady: (anchors: Record<VesselName, THREE.Vector3>) => void;
}

/**
 * Casts an inward horizontal ray from azimuth angle & height y onto the normalized
 * heart mesh so each coronary control point sits flush along the true epicardium.
 */
function projectOntoHeartSurface(
  raycaster: THREE.Raycaster,
  heartMesh: THREE.Mesh,
  azimuthRad: number,
  y: number,
  surfaceOffset = 0.026,
): THREE.Vector3 {
  const sinA = Math.sin(azimuthRad);
  const cosA = Math.cos(azimuthRad);
  const origin = new THREE.Vector3(sinA * 2.6, y, cosA * 2.6);
  const dir = new THREE.Vector3(-sinA, 0, -cosA).normalize();

  raycaster.set(origin, dir);
  const hits = raycaster.intersectObject(heartMesh, false);

  if (hits.length > 0) {
    const hit = hits[0];
    const radialOut = new THREE.Vector3(sinA, 0, cosA).normalize();
    const faceNormal = hit.face
      ? hit.face.normal.clone().normalize()
      : radialOut.clone();
    // Blend geometric hit normal with smooth radial outward vector to avoid groove kinks
    const offsetDir = radialOut.clone().lerp(faceNormal, 0.35).normalize();
    return hit.point.clone().addScaledVector(offsetDir, surfaceOffset);
  }

  return new THREE.Vector3(sinA * 0.56, y, cosA * 0.56);
}

function buildSurfaceCoronaryBundles(heartGeometry: THREE.BufferGeometry): {
  bundles: Record<VesselName, VesselCurveBundle>;
  leftMainCurve: THREE.CatmullRomCurve3;
} {
  const probeMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const probeMesh = new THREE.Mesh(heartGeometry, probeMat);
  probeMesh.updateMatrixWorld(true);
  const raycaster = new THREE.Raycaster();

  const p = (az: number, y: number, offset = 0.025) =>
    projectOntoHeartSurface(raycaster, probeMesh, az, y, offset);

  const lmOstium = p(0.14, 0.42, 0.035);
  const lmMid = p(0.24, 0.33, 0.032);
  const lmBifurcation = p(0.32, 0.25, 0.03);

  // LAD: courses down the anterior interventricular groove toward apex + D1/D2 diagonals
  const ladMainPts = [
    lmBifurcation.clone(),
    p(0.24, 0.12, 0.028),
    p(0.2, -0.08, 0.027),
    p(0.21, -0.32, 0.026),
    p(0.24, -0.56, 0.024),
    p(0.27, -0.78, 0.022),
    p(0.3, -0.94, 0.02),
  ];
  const ladDiag1 = new THREE.CatmullRomCurve3([
    p(0.21, 0.02, 0.026),
    p(0.38, -0.14, 0.022),
    p(0.52, -0.34, 0.02),
    p(0.62, -0.54, 0.018),
  ]);
  const ladDiag2 = new THREE.CatmullRomCurve3([
    p(0.22, -0.42, 0.024),
    p(0.4, -0.56, 0.02),
    p(0.52, -0.74, 0.018),
  ]);

  // LCX: courses prominently around left AV groove laterally & posteriorly + OM1/OM2 marginals
  const lcxMainPts = [
    lmBifurcation.clone(),
    p(0.64, 0.22, 0.03),
    p(1.06, 0.17, 0.03),
    p(1.48, 0.09, 0.028),
    p(1.94, -0.02, 0.026),
    p(2.42, -0.16, 0.024),
  ];
  const lcxOm1 = new THREE.CatmullRomCurve3([
    p(1.16, 0.15, 0.028),
    p(1.22, -0.09, 0.024),
    p(1.18, -0.36, 0.022),
    p(1.06, -0.6, 0.02),
  ]);
  const lcxOm2 = new THREE.CatmullRomCurve3([
    p(1.78, 0.02, 0.026),
    p(1.84, -0.22, 0.022),
    p(1.78, -0.48, 0.019),
  ]);

  // RCA: right sinus -> right AV groove inferiorly + acute marginal branch
  const rcaMainPts = [
    p(-0.22, 0.31, 0.032),
    p(-0.56, 0.2, 0.028),
    p(-0.96, 0.04, 0.027),
    p(-1.22, -0.18, 0.026),
    p(-1.2, -0.44, 0.024),
    p(-0.98, -0.68, 0.022),
    p(-0.62, -0.84, 0.02),
  ];
  const rcaAm = new THREE.CatmullRomCurve3([
    p(-1.08, -0.06, 0.025),
    p(-0.82, -0.26, 0.022),
    p(-0.52, -0.48, 0.02),
    p(-0.32, -0.66, 0.018),
  ]);

  probeMat.dispose();

  return {
    leftMainCurve: new THREE.CatmullRomCurve3([lmOstium, lmMid, lmBifurcation]),
    bundles: {
      LAD: {
        name: 'LAD',
        fullName: 'Left Anterior Descending',
        territoryNote: 'Anterior wall & interventricular septum',
        mainCurve: new THREE.CatmullRomCurve3(ladMainPts),
        branchCurves: [ladDiag1, ladDiag2],
        labelAnchor: p(0.18, -0.34, 0.16),
        cameraPosition: [0.55, 0.05, 4.9],
      },
      LCX: {
        name: 'LCX',
        fullName: 'Left Circumflex Artery',
        territoryNote: 'Lateral & posterolateral LV wall',
        mainCurve: new THREE.CatmullRomCurve3(lcxMainPts),
        branchCurves: [lcxOm1, lcxOm2],
        labelAnchor: p(1.22, 0.16, 0.22),
        cameraPosition: [4.05, 0.2, 2.55],
      },
      RCA: {
        name: 'RCA',
        fullName: 'Right Coronary Artery',
        territoryNote: 'Right ventricle & inferior LV wall',
        mainCurve: new THREE.CatmullRomCurve3(rcaMainPts),
        branchCurves: [rcaAm],
        labelAnchor: p(-1.12, -0.16, 0.14),
        cameraPosition: [-3.25, 0.12, 3.95],
      },
    },
  };
}

export function AnatomicalHeart({
  prediction,
  selectedTarget,
  hoveredVessel,
  pulseEnabled,
  xrayMode = false,
  bpm,
  onHoverVessel,
  onSelectTarget,
  onAnchorsReady,
}: AnatomicalHeartProps) {
  const gltf = useGLTF(HEART_GLB_PATH, DRACO_DECODER_PATH);
  const heartGroupRef = useRef<THREE.Group>(null);

  const { normalizedGeometry, heartMaterial, leftMainGeo, bundles } = useMemo(() => {
    let sourceGeo: THREE.BufferGeometry | null = null;
    let sourceMap: THREE.Texture | null = null;

    gltf.scene.traverse((obj) => {
      if (!sourceGeo && obj instanceof THREE.Mesh && obj.geometry) {
        sourceGeo = obj.geometry.clone();
        const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
        if (mat && 'map' in mat && mat.map instanceof THREE.Texture) {
          sourceMap = mat.map;
        }
      }
    });

    if (!sourceGeo) {
      throw new Error('heart.glb does not contain a valid renderable mesh.');
    }

    const geo: THREE.BufferGeometry = sourceGeo;
    geo.computeBoundingBox();
    const bbox = geo.boundingBox ?? new THREE.Box3();
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    bbox.getCenter(center);
    bbox.getSize(size);

    const maxY = Math.max(size.y, 1e-4);
    const normScale = TARGET_NORMALIZED_HEIGHT / maxY;

    // Auto-center and normalize uniform scale directly on the cloned vertex buffer
    geo.translate(-center.x, -center.y, -center.z);
    geo.scale(normScale, normScale, normScale);
    geo.computeVertexNormals();
    geo.computeBoundingBox();

    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#9e2438'),
      map: sourceMap,
      emissive: new THREE.Color('#2c0711'),
      emissiveIntensity: 0.34,
      roughness: 0.36,
      metalness: 0.04,
      clearcoat: 0.45,
      clearcoatRoughness: 0.25,
      transparent: false,
      opacity: 1,
      depthWrite: true,
    });
    mat.customProgramCacheKey = () => 'cardio-heart-crimson-fresnel-v1';
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 cardioViewDir = normalize(vViewPosition);
        vec3 cardioNormal = normalize(normal);
        float cardioFresnel = pow(1.0 - clamp(abs(dot(cardioNormal, cardioViewDir)), 0.0, 1.0), 2.5);
        gl_FragColor.rgb += vec3(0.92, 0.28, 0.38) * cardioFresnel * 0.56;
        #include <dithering_fragment>
        `,
      );
    };

    const surfaceData = buildSurfaceCoronaryBundles(geo);
    const lmGeo = new THREE.TubeGeometry(surfaceData.leftMainCurve, 14, 0.036, 12, false);

    return {
      normalizedGeometry: geo,
      heartMaterial: mat,
      leftMainGeo: lmGeo,
      bundles: surfaceData.bundles,
    };
  }, [gltf]);

  useEffect(() => {
    onAnchorsReady({
      LAD: bundles.LAD.labelAnchor,
      LCX: bundles.LCX.labelAnchor,
      RCA: bundles.RCA.labelAnchor,
    });
  }, [bundles, onAnchorsReady]);

  useEffect(() => {
    heartMaterial.transparent = xrayMode;
    heartMaterial.opacity = xrayMode ? 0.24 : 1;
    heartMaterial.depthWrite = !xrayMode;
    heartMaterial.emissiveIntensity = xrayMode ? 0.52 : 0.34;
    heartMaterial.roughness = xrayMode ? 0.22 : 0.36;
    heartMaterial.needsUpdate = true;
  }, [heartMaterial, xrayMode]);

  useEffect(() => {
    return () => {
      normalizedGeometry.dispose();
      heartMaterial.dispose();
      leftMainGeo.dispose();
    };
  }, [normalizedGeometry, heartMaterial, leftMainGeo]);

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
    const systole = Math.exp(-Math.pow((phase - 0.16) / 0.08, 2));
    const diastoleRipple = 0.35 * Math.exp(-Math.pow((phase - 0.36) / 0.09, 2));
    const scale = 1 + 0.02 * (systole + diastoleRipple);
    heartGroupRef.current.scale.set(scale, 1 + 0.013 * (systole + diastoleRipple), scale);
  });

  const vesselSelectionActive = selectedTarget !== 'Cath';

  return (
    <group ref={heartGroupRef} position={[0, -0.06, 0]}>
      {/* Real Anatomical Myocardium, Chambers & Great Vessels (.glb) */}
      <mesh
        geometry={normalizedGeometry}
        material={heartMaterial}
        onClick={(e) => {
          e.stopPropagation();
          onSelectTarget('Cath');
        }}
      />

      {/* Left Main Coronary Ostium */}
      <mesh geometry={leftMainGeo}>
        <meshPhysicalMaterial
          color="#94a3b8"
          roughness={0.32}
          metalness={0.12}
          clearcoat={0.45}
        />
      </mesh>

      {/* Surface-Mapped Interactive Coronary Vessels */}
      {(['LAD', 'LCX', 'RCA'] as const).map((vessel) => (
        <CoronaryArtery
          key={vessel}
          bundle={bundles[vessel]}
          prediction={prediction?.vessels[vessel]}
          isSelected={selectedTarget === vessel}
          dimmed={vesselSelectionActive && selectedTarget !== vessel}
          pulseEnabled={pulseEnabled}
          bpm={bpm}
          tubeRadius={vessel === 'LCX' ? 0.034 : 0.032}
          isHoveredExternal={hoveredVessel === vessel}
          onHoverChange={(isHov) => onHoverVessel(isHov ? vessel : null)}
          onSelect={onSelectTarget}
        />
      ))}
    </group>
  );
}

useGLTF.preload(HEART_GLB_PATH, DRACO_DECODER_PATH);
