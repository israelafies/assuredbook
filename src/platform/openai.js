// Provider adapter. Every AI call goes through generate(): structured output, timeout, cost record.
import { run, setting, parseJson } from './core.js';

export async function estimateCost(env, model, input, output) {
  const row = (await setting(env, 'wa_model_prices')).split(',').map(s => s.trim().split(':')).find(p => p[0] === model);
  return row ? (input * Number(row[1]) + output * Number(row[2])) / 1e6 : 0;
}

export const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
export const str = { type: 'string' };
export const strList = { type: 'array', items: str };

// Returns the parsed object, or null on any failure. Callers always have a non-AI fallback.
export async function generate(env, task, { system, input, schema, maxTokens = 800, strong = false }) {
  if (!env.OPENAI_API_KEY) return null;
  const model = await setting(env, strong ? 'wa_model_assessment' : 'wa_model_chat');
  let usage = {}, error = null, result = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetch('https://api.openai.com/v1/responses', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(25_000),
        body: JSON.stringify({
          model, instructions: system, input: String(input).slice(0, 12000), store: false,
          reasoning: { effort: 'low' }, max_output_tokens: maxTokens + 1500,
          text: { format: { type: 'json_schema', name: task, strict: true, schema } },
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        error = `HTTP ${res.status} ${data?.error?.code || ''}`.trim();
        if ((res.status === 429 || res.status >= 500) && attempt === 0) { await new Promise(r => setTimeout(r, 800)); continue; }
        break;
      }
      usage = data.usage || {};
      const text = (data.output || []).flatMap(o => o.content || []).find(c => c.type === 'output_text')?.text;
      result = parseJson(text, null);
      error = result ? null : 'No usable output';
      break;
    } catch (err) {
      error = err?.name === 'TimeoutError' ? 'Timeout' : 'Network error';
      break;
    }
  }
  await run(env, 'INSERT INTO wa_ai_usage (task, model, input_tokens, output_tokens, cost_usd, ok, error) VALUES (?,?,?,?,?,?,?)',
    task, model, usage.input_tokens || 0, usage.output_tokens || 0,
    await estimateCost(env, model, usage.input_tokens || 0, usage.output_tokens || 0), result ? 1 : 0, error);
  return result;
}
