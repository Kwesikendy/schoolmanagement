export type FetchLike = typeof fetch;

export type NodeEnvMode = 'development' | 'test' | 'production';

export interface ConfigValidationErrorDetail {
  field: string;
  reason: string;
}

export type ConfigValidationResult<TConfig = unknown> =
  | {
      valid: true;
      config: TConfig;
      missingKeys: [];
      errors: [];
    }
  | {
      valid: false;
      config: null;
      missingKeys: string[];
      errors: ConfigValidationErrorDetail[];
    };
