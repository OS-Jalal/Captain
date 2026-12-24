import { io } from 'socket.io-client';
import { ApiError, type Backend } from './api';

const BASE = import.meta.env.VITE_API_URL ?? '';

export const serverBackend: Backend = {
  async request(method, path, body, token) {
    const res = await fetch(BASE + path, {
      method,
      headers: { ...(body !== undefined && { 'content-type': 'application/json' }), ...(token && { authorization: `Bearer ${token}` }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(res.status, data?.message ?? '');
    return data;
  },
  listen(token, onMessage) {
    const socket = io(BASE || undefined, { auth: { token } });
    socket.on('messageReceived', onMessage);
    return () => void socket.close();
  },
};
