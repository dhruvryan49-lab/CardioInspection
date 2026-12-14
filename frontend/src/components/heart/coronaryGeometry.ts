import * as THREE from 'three';
import type { VesselName } from '../../types/api';

/**
 * Evaluates a deformed epicardial myocardium point from a unit sphere normal.
 * Used both to sculpt the myocardium mesh and to anchor coronary artery splines
 * cleanly onto the epicardial surface without floating or clipping.
 */
export function evaluateMyocardiumPoint(nx: number, ny: number, nz: number): THREE.Vector3 {
  const rx = 0.96;
  const ry = 1.14;
  const rz = 0.82;

  // Taper inferiorly toward cardiac apex
  const lowerT = Math.max(0, -ny);
  const taper = 1 - 0.56 * Math.pow(lowerT, 1.35);

  // Subtle shoulder rounding near atrioventricular base
  const upperT = Math.max(0, ny);
  const baseTaper = 1 - 0.14 * Math.pow(upperT, 2.0);

  let x = nx * rx * taper * baseTaper;
  let y = ny * ry;
  let z = nz * rz * taper * baseTaper;

  // Left-anterior apex tilt (anatomical left = +X)
  const apexTilt = Math.pow(lowerT, 1.45);
  x += 0.25 * apexTilt;
  z += 0.12 * apexTilt;

  // Subtle anterior interventricular sulcus indentation where LAD descends
  if (nz > 0.15 && ny < 0.55) {
    const angle = Math.atan2(x - 0.14, z);
    const grooveMask = Math.exp(-Math.pow((angle - 0.12) / 0.22, 2));
    const verticalMask = Math.max(0, 1 - Math.abs(ny + 0.15) / 0.95);
    const indent = 0.055 * grooveMask * verticalMask;
    x -= nx * indent;
    z -= nz * indent;
  }

  return new THREE.Vector3(x, y, z);
}

/**
 * Builds an outward-offset point on the myocardium epicardium given azimuth angle (radians
 * where 0 = anterior +Z, +PI/2 = anatomical left +X, -PI/2 = anatomical right -X) and
 * normalized vertical position ny in [-0.95, 0.85].
 */
function epicardialPoint(
  azimuthRad: number,
  ny: number,
  surfaceOffset = 0.036,
): THREE.Vector3 {
  const horiz = Math.sqrt(Math.max(0.02, 1 - ny * ny));
  const nx = Math.sin(azimuthRad) * horiz;
  const nz = Math.cos(azimuthRad) * horiz;
  const surface = evaluateMyocardiumPoint(nx, ny, nz);
  const outward = new THREE.Vector3(nx, ny * 0.35, nz).normalize();
  return surface.addScaledVector(outward, surfaceOffset);
}

export function createMyocardiumGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 56, 40);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const p = evaluateMyocardiumPoint(x / len, y / len, z / len);
    pos.setXYZ(i, p.x, p.y, p.z);
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

export interface VesselCurveBundle {
  name: VesselName;
  fullName: string;
  territoryNote: string;
  mainCurve: THREE.CatmullRomCurve3;
  branchCurves: THREE.CatmullRomCurve3[];
  labelAnchor: THREE.Vector3;
  cameraPosition: [number, number, number];
}

