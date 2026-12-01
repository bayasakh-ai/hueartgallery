import type { Env } from './env';
import { UserFacingError } from './claude';

/*
  GitHub REST calls with the fine-grained token (this repository only,
  Contents + Pull requests). Everything goes into ONE new branch named
  "assistant/..." and a pull request into GITHUB_BASE; nothing is ever
  written to an existing branch.
*/

const API = 'https://api.github.com';

export interface NewFile {
  path: string;
  /** Text (utf-8) or base64 bytes. */
  content: string;
  encoding: 'utf-8' | 'base64';
}

export class GitHub {
  constructor(private env: Env) {
    if (!env.GITHUB_TOKEN) throw new UserFacingError('GITHUB_TOKEN is not set. See SETUP.md.', 503);
  }

  private async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${API}/repos/${this.env.GITHUB_REPO}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${(this.env.GITHUB_TOKEN ?? '').trim()}`,
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'hue-assistant',
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404 && method === 'GET') return null as T;
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      console.error(`GitHub ${method} ${path} -> ${res.status} ${detail.slice(0, 500)}`);
      if (res.status === 401 || res.status === 403) {
        throw new UserFacingError('GitHub refused the request: check GITHUB_TOKEN and its permissions (SETUP.md).', 502);
      }
      throw new UserFacingError(`GitHub error (${res.status}). Nothing was published; try again.`, 502);
    }
    return (await res.json()) as T;
  }

  /** A JSON file on the base branch, or null. */
  async readJson(path: string): Promise<Record<string, unknown> | null> {
    const file = await this.call<{ content: string; encoding: string } | null>(
      'GET',
      `/contents/${encodePath(path)}?ref=${encodeURIComponent(this.env.GITHUB_BASE)}`,
    );
    if (!file) return null;
    const bytes = Uint8Array.from(atob(file.content.replace(/\n/g, '')), (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  }

  /** File names in a folder of the base branch. */
  async listNames(folder: string): Promise<Set<string>> {
    const items = await this.call<{ name: string }[] | null>(
      'GET',
      `/contents/${encodePath(folder)}?ref=${encodeURIComponent(this.env.GITHUB_BASE)}`,
    );
    return new Set((items ?? []).map((i) => i.name));
  }

  /** One commit with all files on a new branch, then a pull request. */
  async openPullRequest(opts: {
    branch: string;
    files: NewFile[];
    commitMessage: string;
    title: string;
    body: string;
  }): Promise<{ number: number; url: string }> {
    // The only branches this code ever creates; never the base branch.
    if (!/^assistant\/[a-z0-9][a-z0-9-/]*$/.test(opts.branch) || opts.branch === this.env.GITHUB_BASE) {
      throw new Error(`Refusing to write to branch "${opts.branch}"`);
    }
    const base = await this.call<{ object: { sha: string } }>('GET', `/git/ref/heads/${encodeURIComponent(this.env.GITHUB_BASE)}`);
    if (!base) throw new UserFacingError(`Branch ${this.env.GITHUB_BASE} not found on GitHub.`, 502);
    const baseCommit = await this.call<{ tree: { sha: string } }>('GET', `/git/commits/${base.object.sha}`);

    const tree = [];
    for (const file of opts.files) {
      const blob = await this.call<{ sha: string }>('POST', '/git/blobs', { content: file.content, encoding: file.encoding });
      tree.push({ path: file.path, mode: '100644', type: 'blob', sha: blob.sha });
    }
    const newTree = await this.call<{ sha: string }>('POST', '/git/trees', { base_tree: baseCommit.tree.sha, tree });
    const commit = await this.call<{ sha: string }>('POST', '/git/commits', {
      message: opts.commitMessage,
      tree: newTree.sha,
      parents: [base.object.sha],
    });
    await this.call('POST', '/git/refs', { ref: `refs/heads/${opts.branch}`, sha: commit.sha });
    const pr = await this.call<{ number: number; html_url: string }>('POST', '/pulls', {
      title: opts.title,
      head: opts.branch,
      base: this.env.GITHUB_BASE,
      body: opts.body,
      maintainer_can_modify: true,
    });
    return { number: pr.number, url: pr.html_url };
  }
}

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}
