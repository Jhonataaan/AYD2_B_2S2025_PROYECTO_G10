export async function apiFetch<T = unknown>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const token = typeof window !== 'undefined' ? localStorage.getItem('sgo_access_token') : null;
  const headers = new Headers(options.headers || {});

  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let response = await fetch(url, {
    ...options,
    headers,
  });

  // Handle 401 Unauthorized by attempting token refresh
  if (response.status === 401 && typeof window !== 'undefined') {
    const refreshToken = localStorage.getItem('sgo_refresh_token');
    if (refreshToken) {
      const refreshRes = await fetch('/api/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (refreshRes.ok) {
        const refreshData = await refreshRes.json();
        localStorage.setItem('sgo_access_token', refreshData.accessToken);
        localStorage.setItem('sgo_user', JSON.stringify(refreshData.user));
        if (refreshData.refreshToken) {
          localStorage.setItem('sgo_refresh_token', refreshData.refreshToken);
        }

        // Retry original request with new token
        headers.set('Authorization', `Bearer ${refreshData.accessToken}`);
        response = await fetch(url, {
          ...options,
          headers,
        });
      } else {
        // Refresh failed, clear session and redirect to login
        localStorage.removeItem('sgo_access_token');
        localStorage.removeItem('sgo_refresh_token');
        localStorage.removeItem('sgo_user');
        window.location.href = '/login?expired=true';
      }
    }
  }

  if (!response.ok) {
    let errorDetail = `Error ${response.status}: ${response.statusText}`;
    try {
      const errorJson = await response.json();
      errorDetail = errorJson.detail || errorJson.message || errorJson.title || errorDetail;
    } catch {
      // ignore
    }
    throw new Error(errorDetail);
  }

  return response.json() as Promise<T>;
}
