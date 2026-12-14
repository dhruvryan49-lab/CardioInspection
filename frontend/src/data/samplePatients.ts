import type { PatientPayload, SchemaResponse } from '../types/api';

export function buildDefaultPatient(schema: SchemaResponse): PatientPayload {
  const defaults: PatientPayload = {};
  for (const name of schema.feature_names) {
    const spec = schema.features[name];
    if (!spec) {
      continue;
    }
    if (spec.dtype === 'numerical') {
      // Round high-precision medians like BMI slightly for clean form input while preserving numeric accuracy
      defaults[name] = Number.isInteger(spec.median)
        ? spec.median
        : Number(spec.median.toFixed(2));
    } else {
      defaults[name] = spec.mode;
    }
  }
  return defaults;
}

export const HIGH_RISK_OVERRIDES: PatientPayload = {
  Age: 68,
  Sex: 'Male',
  DM: 1,
  HTN: 1,
  'Current Smoker': 1,
  DLP: 'Y',
  'Typical Chest Pain': 1,
  Atypical: 'N',
  Nonanginal: 'N',
  Dyspnea: 'Y',
  'Function Class': 2,
  'St Elevation': 1,
  'St Depression': 1,
  Tinversion: 1,
  'Q Wave': 1,
  LVH: 'Y',
  'EF-TTE': 35,
  'Region RWMA': 3,
  VHD: 'Moderate',
  FBS: 195,
  LDL: 165,
  HDL: 30,
  TG: 240,
  CR: 1.5,
  BP: 155,
  PR: 88,
  BMI: 29.5,
  ESR: 32,
};

export const LOW_RISK_OVERRIDES: PatientPayload = {
  Age: 36,
  Sex: 'Female',
  DM: 0,
  HTN: 0,
  'Current Smoker': 0,
  DLP: 'N',
  'Typical Chest Pain': 0,
  Atypical: 'N',
  Nonanginal: 'Y',
  Dyspnea: 'N',
  'Function Class': 0,
  'St Elevation': 0,
  'St Depression': 0,
  Tinversion: 0,
  'Q Wave': 0,
  LVH: 'N',
  'EF-TTE': 60,
  'Region RWMA': 0,
  VHD: 'N',
  FBS: 86,
  LDL: 82,
  HDL: 58,
  TG: 95,
  CR: 0.8,
  BP: 115,
  PR: 68,
  BMI: 22.5,
  ESR: 6,
};
