/** Settings and secrets of the Worker (see wrangler.jsonc and SETUP.md). */
export interface Env {
  /** The built site (dist/). */
  ASSETS: Fetcher;

  // Secrets: `npx wrangler secret put NAME`, never in the repo.
  ANTHROPIC_API_KEY?: string;
  GITHUB_TOKEN?: string;

  // Plain settings (wrangler.jsonc "vars").
  /** e.g. "hue-gallery.cloudflareaccess.com" */
  ACCESS_TEAM_DOMAIN?: string;
  /** The Access application's "Application Audience (AUD) Tag". */
  ACCESS_AUD?: string;
  /** "owner/repo" */
  GITHUB_REPO: string;
  /** Branch the pull requests go into. */
  GITHUB_BASE: string;
  /** Optional preview address for a PR, with {pr} and {branch}; empty = none. */
  PREVIEW_URL_TEMPLATE?: string;
  CLAUDE_MODEL: string;

  /** Cloudflare rate limiters, one call each per person. */
  PREPARE_LIMIT: RateLimit;
  SUBMIT_LIMIT: RateLimit;
  /** Enquiries: per visitor IP address. */
  ENQUIRY_LIMIT?: RateLimit;

  /** Visit counter: page views from the site; numbers for the admin (worker/stats.ts). */
  STATS?: DurableObjectNamespace<import('./stats').Stats>;
  /** DecapBridge login service of the admin (config.yml identity_url), to check admin logins. */
  DECAPBRIDGE_IDENTITY_URL?: string;
  /** Visit counter: per visitor IP address. */
  VISIT_LIMIT?: RateLimit;

  /** Certificates of authenticity (worker/certificates.ts). */
  CERTIFICATES?: DurableObjectNamespace<import('./certificates').Certificates>;
  /**
    Secret: emails, separated by commas, that may use certificates in the
    admin. Without it nobody can (they hold buyers' names). Kept out of the
    repo, which is public.
  */
  CERTIFICATE_STAFF?: string;
  /** Certificate checks: per visitor IP address. */
  CERTIFICATE_LIMIT?: RateLimit;

  /** Sends enquiry emails (Email Routing "send_email" binding). */
  EMAIL?: SendEmail;
  /**
    Secret: where enquiries go. Must be a verified destination address in
    Email Routing (the gallery Gmail). Kept out of the repo, which is public.
  */
  GALLERY_INBOX?: string;

  /**
    Local testing only (.dev.vars). Ignored unless the request is to
    localhost: skip Access as this email, and/or use recorded Claude and
    GitHub answers instead of the real services.
  */
  DEV_ACCESS_EMAIL?: string;
  DEV_MOCK?: string;
}
