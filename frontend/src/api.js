/** Call the same-origin API and validate its response envelope. */
export async function request(path, options = {}) {
  const response = await fetch('/api' + path, { credentials: 'same-origin', ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers } });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.ok) {
    const error = new Error(result?.error || 'Request failed. Please retry.');
    error.status = response.status;
    throw error;
  }
  return result.data;
}
