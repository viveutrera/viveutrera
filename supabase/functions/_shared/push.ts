import { createClient } from 'npm:@supabase/supabase-js@2.108.2';
import { timingSafeEqual } from 'node:crypto';

export class RequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export function env(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error('Missing configuration: ' + name);
  return value;
}

export function database() {
  return createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

export async function assertAdmin(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new RequestError(401, 'Falta la sesión administrativa.');
  const client = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const result = await client.rpc('is_admin');
  if (result.error || result.data !== true) throw new RequestError(403, 'Se requiere una cuenta de administración.');
}

export function fromAutomation(request: Request) {
  const secret = Deno.env.get('PUSH_AUTOMATION_SECRET');
  const provided = request.headers.get('x-push-secret');
  if (!secret || secret.length < 32 || !provided) return false;
  const encoder = new TextEncoder();
  const expected = encoder.encode(secret);
  const actual = encoder.encode(provided);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function quota(db: ReturnType<typeof database>, bucket: string, limit: number, minutes: number) {
  const { data, error } = await db.rpc('take_push_quota', { p_bucket: bucket, p_limit: limit, p_minutes: minutes });
  if (error) throw error;
  if (!data) throw new RequestError(429, 'Se ha alcanzado el límite temporal de solicitudes.');
}

type JsonObject = Record<string, unknown>;

export function object(value: unknown): JsonObject {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400, 'Se esperaba un objeto JSON.');
  return value as JsonObject;
}

function hasControlCharacters(value: string) {
  return Array.from(value).some((char) => {
    const code = char.charCodeAt(0);
    return code < 9 || (code >= 14 && code < 32) || code === 127;
  });
}

export function field(value: unknown, limit: number, name: string, required = false) {
  if (!required && (value === undefined || value === null || value === '')) return null;
  if (typeof value !== 'string' || value.length > limit || (!value.trim() && required) || hasControlCharacters(value)) {
    throw new RequestError(400, 'Campo inválido: ' + name);
  }
  return value.trim() || null;
}

export function uuid(input: unknown) {
  if (typeof input !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(input)) {
    throw new RequestError(400, 'Identificador inválido.');
  }
  return input;
}

export function pushEndpoint(input: unknown) {
  if (typeof input !== 'string' || input.length > 2048 || !/^https:\/\/[a-z0-9.-]+\//.test(input) || /[\s\\#]/.test(input)) {
    throw new RequestError(400, 'Endpoint Web Push inválido.');
  }
  let url: URL;
  try { url = new URL(input); }
  catch { throw new RequestError(400, 'Endpoint Web Push inválido.'); }
  const isApple = url.hostname === 'web.push.apple.com';
  const isWindows = /^[a-z0-9-]+\.notify\.windows\.com$/.test(url.hostname);
  const segments = '[A-Za-z0-9_=-]+';
  const allowed = (
    (url.hostname === 'fcm.googleapis.com' && /^\/fcm\/send\/[a-z0-9_:=%-]+$/i.test(url.pathname)) ||
    (url.hostname === 'updates.push.services.mozilla.com' && new RegExp('^/w?push/v[12]/' + segments + '$').test(url.pathname)) ||
    (isApple && new RegExp('^/' + segments + '$').test(url.pathname)) ||
    (isWindows && url.pathname === '/w/' && /^\?token=[a-z0-9%_+/=-]+$/i.test(url.search))
  );
  if (!allowed || url.username || url.password || url.port || (url.search && !isWindows)) {
    throw new RequestError(400, 'Proveedor Web Push no compatible.');
  }
  return url.href;
}

export function base64Key(input: unknown, bytes: number) {
  const length = Math.ceil(bytes * 8 / 6);
  if (typeof input !== 'string' || input.length !== length || !/^[a-zA-Z0-9_-]+$/.test(input)) {
    throw new RequestError(400, 'Clave Web Push inválida.');
  }
  const binary = atob(input.replace(/-/g, '+').replace(/_/g, '/'));
  const canonical = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  if (binary.length !== bytes || canonical !== input) throw new RequestError(400, 'Clave Web Push inválida.');
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

export async function digest(value: string) {
  const buffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function appPath(value: unknown, kind: 'destination' | 'asset') {
  const path = field(value, 360, kind);
  if (!path) return null;
  const pathPart = path.split(/[?#]/, 1)[0];
  const destination = /^\/(?:$|(?:preview|colaboradores|donativos|tours|rutas|guia|blog)(?:\/|$))/;
  const asset = /^\/(?:brand|media|images)\//;
  if (!/^\/(?!\/)/.test(path) || /[\\\s]/.test(path) || !/^\/[a-zA-Z0-9_.~/-]*$/.test(pathPart) ||
      /(?:^|\/)\.{1,2}(?:\/|$)/.test(pathPart) || !(kind === 'asset' ? asset : destination).test(pathPart)) {
    throw new RequestError(400, kind === 'asset' ? 'Usa una ruta de imagen de la PWA.' : 'Usa una ruta pública de la PWA.');
  }
  return path;
}

export function notification(input: JsonObject) {
  const actions = input.actions ?? [];
  if (!Array.isArray(actions) || actions.length > 2) throw new RequestError(400, 'Se admiten hasta dos acciones.');
  const payload = {
    title: field(input.title, 100, 'título', true)!,
    body: field(input.body, 320, 'mensaje', true)!,
    url: appPath(input.url, 'destination'),
    image: appPath(input.image, 'asset'),
    icon: appPath(input.icon, 'asset'),
    actions: actions.map((value, index) => {
      const action = object(value);
      return {
        action: 'open-' + index,
        title: field(action.title, 32, 'título de la acción', true)!,
        url: appPath(action.url, 'destination')
      };
    })
  };
  if (new TextEncoder().encode(JSON.stringify(payload)).length > 2800) {
    throw new RequestError(400, 'La notificación supera el tamaño permitido.');
  }
  return payload;
}

export function serve(handler: (request: Request, body: JsonObject) => Promise<unknown>) {
  Deno.serve(async (request) => {
    const origin = request.headers.get('origin');
    const allowed = (Deno.env.get('PUSH_ALLOWED_ORIGINS') ?? '').split(',').map((item) => item.trim());
    const headers: Record<string, string> = { 'Cache-Control': 'no-store', Vary: 'Origin' };
    if (origin && allowed.includes(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'authorization, apikey, x-client-info, content-type';
    }
    try {
      if (origin && !allowed.includes(origin)) throw new RequestError(403, 'Origen no autorizado.');
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      if (request.method !== 'POST') throw new RequestError(405, 'Usa POST.');
      const reader = request.body?.getReader();
      if (!reader) throw new RequestError(400, 'Falta el cuerpo de la solicitud.');
      const decoder = new TextDecoder();
      let size = 0;
      let raw = '';
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 8192) {
          await reader.cancel();
          throw new RequestError(413, 'Solicitud demasiado grande.');
        }
        raw += decoder.decode(value, { stream: true });
      }
      let parsed: unknown;
      try { parsed = JSON.parse(raw + decoder.decode()); }
      catch { throw new RequestError(400, 'JSON inválido.'); }
      return Response.json(await handler(request, object(parsed)), { headers });
    } catch (error) {
      if (error instanceof RequestError) return Response.json({ error: error.message }, { status: error.status, headers });
      console.error('Error interno procesando Web Push.');
      return Response.json({ error: 'Error interno procesando Web Push.' }, { status: 500, headers });
    }
  });
}
