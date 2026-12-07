import { R2Repository } from './repositories/r2Repository.js';
import { buildCorsHeaders, errorResponse, jsonResponse } from './utils/response.js';
import { Errors } from './utils/errors.js';

import { ensureDefaultUser, handleAuth } from './modules/auth/index.js';
import { handleBootstrap } from './modules/bootstrap/index.js';
import { handleDashboard } from './modules/dashboard/index.js';
import { handleProperties } from './modules/properties/index.js';
import { handleClients } from './modules/clients/index.js';
import { handleInterested } from './modules/interested/index.js';
import { handleOperations } from './modules/operations/index.js';
import { handleVisits } from './modules/visits/index.js';
import { handleTasks } from './modules/tasks/index.js';
import { handleFinances } from './modules/finances/index.js';
import { handleDocuments } from './modules/documents/index.js';
import { handleReports } from './modules/reports/index.js';
import { handleUsers } from './modules/users/index.js';
import { handleSettings } from './modules/settings/index.js';

export default {
  async fetch(request, env, execCtx) {
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
      if (!env.INMO_BUCKET) {
        throw new Error('Binding R2 INMO_BUCKET no configurado');
      }

      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, '') || '/';
      const method = request.method.toUpperCase();
      const repo = new R2Repository(env.INMO_BUCKET);

      if (path === '/api/health' && method === 'GET') {
        return jsonResponse({ status: 'ok', service: 'inmobiliaria-api' }, 200, corsHeaders);
      }

      const defaultUser = await ensureDefaultUser(repo);
      const auth = { user: defaultUser, session: null };
      const ctx = { request, url, env, repo, path, method, corsHeaders, auth, execCtx };

      if (path.startsWith('/api/auth/')) {
        return await handleAuth(ctx);
      }

      if (path === '/api/bootstrap' && method === 'GET') return await handleBootstrap(ctx);
      if (path === '/api/dashboard') return await handleDashboard(ctx);
      if (path === '/api/properties' || path.startsWith('/api/properties/')) return await handleProperties(ctx);
      if (path === '/api/clients' || path.startsWith('/api/clients/')) return await handleClients(ctx);
      if (path === '/api/interested' || path.startsWith('/api/interested/')) return await handleInterested(ctx);
      if (path === '/api/operations' || path.startsWith('/api/operations/')) return await handleOperations(ctx);
      if (path === '/api/visits' || path.startsWith('/api/visits/')) return await handleVisits(ctx);
      if (path === '/api/tasks' || path.startsWith('/api/tasks/')) return await handleTasks(ctx);
      if (path === '/api/finances' || path.startsWith('/api/finances/')) return await handleFinances(ctx);
      if (path === '/api/documents' || path.startsWith('/api/documents/')) return await handleDocuments(ctx);
      if (path === '/api/reports') return await handleReports(ctx);
      if (path === '/api/users' || path.startsWith('/api/users/')) return await handleUsers(ctx);
      if (path === '/api/settings' || path.startsWith('/api/settings/')) return await handleSettings(ctx);

      throw Errors.notFound(`Endpoint no encontrado: ${method} ${path}`);
    } catch (err) {
      return errorResponse(err, corsHeaders);
    }
  },
};

