import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { API_BASE_URL } from '../config';
import { ApiError, toApiError } from './attendance';
import type { ChristmasSettingsUpdate, ChristmasStatus } from '../types/christmas';

const PATH = '/api/crm/admin/christmas';
export const christmasKey = ['christmas'] as const;

async function request(token: string | null, opts: { method?: 'GET' | 'PUT'; body?: unknown; signal?: AbortSignal } = {}): Promise<ChristmasStatus> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${PATH}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      signal: opts.signal,
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause;
    throw new ApiError(0, 'network_error', 'Could not reach the server');
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) throw toApiError(res.status, body);
  if (body === null || typeof body !== 'object') throw new ApiError(res.status, 'bad_response', 'The server sent an unreadable answer');
  return body as ChristmasStatus;
}

/** Settings and the numbers behind them. Refreshes every minute so the numbers move while a batch runs. */
export function useChristmas(token: string | null, enabled = true) {
  return useQuery({
    queryKey: christmasKey,
    enabled: enabled && Boolean(token),
    refetchInterval: 60_000,
    queryFn: ({ signal }) => request(token, { signal }),
  });
}

export function useSaveChristmas(token: string | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (update: ChristmasSettingsUpdate) => request(token, { method: 'PUT', body: update }),
    onSuccess: (data) => client.setQueryData(christmasKey, data),
  });
}
