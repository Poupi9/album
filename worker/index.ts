import { Hono } from 'hono';
import { albums } from './albums.ts';
import { auth } from './auth.ts';
import { type App, errorResponse } from './http.ts';

const app = new Hono<App>();

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api/auth', auth);
app.route('/api/albums', albums);

app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Introuvable.' } }, 404));
app.onError(errorResponse);

export default {
  fetch: app.fetch,
} satisfies ExportedHandler<App['Bindings']>;
