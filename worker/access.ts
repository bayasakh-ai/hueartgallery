import { createRemoteJWKSet, jwtVerify } from 'jose';
import type { Env } from './env';

/*
  Cloudflare Access sits in front of /assistant and /api/assistant and only
  lets in the staff emails on its list. As a second lock, every request is
  also checked here: Access adds a signed token (Cf-Access-Jwt-Assertion),
  and we verify its signature with the team's public keys, that it was made
  for this application (AUD), and that it hasn't expired.
*/

const keySets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

export class AccessError extends Error {}

export function isLocal(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1';
}

/** The signed-in staff member's email, or an AccessError. */
export async function staffEmail(request: Request, env: Env): Promise<string> {
  const url = new URL(request.url);
  if (isLocal(url) && env.DEV_ACCESS_EMAIL) return env.DEV_ACCESS_EMAIL;

  const team = (env.ACCESS_TEAM_DOMAIN ?? '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (!team || !env.ACCESS_AUD) {
    // Fail closed: without Access settings nobody gets in.
    throw new AccessError('Cloudflare Access is not set up yet (ACCESS_TEAM_DOMAIN / ACCESS_AUD). See SETUP.md.');
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!token) throw new AccessError('Not signed in through Cloudflare Access.');

  let keys = keySets.get(team);
  if (!keys) {
    keys = createRemoteJWKSet(new URL(`https://${team}/cdn-cgi/access/certs`));
    keySets.set(team, keys);
  }
  try {
    const { payload } = await jwtVerify(token, keys, { issuer: `https://${team}`, audience: env.ACCESS_AUD });
    const email = typeof payload.email === 'string' ? payload.email : '';
    if (!email) throw new AccessError('The Access token has no email.');
    return email.toLowerCase();
  } catch (err) {
    if (err instanceof AccessError) throw err;
    throw new AccessError('The Cloudflare Access token is not valid.');
  }
}
