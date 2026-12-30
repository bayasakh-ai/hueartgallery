import type { Env } from './env';
import { UserFacingError } from './claude';

/*
  Admin panel (Decap CMS) logins are handled by DecapBridge. To let the
  admin ask the Worker for things (the visit statistics), the admin sends
  its DecapBridge login token, and we ask DecapBridge who it belongs to,
  exactly as Decap does: GET <identity_url>/user. Only a login that
  DecapBridge confirms gets an answer. The token is sent nowhere else.

  A confirmed token is remembered for 5 minutes (per Worker instance), so
  opening the panel again doesn't ask DecapBridge every time.
*/

const confirmed = new Map<string, { email: string; until: number }>();
const REMEMBER_MS = 5 * 60_000;

export async function adminEmail(request: Request, env: Env): Promise<string> {
  const identity = (env.DECAPBRIDGE_IDENTITY_URL ?? '').replace(/\/+$/, '');
  if (!identity) throw new UserFacingError('DECAPBRIDGE_IDENTITY_URL is not set.', 503);
  const token = (request.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '').trim();
  if (!token || token.length > 4096) throw new UserFacingError('Not logged in to the admin.', 401);

  const now = Date.now();
  const known = confirmed.get(token);
  if (known && known.until > now) return known.email;

  let res: Response;
  try {
    res = await fetch(`${identity}/user`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
    });
  } catch {
    throw new UserFacingError("Couldn't reach DecapBridge to check the admin login. Try again.", 502);
  }
  if (res.status === 401 || res.status === 403) {
    throw new UserFacingError('The admin login has expired. Reload the admin page and try again.', 401);
  }
  if (!res.ok) {
    console.error(`DecapBridge /user -> ${res.status} ${(await res.text().catch(() => '')).slice(0, 300)}`);
    throw new UserFacingError(`DecapBridge couldn't confirm the admin login (${res.status}).`, 502);
  }
  const user = (await res.json().catch(() => ({}))) as { email?: unknown };
  const email = typeof user.email === 'string' ? user.email.toLowerCase() : '';
  if (!email) throw new UserFacingError("DecapBridge didn't return the admin's email.", 502);

  // Forget expired entries now and then, so the map stays small.
  if (confirmed.size > 200) for (const [k, v] of confirmed) if (v.until <= now) confirmed.delete(k);
  confirmed.set(token, { email, until: now + REMEMBER_MS });
  return email;
}

/**
  The email of an admin who may use certificates. They hold buyers' names, so
  a confirmed admin login is not enough: the email must also be on the
  gallery's own list (secret CERTIFICATE_STAFF). No list, no access.
*/
export async function certificateAdmin(request: Request, env: Env): Promise<string> {
  const email = await adminEmail(request, env);
  const staff = (env.CERTIFICATE_STAFF ?? '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  if (!staff.length) {
    throw new UserFacingError('Сертификатын ажилтнуудын жагсаалтыг (CERTIFICATE_STAFF) Cloudflare дээр тохируулаагүй байна. / The certificate staff list (CERTIFICATE_STAFF) is not set in Cloudflare yet. See SETUP.md.', 503);
  }
  if (!staff.includes(email)) {
    throw new UserFacingError(`${email}: сертификатын жагсаалтад байхгүй байна. / This email is not on the certificate staff list.`, 403);
  }
  return email;
}
