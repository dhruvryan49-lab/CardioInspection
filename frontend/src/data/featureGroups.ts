export type ClinicalGroupId =
  | 'vitals_symptoms'
  | 'ecg_echo'
  | 'demographics_history'
  | 'labs'
  | 'other';

export interface ClinicalGroupConfig {
  id: ClinicalGroupId;
  title: string;
  subtitle: string;
  defaultOpen: boolean;
  featureNames: string[];
}

export type NumericInputKind = 'binary' | 'ordinal' | 'integer' | 'decimal';

export interface FeatureUiHint {
  label: string;
  unit?: string;
  numericKind?: NumericInputKind;
  step?: number;
  clinicalNote?: string;
}

export const CLINICAL_GROUPS: ClinicalGroupConfig[] = [
  {
    id: 'vitals_symptoms',
    title: 'Key Vitals & Symptoms',
    subtitle: 'Hemodynamics, chest pain phenotype & physical findings',
    defaultOpen: true,
    featureNames: [
      'Typical Chest Pain',
      'BP',
      'PR',
      'Dyspnea',
      'Function Class',
      'Atypical',
      'Nonanginal',
      'LowTH Ang',
      'Edema',
      'Weak Peripheral Pulse',
      'Lung rales',
      'Systolic Murmur',
      'Diastolic Murmur',
    ],
  },
  {
    id: 'ecg_echo',
    title: 'ECG & Echocardiography',
    subtitle: 'Ischemic ST/T changes, wall motion & ejection fraction',
    defaultOpen: true,
    featureNames: [
      'St Elevation',
      'St Depression',
      'Tinversion',
      'Q Wave',
      'LVH',
      'Poor R Progression',
      'BBB',
      'EF-TTE',
      'Region RWMA',
      'VHD',
    ],
  },
  {
    id: 'demographics_history',
    title: 'Demographics & Medical History',
    subtitle: 'Age, sex, anthropometrics & cardiovascular comorbidities',
    defaultOpen: false,
    featureNames: [
      'Age',
      'Sex',
      'Weight',
      'Length',
      'BMI',
      'DM',
      'HTN',
      'Current Smoker',
      'EX-Smoker',
      'FH',
      'Obesity',
      'CRF',
      'CVA',
      'Airway disease',
      'Thyroid Disease',
      'CHF',
      'DLP',
    ],
  },
  {
    id: 'labs',
    title: 'Laboratory Biomarkers',
    subtitle: 'Metabolic, lipid, renal & hematology panels',
    defaultOpen: false,
    featureNames: [
      'FBS',
      'CR',
      'TG',
      'LDL',
      'HDL',
      'BUN',
      'ESR',
      'HB',
      'K',
      'Na',
      'WBC',
      'Lymph',
      'Neut',
      'PLT',
    ],
  },
];

