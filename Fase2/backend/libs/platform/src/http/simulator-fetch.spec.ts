import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('google-auth-library', () => ({
  GoogleAuth: class {
    getIdTokenClient = vi.fn(async () => ({
      getRequestHeaders: vi.fn(async () =>
        new Headers({ authorization: 'Bearer cloud-identity-token' }),
      ),
    }));
  },
}));

import { fetchSimulator } from './simulator-fetch.js';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('fetchSimulator', () => {
  it('conserva fetch normal cuando IAM está desactivado', async () => {
    vi.stubEnv('CLOUD_RUN_SIMULATOR_IAM', 'false');
    const response = new Response(null, { status: 204 });
    const fetchMock = vi.fn(async () => response);
    vi.stubGlobal('fetch', fetchMock);
    const init: RequestInit = { method: 'POST' };

    expect(await fetchSimulator('http://payklik:3000/payments', init)).toBe(
      response,
    );
    expect(fetchMock).toHaveBeenCalledWith(
      'http://payklik:3000/payments',
      init,
    );
  });

  it('añade ID token sin sustituir el token de negocio de PayKlik', async () => {
    vi.stubEnv('CLOUD_RUN_SIMULATOR_IAM', 'true');
    const fetchMock = vi.fn(
      async (_input: string | URL, _init?: RequestInit) =>
        new Response(null, { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    await fetchSimulator('https://payklik-abc.a.run.app/payments', {
      headers: { Authorization: 'Bearer business-api-key' },
    });

    const [url, init] = fetchMock.mock.calls[0];
    const headers = new Headers(init?.headers);
    expect(new URL(url).origin).toBe('https://payklik-abc.a.run.app');
    expect(headers.get('authorization')).toBe('Bearer business-api-key');
    expect(headers.get('x-serverless-authorization')).toBe(
      'Bearer cloud-identity-token',
    );
    expect(init?.redirect).toBe('error');
  });

  it('rechaza URLs inseguras antes de enviar credenciales', async () => {
    vi.stubEnv('CLOUD_RUN_SIMULATOR_IAM', 'true');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    await expect(
      fetchSimulator('http://payklik.example/payments'),
    ).rejects.toThrow('URL HTTPS de Cloud Run');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
