import { describe, expect, it, vi } from 'vitest';

// Never reach the real Forge LLMs runtime from tests.
vi.mock('@forge/llm', () => {
  class ForgeLlmError extends Error {}
  return { chat: vi.fn(), ForgeLlmError };
});
vi.mock('@forge/api', () => ({ getAppContext: vi.fn() }));

const { ForgeLlmError } = await import('@forge/llm');
const {
  CLAIM_MODEL_ID,
  CLAIM_MODEL_STEP_UP_ID,
  createForgeLlmClaimModel,
  isDevelopmentEnvironment,
} = await import('../../src/backend/ai/forgeLlmClaimModel');

const request = {
  system: 'SYSTEM',
  user: '{"segments":[]}',
  maxOutputTokens: 1500,
  timeoutMs: 20000,
};
const reply = (content: unknown, finish_reason: unknown = 'stop') => ({
  choices: [{ finish_reason, message: { role: 'assistant', content } }],
  usage: { input_tokens: 10, output_tokens: 5 },
});
class ApiError extends (ForgeLlmError as unknown as typeof Error) {
  constructor(public status: number) {
    super('raw provider message with page text');
  }
}

describe('isDevelopmentEnvironment (D8 gate)', () => {
  it('is true only for the DEVELOPMENT environment and false on any error', () => {
    expect(isDevelopmentEnvironment(() => ({ environmentType: 'DEVELOPMENT' }))).toBe(true);
    expect(isDevelopmentEnvironment(() => ({ environmentType: 'development' }))).toBe(true);
    expect(isDevelopmentEnvironment(() => ({ environmentType: 'STAGING' }))).toBe(false);
    expect(isDevelopmentEnvironment(() => ({ environmentType: 'PRODUCTION' }))).toBe(false);
    expect(
      isDevelopmentEnvironment(() => {
        throw new Error('no runtime');
      }),
    ).toBe(false);
  });
});

describe('createForgeLlmClaimModel', () => {
  it('reports not configured outside development and never calls the model', async () => {
    const chat = vi.fn();
    const model = createForgeLlmClaimModel({ chat, isEnabled: () => false });
    expect(model.configured).toBe(false);
    expect(await model.complete(request)).toEqual({
      state: 'unavailable',
      reason: 'not-configured',
    });
    expect(chat).not.toHaveBeenCalled();
  });

  it('sends one chat request with the Haiku default, a token cap, and no temperature/top_p/tools', async () => {
    const chat = vi.fn().mockResolvedValue(reply('{"claims":[]}'));
    const model = createForgeLlmClaimModel({ chat, isEnabled: () => true });
    expect(model.configured).toBe(true);
    expect(model.label).toMatch(/Forge LLMs, development only/);
    expect(await model.complete(request)).toEqual({
      state: 'completed',
      text: '{"claims":[]}',
      finish: 'stop',
      outputTokens: 5,
    });
    expect(chat).toHaveBeenCalledTimes(1);
    const prompt = chat.mock.calls[0]![0];
    expect(prompt).toEqual({
      model: 'claude-haiku-5-5',
      max_completion_tokens: 1500,
      messages: [
        { role: 'system', content: 'SYSTEM' },
        { role: 'user', content: '{"segments":[]}' },
      ],
    });
    expect(CLAIM_MODEL_ID).toBe('claude-haiku-5-5');
    expect(CLAIM_MODEL_STEP_UP_ID).toBe('claude-sonnet-5-5');
  });

  it.each([
    ['stop', 'stop'],
    ['end_turn', 'stop'],
    ['length', 'length'],
    ['max_tokens', 'length'],
    ['tool_calls', 'other'],
    [null, 'other'],
  ])('maps finish_reason %s to %s', async (finishReason, finish) => {
    const chat = vi.fn().mockResolvedValue(reply('x', finishReason));
    const result = await createForgeLlmClaimModel({ chat, isEnabled: () => true }).complete(
      request,
    );
    expect(result).toMatchObject({ state: 'completed', finish });
  });

  it('joins text content parts and treats a missing choice as incomplete output', async () => {
    const parts = vi.fn().mockResolvedValue(
      reply([
        { type: 'text', text: '{"a":' },
        { type: 'text', text: '1}' },
      ]),
    );
    expect(
      await createForgeLlmClaimModel({ chat: parts, isEnabled: () => true }).complete(request),
    ).toEqual({
      state: 'completed',
      text: '{"a":1}',
      finish: 'stop',
      outputTokens: 5,
    });
    const empty = vi.fn().mockResolvedValue({ choices: [] });
    expect(
      await createForgeLlmClaimModel({ chat: empty, isEnabled: () => true }).complete(request),
    ).toEqual({
      state: 'completed',
      text: '',
      finish: 'other',
    });
  });

  it('passes the provider output token count through for logs, and omits an invalid one', async () => {
    const counted = vi
      .fn()
      .mockResolvedValue({ ...reply('x', 'length'), usage: { output_tokens: 4000 } });
    expect(
      await createForgeLlmClaimModel({ chat: counted, isEnabled: () => true }).complete(request),
    ).toEqual({ state: 'completed', text: 'x', finish: 'length', outputTokens: 4000 });
    for (const usage of [undefined, {}, { output_tokens: -1 }, { output_tokens: '12' }]) {
      const chat = vi.fn().mockResolvedValue({ ...reply('x'), usage });
      const result = await createForgeLlmClaimModel({ chat, isEnabled: () => true }).complete(
        request,
      );
      expect(result).not.toHaveProperty('outputTokens');
    }
  });

  it.each([
    [new ApiError(429), 'model-rate-limited'],
    [new ApiError(504), 'model-timeout'],
    [new ApiError(408), 'model-timeout'],
    [new ApiError(500), 'model-unavailable'],
    [new ApiError(403), 'model-unavailable'],
    [new Error('network down'), 'model-unavailable'],
  ])('maps thrown %s to a closed reason without exposing its message', async (error, reason) => {
    const chat = vi.fn().mockRejectedValue(error);
    const result = await createForgeLlmClaimModel({ chat, isEnabled: () => true }).complete(
      request,
    );
    expect(result).toEqual({ state: 'unavailable', reason });
    expect(JSON.stringify(result)).not.toContain('raw provider message');
  });
});
