import Anthropic from '@anthropic-ai/sdk';
import type { Env } from './env';
import { outputSchema } from './claude';

/*
  GET /api/assistant/diagnose (behind Cloudflare Access like the rest):
  checks, step by step, whether this Worker can reach the Claude API, so a
  "Couldn't reach Claude" error can be traced. Never returns the key itself.
*/

interface Step {
  step: string;
  ok: boolean;
  ms: number;
  detail: string;
}

async function timed(step: string, fn: () => Promise<string>): Promise<Step> {
  const start = Date.now();
  try {
    return { step, ok: true, ms: Date.now() - start, detail: await fn() };
  } catch (err) {
    const e = err as Error & { status?: number; cause?: unknown };
    const cause = e?.cause instanceof Error ? ` (cause: ${e.cause.message})` : '';
    return { step, ok: false, ms: Date.now() - start, detail: `${e?.constructor?.name ?? 'Error'}${e?.status ? ` ${e.status}` : ''}: ${e?.message ?? String(err)}${cause}` };
  }
}

export async function diagnose(env: Env): Promise<Response> {
  const key = (env.ANTHROPIC_API_KEY ?? '').trim();
  const steps: Step[] = [];

  steps.push({
    step: '1. API key format',
    ok: key.startsWith('sk-ant-') && /^[\x21-\x7e]+$/.test(key),
    ms: 0,
    detail: key ? `starts with "${key.slice(0, 7)}", ${key.length} characters, ${/^[\x21-\x7e]+$/.test(key) ? 'no odd characters' : 'contains spaces or unusual characters'}` : 'ANTHROPIC_API_KEY is not set',
  });

  steps.push(
    await timed('2. Plain request to api.anthropic.com (list models)', async () => {
      const res = await fetch('https://api.anthropic.com/v1/models?limit=1', {
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01' },
      });
      const text = await res.text();
      return `HTTP ${res.status}: ${text.slice(0, 200)}`;
    }),
  );

  const client = new Anthropic({ apiKey: key, maxRetries: 0 });
  steps.push(
    await timed(`3. Tiny Claude call (${env.CLAUDE_MODEL}, no photos)`, async () => {
      const msg = await client.messages.create({
        model: env.CLAUDE_MODEL,
        max_tokens: 200,
        messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
      });
      const text = msg.content.find((b) => b.type === 'text');
      return `stop_reason ${msg.stop_reason}, model ${msg.model}, text: ${text && text.type === 'text' ? text.text.slice(0, 40) : '(none)'}`;
    }),
  );
  steps.push(
    await timed('4. Same, streamed, with the fallback and JSON output settings used by "Prepare"', async () => {
      const msg = await client.beta.messages
        .stream({
          model: env.CLAUDE_MODEL,
          max_tokens: 200,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: {
            effort: 'low',
            format: { type: 'json_schema', schema: { type: 'object', additionalProperties: false, required: ['ok'], properties: { ok: { type: 'boolean' } } } },
          },
          messages: [{ role: 'user', content: 'Return ok: true.' }],
        })
        .finalMessage();
      const text = msg.content.find((b) => b.type === 'text');
      return `stop_reason ${msg.stop_reason}, text: ${text && text.type === 'text' ? text.text.slice(0, 40) : '(none)'}`;
    }),
  );

  steps.push(
    await timed('5. Same, with the real answer format of a new painting', async () => {
      const msg = await client.beta.messages
        .stream({
          model: env.CLAUDE_MODEL,
          max_tokens: 4000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          output_config: { effort: 'low', format: { type: 'json_schema', schema: outputSchema('painting') } },
          messages: [{ role: 'user', content: 'Test only: fill every field as empty and set status to "needs_info".' }],
        })
        .finalMessage();
      return `stop_reason ${msg.stop_reason}`;
    }),
  );

  const lines = steps.map((s) => `${s.ok ? 'OK  ' : 'FAIL'}  ${s.step}  [${s.ms} ms]\n      ${s.detail}`);
  return new Response(`Hue Assistant: Claude connection check\n\n${lines.join('\n\n')}\n`, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
