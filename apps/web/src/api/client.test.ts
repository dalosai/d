import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getAccessToken, setAccessToken } from '../auth/accessToken';
import { ApiError, apiSend } from './client';

describe('apiSend', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    setAccessToken(null);
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('refreshes once on 401 and retries the original request', async () => {
    setAccessToken('stale');
    fetchMock
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          accessToken: 'fresh',
          tokenType: 'Bearer',
          expiresIn: 900,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({ ok: true }),
      });

    const result = await apiSend<{ ok: boolean }>('/api/certificates');

    expect(result).toEqual({ ok: true });
    expect(getAccessToken()).toBe('fresh');
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/auth/refresh');
    expect(fetchMock.mock.calls[2]?.[1]?.headers?.get('authorization')).toBe('Bearer fresh');
  });

  it('reads validation codes from JSON error bodies', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 400,
      statusText: 'Bad Request',
      json: async () => ({ statusCode: 400, message: 'format' }),
    });

    await expect(apiSend('/api/settings')).rejects.toMatchObject({
      message: 'format',
      status: 400,
    });
  });

  it('clears the access token when refresh fails', async () => {
    setAccessToken('stale');
    fetchMock
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 401,
        statusText: 'Unauthorized',
      });

    await expect(apiSend('/api/settings/schema')).rejects.toBeInstanceOf(ApiError);
    expect(getAccessToken()).toBeNull();
  });
});
