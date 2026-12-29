// clefUpstreamFetch: Clef behind the Workers AI binding must look like the
// HTTP upstream the decision runner already understands.
import { expect, test } from "bun:test";
import { clefUpstreamFetch } from "@yuragoo/ai";
import {
  createDecisionEnvelope,
  parseDecisionState,
  parseJevDecisionResponse,
} from "@yuragoo/protocol";

const envelope = createDecisionEnvelope(
  parseDecisionState({
    revision: 1,
    scenario: "夜のおやつ会議",
    persona: "素直な生きもの",
    activeContext: ["プリンがいい"],
    choices: [
      { id: "c0", label: "プリン" },
      { id: "c1", label: "ドーナツ" },
    ],
  }),
  0,
);
const init = { method: "POST", body: JSON.stringify(envelope.body) };
const failing = (message: string) =>
  clefUpstreamFetch({ run: () => Promise.reject(new Error(message)) })("", init);

test("runs clef-2 with the same questions and yields a contract-valid result", async () => {
  const calls: [string, Record<string, unknown>][] = [];
  const fetchClef = clefUpstreamFetch({
    run: async (model, input) => {
      calls.push([model, input]);
      return {
        model: "clef-2",
        answers: {
          attraction: {
            type: "choice",
            choice: "c0",
            confidence: 0.6,
            probabilities: { c0: 0.8, c1: 0.2 },
          },
        },
        usage: { input_tokens: 500, output_tokens: 0 },
      };
    },
  });
  const res = await fetchClef("ignored", init);
  const result = parseJevDecisionResponse(await res.json(), envelope);
  expect(result.model).toBe("clef-2");
  expect(String(result.selectedChoiceId)).toBe("c0");
  expect(calls).toEqual([["@cf/cloudflare/clef-2", { ...envelope.body, model: "clef-2" }]]);
});

test("binding errors map to statuses the retry policy and ops log can tell apart", async () => {
  expect((await failing("5028: Model has been deprecated")).status).toBe(410);
  const spent = "4006: you have used up your daily free allocation of 10,000 neurons";
  expect((await failing(spent)).status).toBe(402);
  expect((await failing("3040: Capacity temporarily exceeded")).status).toBe(503);
});

test("the caller's deadline wins over a hung binding call", async () => {
  const controller = new AbortController();
  const hung = clefUpstreamFetch({ run: () => new Promise(() => {}) });
  const pending = hung("", { ...init, signal: controller.signal });
  controller.abort(new DOMException("deadline", "TimeoutError"));
  await expect(pending).rejects.toThrow("deadline");
});