export const FEATURE_UI_HINTS: Record<string, FeatureUiHint> = {
  Age: { label: 'Age', unit: 'yrs', numericKind: 'integer', step: 1 },
  Weight: { label: 'Weight', unit: 'kg', numericKind: 'integer', step: 1 },
  Length: { label: 'Height (Length)', unit: 'cm', numericKind: 'integer', step: 1 },
  Sex: { label: 'Biological Sex' },
  BMI: { label: 'Body Mass Index (BMI)', unit: 'kg/m²', numericKind: 'decimal', step: 0.1 },
  DM: { label: 'Diabetes Mellitus (DM)', numericKind: 'binary' },
  HTN: { label: 'Hypertension (HTN)', numericKind: 'binary' },
  'Current Smoker': { label: 'Current Smoker', numericKind: 'binary' },
  'EX-Smoker': { label: 'Former Smoker', numericKind: 'binary' },
  FH: { label: 'Family History of CAD', numericKind: 'binary' },
  Obesity: { label: 'Obesity' },
  CRF: { label: 'Chronic Renal Failure' },
  CVA: { label: 'Cerebrovascular Accident' },
  'Airway disease': { label: 'Airway Disease' },
  'Thyroid Disease': { label: 'Thyroid Disease' },
  CHF: { label: 'Congestive Heart Failure' },
  DLP: { label: 'Dyslipidemia (DLP)' },
  BP: { label: 'Systolic Blood Pressure', unit: 'mmHg', numericKind: 'integer', step: 1 },
  PR: { label: 'Pulse Rate', unit: 'bpm', numericKind: 'integer', step: 1 },
  Edema: { label: 'Peripheral Edema', numericKind: 'binary' },
  'Weak Peripheral Pulse': { label: 'Weak Peripheral Pulse' },
  'Lung rales': { label: 'Pulmonary Rales' },
  'Systolic Murmur': { label: 'Systolic Murmur' },
  'Diastolic Murmur': { label: 'Diastolic Murmur' },
  'Typical Chest Pain': { label: 'Typical Anginal Chest Pain', numericKind: 'binary' },
  Dyspnea: { label: 'Dyspnea (Shortness of Breath)' },
  'Function Class': {
    label: 'NYHA Functional Class',
    numericKind: 'ordinal',
    step: 1,
    clinicalNote: '0 = None, 3 = Marked limitation',
  },
  Atypical: { label: 'Atypical Chest Pain' },
  Nonanginal: { label: 'Non-Anginal Chest Pain' },
  'LowTH Ang': { label: 'Low-Threshold Angina' },
  'Q Wave': { label: 'Pathologic Q Wave', numericKind: 'binary' },
  'St Elevation': { label: 'ST-Segment Elevation', numericKind: 'binary' },
  'St Depression': { label: 'ST-Segment Depression', numericKind: 'binary' },
  Tinversion: { label: 'T-Wave Inversion', numericKind: 'binary' },
  LVH: { label: 'Left Ventricular Hypertrophy' },
  'Poor R Progression': { label: 'Poor R-Wave Progression' },
  BBB: { label: 'Bundle Branch Block' },
  FBS: { label: 'Fasting Blood Sugar', unit: 'mg/dL', numericKind: 'integer', step: 1 },
  CR: { label: 'Serum Creatinine', unit: 'mg/dL', numericKind: 'decimal', step: 0.1 },
  TG: { label: 'Triglycerides', unit: 'mg/dL', numericKind: 'integer', step: 1 },
  LDL: { label: 'LDL Cholesterol', unit: 'mg/dL', numericKind: 'integer', step: 1 },
  HDL: { label: 'HDL Cholesterol', unit: 'mg/dL', numericKind: 'decimal', step: 0.5 },
  BUN: { label: 'Blood Urea Nitrogen', unit: 'mg/dL', numericKind: 'integer', step: 1 },
  ESR: { label: 'Erythrocyte Sed. Rate', unit: 'mm/hr', numericKind: 'integer', step: 1 },
  HB: { label: 'Hemoglobin', unit: 'g/dL', numericKind: 'decimal', step: 0.1 },
  K: { label: 'Potassium (K+)', unit: 'mEq/L', numericKind: 'decimal', step: 0.1 },
  Na: { label: 'Sodium (Na+)', unit: 'mEq/L', numericKind: 'decimal', step: 0.5 },
  WBC: { label: 'White Blood Cells', unit: '/µL', numericKind: 'integer', step: 100 },
  Lymph: { label: 'Lymphocytes', unit: '%', numericKind: 'integer', step: 1 },
  Neut: { label: 'Neutrophils', unit: '%', numericKind: 'integer', step: 1 },
  PLT: { label: 'Platelets', unit: '×10³/µL', numericKind: 'integer', step: 5 },
  'EF-TTE': { label: 'Ejection Fraction (TTE)', unit: '%', numericKind: 'integer', step: 1 },
  'Region RWMA': {
    label: 'Regional Wall Motion Abnormality',
    numericKind: 'ordinal',
    step: 1,
    clinicalNote: '0 = Normal wall motion, 4 = Severe multi-segment',
  },
  VHD: { label: 'Valvular Heart Disease' },
};

export function getFeatureLabel(name: string): string {
  return FEATURE_UI_HINTS[name]?.label ?? name;
}

export function formatPatientValue(value: number | string | null): string {
  if (value === null || value === undefined) {
    return '—';
  }
  if (typeof value === 'number') {
    if (Number.isInteger(value)) {
      return String(value);
    }
    return value.toFixed(2).replace(/\.?0+$/, '');
  }
  return String(value);
}
