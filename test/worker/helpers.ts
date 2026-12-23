import { exports } from 'cloudflare:workers';

export interface Reply<T = any> {
  status: number;
  body: T;
  headers: Headers;
}

/** Un navigateur minimal : garde le cookie de session entre les requêtes. */
export class Client {
  cookie = '';
  id = '';

  async send(method: string, path: string, body?: unknown): Promise<Reply> {
    const headers = new Headers();
    if (this.cookie) headers.set('cookie', this.cookie);
    let payload: BodyInit | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers.set('content-type', 'application/json');
      payload = JSON.stringify(body);
    }
    const res = await exports.default.fetch(
      new Request(`http://album.test${path}`, { method, headers, body: payload }),
    );
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0]!;
    const isJson = res.headers.get('content-type')?.includes('application/json');
    return {
      status: res.status,
      body: isJson ? await res.json() : await res.arrayBuffer(),
      headers: res.headers,
    };
  }

  get = (path: string) => this.send('GET', path);
  post = (path: string, body: unknown = {}) => this.send('POST', path, body);
  put = (path: string, body: unknown) => this.send('PUT', path, body);
  patch = (path: string, body: unknown) => this.send('PATCH', path, body);
  del = (path: string) => this.send('DELETE', path);
}

export const PASSWORD = 'un-bon-mot-de-passe';

export async function signUp(name: string): Promise<Client> {
  const client = new Client();
  const res = await client.post('/api/auth/signup', {
    email: `${name.toLowerCase()}@exemple.fr`,
    name,
    password: PASSWORD,
  });
  if (res.status !== 201) throw new Error(`inscription impossible : ${JSON.stringify(res.body)}`);
  client.id = res.body.user.id;
  return client;
}

export const ALBUM_PASSWORD = 'marmotte';

export async function createAlbum(creator: Client): Promise<{ id: string; inviteCode: string }> {
  const res = await creator.post('/api/albums', {
    title: 'Dolomites',
    startDate: '2026-07-12',
    endDate: '2026-07-20',
    theme: 'montagne',
    password: ALBUM_PASSWORD,
  });
  if (res.status !== 201) throw new Error(`album impossible : ${JSON.stringify(res.body)}`);
  return res.body.album;
}

export const joinAlbum = (client: Client, album: { inviteCode: string }) =>
  client.post('/api/albums/join', { code: album.inviteCode, password: ALBUM_PASSWORD });
