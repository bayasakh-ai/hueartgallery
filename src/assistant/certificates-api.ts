/*
  The certificates screen is used in two places, each with its own login:
    /admin/certificates/                 the admin's login (DecapBridge), sent along as a token
    /assistant/?view=certificates        Cloudflare Access (a cookie)
*/

const inAdmin = window.location.pathname.startsWith('/admin/');

const LOGIN =
  'Админы нэвтрэлт алга эсвэл хугацаа нь дууссан. Админыг өөр цонхонд нээж нэвтрээд, энд дахин оролдоно уу. / You are not logged in to the admin, or the login has expired. Open the admin in another tab, log in, then try again here.';

/** The admin's login, as Decap CMS keeps it in the browser (also used by public/admin/stats.js). */
export function adminToken(): string | null {
  try {
    const token = JSON.parse(localStorage.getItem('gotrue.user') ?? 'null')?.token;
    if (typeof token?.access_token !== 'string' || (token.expires_at && token.expires_at < Date.now())) return null;
    return token.access_token;
  } catch {
    return null;
  }
}

export async function certificatesApi<R>(path: string, body?: unknown): Promise<R> {
  const headers: Record<string, string> = body ? { 'Content-Type': 'application/json' } : {};
  if (inAdmin) {
    const token = adminToken();
    if (!token) throw new Error(LOGIN);
    headers.Authorization = `Bearer ${token}`;
  }
  let res: Response;
  try {
    res = await fetch(`${inAdmin ? '/api/v1' : '/api/assistant'}/certificates${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: 'same-origin',
    });
  } catch {
    throw new Error('Интернэт холболтоо шалгана уу. / Check your internet connection.');
  }
  const data = await res.json().catch(() => ({}));
  if (inAdmin && res.status === 401) throw new Error(LOGIN);
  if (!res.ok) throw new Error((data as { error?: string }).error || `Error ${res.status}`);
  return data as R;
}
