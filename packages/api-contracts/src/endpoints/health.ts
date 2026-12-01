export interface HealthCheckResponseDto {
  status: 'ok' | 'degraded';
  service: 'school360-api';
  timestamp: string;
  database: 'connected' | 'unreachable';
  providers_configured?: {
    payment: number;
    notification: number;
  };
}
