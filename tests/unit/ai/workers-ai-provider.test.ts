// WorkersAiGenerativeProvider envelope contract: the binding's reply must
// reach the parsers unwrapped whichever envelope the model answers in.
import { expect, test } from "vitest";
import {
  buildChoicePrompt,
  choiceLabelsJsonSchema,
  parseChoiceLabels,
  WorkersAiGenerativeProvider,
} from "@yuragoo/ai";

const request = {
  kind: "choices" as const,
  prompt: buildChoicePrompt("最後のプリンを争う", 2),
  jsonSchema: choiceLabelsJsonSchema(2),
  count: 2,
};

const replying = (reply: unknown) => {
  const calls: { model: string; input: Record<string, unknown> }[] = [];
  const provider = new WorkersAiGenerativeProvider({
    run: async (model, input) => {
      calls.push({ model, input });
      return reply;
    },
  });
  return { provider, calls };
};

test("chat-completion replies unwrap to the message content", async () => {
  const content = JSON.stringify({ choices: ["案A", "案B"] });
  const { provider } = replying({
    object: "chat.completion",
    choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content } }],
  });
  const raw = await provider.generate(request);
  expect(raw).toBe(content);
  expect(parseChoiceLabels(raw, 2)).toEqual(["案A", "案B"]);
});

test("{response} wraps and bare payloads still pass through", async () => {
  const payload = { choices: ["案A", "案B"] };
  expect(await replying({ response: payload }).provider.generate(request)).toEqual(payload);
  expect(await replying(payload).provider.generate(request)).toEqual(payload);
});

test("the call disables thinking and never names the retired model", async () => {
  const { provider, calls } = replying({ response: {} });
  await provider.generate(request);
  expect(calls).toHaveLength(1);
  expect(calls[0]?.model).not.toContain("qwen3-30b-a3b-fp8");
  expect(calls[0]?.input.chat_template_kwargs).toEqual({ enable_thinking: false });
  expect(request.prompt).not.toContain("/no_think");
});
