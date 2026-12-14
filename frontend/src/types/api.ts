export type TargetName = 'Cath' | 'LAD' | 'LCX' | 'RCA';
export type VesselName = 'LAD' | 'LCX' | 'RCA';
export type RiskTier = 'low' | 'moderate' | 'high';

export interface NumericalFeatureSpec {
  dtype: 'numerical';
  median: number;
  min: number;
  max: number;
}

export interface CategoricalFeatureSpec {
  dtype: 'categorical';
  categories: string[];
  mode: string;
}

export type FeatureSpec = NumericalFeatureSpec | CategoricalFeatureSpec;

export interface TargetMetadata {
  label: string;
  class_mapping: Record<string, number>;
  positive_class: string;
  negative_class: string;
  positive_count: number;
  negative_count: number;
  prevalence: number;
  pipeline_file: string;
  explainer_file: string;
}

export interface SchemaResponse {
  model_type: string;
  trained_at_utc: string;
  random_state: number;
  dataset: string;
  n_samples: number;
  n_features: number;
  excluded_columns: string[];
  feature_names: string[];
  features: Record<string, FeatureSpec>;
  targets: Record<TargetName, TargetMetadata>;
}

export interface HealthResponse {
  status: 'ok';
  model_type: string;
  targets: TargetName[];
  n_features: number;
}

export interface TargetPrediction {
  probability: number;
  prediction: number;
  risk_tier: RiskTier;
}

export interface VesselPredictions {
  LAD: TargetPrediction;
  LCX: TargetPrediction;
  RCA: TargetPrediction;
}

export interface FeatureContribution {
  name: string;
  value: number | string | null;
  shap_value: number;
}

export interface TargetExplanation {
  base_value: number;
  features: FeatureContribution[];
}

export interface PredictResponse {
  overall_cad: TargetPrediction;
  vessels: VesselPredictions;
  explanations: Record<TargetName, TargetExplanation>;
  disclaimer: string;
}

export type PatientFeatureValue = number | string;
export type PatientPayload = Record<string, PatientFeatureValue>;