export function createCoronaryBundles(): Record<VesselName, VesselCurveBundle> {
  // Left Main bifurcation point near anterior-left base
  const lmBifurcation = epicardialPoint(0.36, 0.52, 0.052);

  // LAD: descends along anterior interventricular groove toward apex + D1 branch
  const ladMainPts = [
    lmBifurcation.clone(),
    epicardialPoint(0.26, 0.34, 0.044),
    epicardialPoint(0.22, 0.1, 0.042),
    epicardialPoint(0.24, -0.18, 0.04),
    epicardialPoint(0.28, -0.46, 0.038),
    epicardialPoint(0.32, -0.72, 0.035),
    epicardialPoint(0.36, -0.9, 0.032),
  ];
  const ladDiag1 = new THREE.CatmullRomCurve3([
    epicardialPoint(0.23, 0.16, 0.04),
    epicardialPoint(0.44, 0.02, 0.034),
    epicardialPoint(0.64, -0.18, 0.03),
    epicardialPoint(0.76, -0.4, 0.028),
  ]);
  const ladDiag2 = new THREE.CatmullRomCurve3([
    epicardialPoint(0.26, -0.32, 0.038),
    epicardialPoint(0.48, -0.46, 0.032),
    epicardialPoint(0.62, -0.66, 0.028),
  ]);

  // LCX: wraps leftward and posteriorly around the left AV groove + OM1/OM2 branches
  const lcxMainPts = [
    lmBifurcation.clone(),
    epicardialPoint(0.72, 0.44, 0.044),
    epicardialPoint(1.18, 0.34, 0.042),
    epicardialPoint(1.66, 0.24, 0.04),
    epicardialPoint(2.14, 0.12, 0.038),
    epicardialPoint(2.58, -0.02, 0.034),
  ];
  const lcxOm1 = new THREE.CatmullRomCurve3([
    epicardialPoint(1.24, 0.32, 0.04),
    epicardialPoint(1.28, 0.06, 0.034),
    epicardialPoint(1.24, -0.24, 0.03),
    epicardialPoint(1.12, -0.52, 0.028),
  ]);
  const lcxOm2 = new THREE.CatmullRomCurve3([
    epicardialPoint(1.88, 0.18, 0.038),
    epicardialPoint(1.94, -0.08, 0.032),
    epicardialPoint(1.86, -0.36, 0.028),
  ]);

  // RCA: originates from right aortic sinus, courses right & inferiorly along right AV groove + AM branch
  const rcaMainPts = [
    epicardialPoint(-0.24, 0.56, 0.054),
    epicardialPoint(-0.62, 0.42, 0.044),
    epicardialPoint(-1.04, 0.22, 0.042),
    epicardialPoint(-1.28, -0.04, 0.04),
    epicardialPoint(-1.24, -0.34, 0.038),
    epicardialPoint(-1.02, -0.6, 0.034),
    epicardialPoint(-0.66, -0.78, 0.03),
  ];
  const rcaAm = new THREE.CatmullRomCurve3([
    epicardialPoint(-1.14, 0.1, 0.04),
    epicardialPoint(-0.88, -0.14, 0.034),
    epicardialPoint(-0.56, -0.38, 0.03),
    epicardialPoint(-0.34, -0.6, 0.028),
  ]);

  return {
    LAD: {
      name: 'LAD',
      fullName: 'Left Anterior Descending',
      territoryNote: 'Anterior wall & interventricular septum',
      mainCurve: new THREE.CatmullRomCurve3(ladMainPts),
      branchCurves: [ladDiag1, ladDiag2],
      labelAnchor: epicardialPoint(0.24, -0.1, 0.16),
      cameraPosition: [0.55, 0.12, 5.2],
    },
    LCX: {
      name: 'LCX',
      fullName: 'Left Circumflex Artery',
      territoryNote: 'Lateral & posterolateral LV wall',
      mainCurve: new THREE.CatmullRomCurve3(lcxMainPts),
      branchCurves: [lcxOm1, lcxOm2],
      labelAnchor: epicardialPoint(1.36, 0.22, 0.16),
      cameraPosition: [4.25, 0.28, 2.75],
    },
    RCA: {
      name: 'RCA',
      fullName: 'Right Coronary Artery',
      territoryNote: 'Right ventricle & inferior LV wall',
      mainCurve: new THREE.CatmullRomCurve3(rcaMainPts),
      branchCurves: [rcaAm],
      labelAnchor: epicardialPoint(-1.12, 0.02, 0.16),
      cameraPosition: [-3.35, 0.2, 4.15],
    },
  };
}

export function createLeftMainCurve(): THREE.CatmullRomCurve3 {
  return new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.08, 0.86, 0.18),
    epicardialPoint(0.24, 0.64, 0.06),
    epicardialPoint(0.36, 0.52, 0.052),
  ]);
}
