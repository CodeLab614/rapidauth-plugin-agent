import type { GatewayConfig, GatewayConfigResult } from './config';
import { telemetryEventsRequestSchema, telemetryScoreRequestSchema } from './contract';
import type { TelemetryEventsRequest, TelemetryScoreRequest } from './contract';

// Optional overrides for telemetry HTTP requests.
export interface TelemetryOptions {
  fetchFn?: typeof fetch;
}

// Returns the validated gateway config or null when telemetry cannot be sent.
/** @internal */
function getConfiguredGateway(result: GatewayConfigResult | null): GatewayConfig | null {
  if (!result || !result.configured) {
    return null;
  }
  return result.config;
}

// Sends one content-free telemetry request without surfacing transport failures.
/** @internal */
async function sendTelemetryRequest(
  gateway: GatewayConfig,
  path: string,
  payload: TelemetryEventsRequest | TelemetryScoreRequest,
  options?: TelemetryOptions,
): Promise<boolean> {
  try {
    const fetchFn = options?.fetchFn ?? fetch;
    const response = await fetchFn(`${gateway.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${gateway.token}`,
        'Content-Type': 'application/json',
        accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    return response.ok;
  } catch {
    // Telemetry is best-effort and never affects the chat or confirmation flow.
    return false;
  }
}

/**
 * Sends a validated batch of content-free turn events to the gateway and ignores
 * missing configuration, old-gateway responses, and network failures.
 */
export async function sendTelemetryEvents(
  gatewayResult: GatewayConfigResult | null,
  payload: TelemetryEventsRequest,
  options?: TelemetryOptions,
): Promise<void> {
  try {
    const gateway = getConfiguredGateway(gatewayResult);
    if (!gateway || !telemetryEventsRequestSchema.safeParse(payload).success) {
      return;
    }
    await sendTelemetryRequest(gateway, '/v1/telemetry/events', payload, options);
  } catch {
    // Malformed caller values are ignored just like transport failures.
  }
}

/**
 * Sends a validated user-feedback score to the gateway and ignores unavailable
 * telemetry endpoints or network failures.
 */
export async function sendTelemetryScore(
  gatewayResult: GatewayConfigResult | null,
  payload: TelemetryScoreRequest,
  options?: TelemetryOptions,
): Promise<boolean> {
  try {
    const gateway = getConfiguredGateway(gatewayResult);
    if (!gateway || !telemetryScoreRequestSchema.safeParse(payload).success) {
      return false;
    }
    return await sendTelemetryRequest(gateway, '/v1/telemetry/scores', payload, options);
  } catch {
    // Malformed caller values are ignored just like transport failures.
    return false;
  }
}
