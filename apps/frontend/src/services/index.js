import { api } from './api.js';

export const authService = {
  register: (payload) => api.post('/auth/register', payload).then((r) => r.data.data),
  login: (payload) => api.post('/auth/login', payload).then((r) => r.data.data),
  logout: () => api.post('/auth/logout').then((r) => r.data),
  me: () => api.get('/auth/me').then((r) => r.data.data),
};

export const orgService = {
  getCurrent: () => api.get('/organizations/current').then((r) => r.data.data),
  updateCurrent: (payload) => api.patch('/organizations/current', payload).then((r) => r.data.data),
  listMembers: () => api.get('/organizations/members').then((r) => r.data.data),
  inviteMember: (payload) => api.post('/organizations/members', payload).then((r) => r.data.data),
  changeRole: (memberId, role) =>
    api.patch(`/organizations/members/${memberId}`, { role }).then((r) => r.data.data),
  removeMember: (memberId) => api.delete(`/organizations/members/${memberId}`).then((r) => r.data),
};

export const integrationService = {
  list: (params) => api.get('/integrations', { params }).then((r) => r.data.data),
  getById: (id) => api.get(`/integrations/${id}`).then((r) => r.data.data),
  create: (payload) => api.post('/integrations', payload).then((r) => r.data.data),
  update: (id, payload) => api.patch(`/integrations/${id}`, payload).then((r) => r.data.data),
  remove: (id) => api.delete(`/integrations/${id}`).then((r) => r.data),
  rotateSecret: (id) => api.post(`/integrations/${id}/rotate-secret`).then((r) => r.data.data),
  testPing: (id) => api.post(`/integrations/${id}/test`).then((r) => r.data.data),
  resetCircuit: (id) => api.post(`/integrations/${id}/reset-circuit`).then((r) => r.data.data),
};

export const eventService = {
  list: (params) => api.get('/events', { params }).then((r) => r.data),
  getById: (id) => api.get(`/events/${id}`).then((r) => r.data.data),
};

export const deliveryService = {
  list: (params) => api.get('/deliveries', { params }).then((r) => r.data),
  getById: (id) => api.get(`/deliveries/${id}`).then((r) => r.data.data),
  replay: (id) => api.post(`/deliveries/${id}/replay`).then((r) => r.data.data),
};

export const analyticsService = {
  overview: () => api.get('/analytics/overview').then((r) => r.data.data),
  trends: (params) => api.get('/analytics/trends', { params }).then((r) => r.data.data),
};

export const aiService = {
  analyzeDelivery: (deliveryId, question) =>
    api
      .post(`/ai/analyze/${deliveryId}`, question ? { question } : {}, { timeout: 70000 })
      .then((r) => r.data.data),
  ask: (payload) => api.post('/ai/ask', payload, { timeout: 70000 }).then((r) => r.data.data),
};

export const auditService = {
  list: (params) => api.get('/audit-logs', { params }).then((r) => r.data),
};

