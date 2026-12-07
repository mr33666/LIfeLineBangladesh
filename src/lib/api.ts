export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
}

let memoryAccessToken: string | null = null;

export function setInMemoryToken(token: string | null) {
  memoryAccessToken = token;
}

export function getInMemoryToken(): string | null {
  return memoryAccessToken;
}

let refreshPromise: Promise<string | null> | null = null;

async function tryRefreshAccessToken(): Promise<string | null> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      try {
        const res = await fetch('/api/v1/auth/refresh', {
          method: 'POST',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          credentials: 'include',
        });
        if (!res.ok) return null;
        const json = (await res.json()) as ApiResponse<{ accessToken: string }>;
        if (json.success && json.data?.accessToken) {
          memoryAccessToken = json.data.accessToken;
          return json.data.accessToken;
        }
        return null;
      } catch {
        return null;
      } finally {
        refreshPromise = null;
      }
    })();
  }
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  allowRetry = true,
): Promise<ApiResponse<T>> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (memoryAccessToken) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
    credentials: 'include',
  });

  if (
    res.status === 401 &&
    allowRetry &&
    memoryAccessToken &&
    !path.startsWith('/auth/refresh') &&
    !path.startsWith('/auth/login')
  ) {
    const newToken = await tryRefreshAccessToken();
    if (newToken) {
      return apiRequest<T>(path, options, false);
    }
  }

  try {
    const json = (await res.json()) as ApiResponse<T>;
    return json;
  } catch {
    return {
      success: false,
      error: {
        code: 'INVALID_RESPONSE',
        message: `Server returned status ${res.status}.`,
      },
    };
  }
}
