/**
 * Typed HTTP client for the THREADLOCK API.
 *
 * `createHttpApi` is injected into the React tree, which lets the test suite run
 * the real UI against the real Hono app through a fetch adapter — no mocking of
 * game logic anywhere.
 */

import type {
  ApiError,
  DemoScenario,
  DemoScenarioResponse,
  InitResponse,
  ProbeResponse,
  ShareCommentResponse,
} from '@shared/types';

export class ApiRequestError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
  }
}

export interface ThreadlockApi {
  init(vaultKey?: string | null): Promise<InitResponse>;
  probe(vaultKey: string, tileIndex: number): Promise<ProbeResponse>;
  share(vaultKey: string): Promise<ShareCommentResponse>;
  demo(scenario: DemoScenario, vaultKey: string): Promise<DemoScenarioResponse>;
}

export interface HttpApiOptions {
  readonly baseUrl?: string;
  readonly fetcher?: typeof fetch;
}

export function createHttpApi(options: HttpApiOptions = {}): ThreadlockApi {
  const baseUrl = options.baseUrl ?? '';
  const doFetch: typeof fetch = options.fetcher ?? ((input, init) => fetch(input, init));

  async function request<T>(path: string, init?: RequestInit): Promise<T> {
    let response: Response;
    try {
      response = await doFetch(`${baseUrl}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
      });
    } catch {
      throw new ApiRequestError(0, 'NETWORK', 'Lost the vault relay. Check your connection.');
    }

    const raw = await response.text();
    let payload: unknown = null;
    if (raw.length > 0) {
      try {
        payload = JSON.parse(raw);
      } catch {
        payload = null;
      }
    }

    if (!response.ok) {
      const error = payload as ApiError | null;
      throw new ApiRequestError(
        response.status,
        error?.code ?? 'INTERNAL',
        error?.error ?? `Vault relay responded ${response.status}.`,
      );
    }
    return payload as T;
  }

  return {
    init(vaultKey) {
      const query = vaultKey ? `?vaultKey=${encodeURIComponent(vaultKey)}` : '';
      return request<InitResponse>(`/api/init${query}`);
    },
    probe(vaultKey, tileIndex) {
      return request<ProbeResponse>('/api/probe', {
        method: 'POST',
        body: JSON.stringify({ vaultKey, tileIndex }),
      });
    },
    share(vaultKey) {
      return request<ShareCommentResponse>('/api/share-comment', {
        method: 'POST',
        body: JSON.stringify({ vaultKey }),
      });
    },
    demo(scenario, vaultKey) {
      return request<DemoScenarioResponse>('/api/demo/scenario', {
        method: 'POST',
        body: JSON.stringify({ scenario, vaultKey }),
      });
    },
  };
}

export function readableError(error: unknown): string {
  if (error instanceof ApiRequestError) return error.message;
  if (error instanceof Error && error.message.length > 0) return error.message;
  return 'The vault relay dropped that signal. Try again.';
}
