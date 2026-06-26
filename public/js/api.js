const BASE_URL = '/api'

async function getAuthHeaders() {
  const headers = {};
  const email = sessionStorage.getItem('user_email');
  if (email) {
    headers['Authorization'] = `Bearer ${email}`;
  }
  return headers;
}

async function fetchWithAuth(url, options = {}) {
  const authHeaders = await getAuthHeaders();
  options.headers = {
    ...options.headers,
    ...authHeaders
  };
  return fetch(url, options);
}

async function fetchProperties() {
  const authHeaders = await getAuthHeaders();
  const response = await fetch(`${BASE_URL}/properties?all=true`, {
    headers: { ...authHeaders }
  })
  if (!response.ok) throw new Error('Failed to fetch properties')
  const data = await response.json()
  return data.properties || []
}

async function callGenerateAPI(payload) {
  const authHeaders = await getAuthHeaders();
  const response = await fetch(`${BASE_URL}/generate`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeaders },
    body: JSON.stringify(payload)
  })
  if (!response.ok) throw new Error('Generation failed')
  return await response.json()
}

async function callUsageAPI() {
  const authHeaders = await getAuthHeaders();
  const response = await fetch(`${BASE_URL}/usage`, {
    headers: { ...authHeaders }
  })
  if (!response.ok) throw new Error('Usage fetch failed')
  return await response.json()
}