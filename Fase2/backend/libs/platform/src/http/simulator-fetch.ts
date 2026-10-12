import { GoogleAuth } from 'google-auth-library';

const googleAuth = new GoogleAuth();
const clients = new Map<string, ReturnType<GoogleAuth['getIdTokenClient']>>();

async function getClient(audience: string) {
  let client = clients.get(audience);
  if (!client) {
    client = googleAuth.getIdTokenClient(audience).catch((error: unknown) => {
      clients.delete(audience);
      throw error;
    });
    clients.set(audience, client);
  }
  return client;
}

/** Adjunta la identidad de Cloud Run sin reemplazar la autenticación propia del simulador. */
export async function fetchSimulator(
  input: string | URL,
  init?: RequestInit,
): Promise<Response> {
  if (process.env.CLOUD_RUN_SIMULATOR_IAM !== 'true') {
    return fetch(input, init);
  }

  const target = new URL(input);
  if (target.protocol !== 'https:' || !target.hostname.endsWith('.run.app')) {
    throw new Error('La autenticación IAM exige una URL HTTPS de Cloud Run.');
  }

  const client = await getClient(target.origin);
  const authorization = (await client.getRequestHeaders()).get('authorization');
  if (!authorization?.startsWith('Bearer ')) {
    throw new Error('No se obtuvo un token de identidad para Cloud Run.');
  }

  const headers = new Headers(init?.headers);
  headers.set('X-Serverless-Authorization', authorization);

  // No seguir redirecciones: impediría enviar el token a otro origen.
  return fetch(target, { ...init, headers, redirect: 'error' });
}
