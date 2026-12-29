// Clef decision upstream: Cloudflare's decision model behind the Workers AI
// binding. Clef speaks the same System One request/response shape as Jev, so
// this presents it as the fetch the decision runner already drives — the
// reserve/send-boundary/retry/deadline rules stay in one place.
import type { WorkersAiRun } from "./workers-ai-provider";

export const CLEF_MODEL = "clef-2";
const CLEF_MODEL_ID = `@cf/cloudflare/${CLEF_MODEL}`;

// Binding failures arrive as thrown errors, not statuses. Two of them can
// never succeed on a retry and must be tellable apart in the ops log:
// 410 = the model was retired (5028), 402 = the account's daily free
// allocation is spent (4006). Everything else is a retriable 503.
const statusOf = (error: unknown): number => {
  const text = error instanceof Error ? error.message : String(error);
  if (/\b5028\b|deprecated/i.test(text)) return 410;
  if (/\b4006\b|daily free allocation/i.test(text)) return 402;
  return 503;
};

// The binding takes no AbortSignal, so the caller's deadline is raced.
const aborted = (signal: AbortSignal): Promise<never> =>
  new Promise((_resolve, reject) => {
    const stop = (): void => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });

export const clefUpstreamFetch =
  (ai: WorkersAiRun) =>
  async (_url: string, init?: RequestInit): Promise<Response> => {
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    const call = ai.run(CLEF_MODEL_ID, { ...body, model: CLEF_MODEL }).then(
      (result) => Response.json(result),
      (error: unknown) => new Response(null, { status: statusOf(error) }),
    );
    return init?.signal ? Promise.race([call, aborted(init.signal)]) : call;
  };
