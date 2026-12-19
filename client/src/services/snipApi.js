async function request(path, options = {}) {
  const response = await fetch(path, {
    credentials: 'include',
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const payload = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message =
      (payload && (payload.message || payload.error)) ||
      `Request failed (${response.status})`;
    const error = new Error(message);
    error.status = response.status;
    error.code = payload && payload.error ? payload.error : 'REQUEST_ERROR';
    error.details = payload && payload.details ? payload.details : null;
    throw error;
  }

  return payload;
}

export const snipApi = {
  getHealth() {
    return request('/api/health');
  },

  getStats() {
    return request('/api/stats');
  },

  checkAlias(alias) {
    return request(`/api/urls/check/${encodeURIComponent(alias)}`);
  },

  getUrls({ search = '', status = 'all', sort = 'clicks' } = {}) {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (status && status !== 'all') params.set('status', status);
    if (sort) params.set('sort', sort);
    const qs = params.toString();
    return request(`/api/urls${qs ? `?${qs}` : ''}`);
  },

  getUrlById(id) {
    return request(`/api/urls/${encodeURIComponent(id)}`);
  },

  createUrl({ originalUrl, customAlias, expiresAt }) {
    const body = { originalUrl };
    if (customAlias && customAlias.trim()) {
      body.customAlias = customAlias.trim();
    }
    if (expiresAt !== undefined) {
      body.expiresAt = expiresAt;
    }
    return request('/api/urls', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  updateUrl(id, { originalUrl, expiresAt }) {
    return request(`/api/urls/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ originalUrl, expiresAt }),
    });
  },

  deleteUrl(id) {
    return request(`/api/urls/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  getQrUrl(id, { format = 'png', download = false } = {}) {
    const params = new URLSearchParams();
    params.set('format', format);
    if (download) params.set('download', '1');
    return `/api/urls/${encodeURIComponent(id)}/qr?${params.toString()}`;
  },
};
