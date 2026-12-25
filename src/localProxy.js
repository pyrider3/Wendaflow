// A separate loopback origin lets development tests avoid a running desktop app.
// The desktop app picks a free port and hands the address to the page before it loads.
export const LOCAL_PROXY_URL = globalThis.__WENDAFLOW_PROXY__ || import.meta.env?.VITE_WENDAFLOW_PROXY_URL || 'http://127.0.0.1:4318';

export const PUBLIC_WEB = import.meta.env?.VITE_WENDAFLOW_PUBLIC === '1';
