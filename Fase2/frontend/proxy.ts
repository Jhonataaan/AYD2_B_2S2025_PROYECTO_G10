import { NextResponse, type NextRequest } from 'next/server';

export function proxy(request: NextRequest) {
  const configuredOrigin =
    process.env.API_INTERNAL_URL ??
    (process.env.NODE_ENV === 'production'
      ? undefined
      : 'http://127.0.0.1:3001');

  if (!configuredOrigin) {
    return new Response('API no configurada.', { status: 503 });
  }

  let destination: URL;
  try {
    destination = new URL(configuredOrigin);
  } catch {
    return new Response('API no configurada.', { status: 503 });
  }

  if (
    !['http:', 'https:'].includes(destination.protocol) ||
    destination.pathname !== '/' ||
    destination.search ||
    destination.hash
  ) {
    return new Response('API no configurada.', { status: 503 });
  }

  // Construir la ruta sobre el origen validado evita que // cambie el host destino.
  destination.pathname = request.nextUrl.pathname.slice('/api'.length) || '/';
  destination.search = request.nextUrl.search;
  return NextResponse.rewrite(destination);
}

export const config = {
  matcher: '/api/:path*',
};
