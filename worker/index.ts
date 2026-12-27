import { Hono } from 'hono';
import { albums } from './albums.ts';
import { auth, requireUser } from './auth.ts';
import { comments, dayComments, groupComments, photoFeedback } from './feedback.ts';
import { type App, errorResponse } from './http.ts';
import { invitations } from './invitations.ts';
import { albumPhotos, images, photos } from './photos.ts';
import { purge } from './purge.ts';

const app = new Hono<App>();

app.get('/api/health', (c) => c.json({ ok: true }));
app.route('/api/auth', auth);
app.route('/api/invitations', invitations);
app.route('/img', images);

app.use('/api/albums/*', requireUser);
app.use('/api/photos/*', requireUser);
app.use('/api/comments/*', requireUser);
app.route('/api/albums/:albumId/photos', albumPhotos);
app.route('/api/albums/:albumId/day-comments', dayComments);
app.route('/api/albums/:albumId/photo-comments', groupComments);
app.route('/api/albums', albums);
app.route('/api/photos', photos);
app.route('/api/photos', photoFeedback);
app.route('/api/comments', comments);

app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Introuvable.' } }, 404));
app.onError(errorResponse);

export default {
  fetch: app.fetch,
  scheduled: (controller, env) => purge(env, controller.scheduledTime),
} satisfies ExportedHandler<App['Bindings']>;
