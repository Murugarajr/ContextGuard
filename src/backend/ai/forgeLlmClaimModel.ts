import { getAppContext } from '@forge/api';
import { chat, ForgeLlmError, type ChatResponse, type Prompt } from '@forge/llm';
import type { ClaimModel, ClaimModelRequest, ClaimModelResponse } from './claimModel';

/**
 * Default model (D9, 2026-12-12). Documented step-up if extraction quality is poor:
 * `claude-sonnet-5-5`. Both reject `temperature`/`top_p`, so neither is ever sent.
 */
export const CLAIM_MODEL_ID = 'claude-haiku-5-5';
export const CLAIM_MODEL_STEP_UP_ID = 'claude-sonnet-5-5';

/**
 * D8: until Atlassian confirms retention, region and training terms in writing, analysis runs only
 * in the Forge DEVELOPMENT environment, on synthetic test data. Any other environment, or any
 * failure to read the environment, reports "not configured" and reads or sends nothing.
 */
export function isDevelopmentEnvironment(read: () => { environmentType: string } = getAppContext) {
  try {
    return read().environmentType.toUpperCase() === 'DEVELOPMENT';
  } catch {
    return false;
  }
}

type ChatFn = (prompt: Prompt) => Promise<ChatResponse>;

/** Finish reasons meaning a normal end; both OpenAI-style and Claude-style names are accepted. */
const NORMAL_FINISH = new Set(['stop', 'end_turn', 'stop_sequence']);
/** Finish reasons meaning the output was cut off by the token cap. */
const LENGTH_FINISH = new Set(['length', 'max_tokens']);

function finishOf(reason: unknown): 'stop' | 'length' | 'other' {
  const value = typeof reason === 'string' ? reason.toLowerCase() : '';
  if (NORMAL_FINISH.has(value)) return 'stop';
  return LENGTH_FINISH.has(value) ? 'length' : 'other';
}

function textOf(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((part) =>
      part && typeof part === 'object' && (part as { type?: unknown }).type === 'text'
        ? String((part as { text?: unknown }).text ?? '')
        : '',
    )
    .join('');
}

/** Map any thrown error to a closed reason. Error messages and response text are never read out. */
function failureOf(
  error: unknown,
): Extract<ClaimModelResponse, { state: 'unavailable' }>['reason'] {
  const status =
    error instanceof ForgeLlmError ? (error as unknown as { status?: unknown }).status : undefined;
  if (status === 429) return 'model-rate-limited';
  if (status === 408 || status === 504) return 'model-timeout';
  return 'model-unavailable';
}

/**
 * Forge LLMs adapter (Atlassian-hosted, no egress). One non-streaming `chat` call per page with
 * a system and a user message and an output token cap. No tools, no `temperature`/`top_p`.
 * The resolver applies the 20 s application timeout and validates every response strictly.
 */
export function createForgeLlmClaimModel(
  options: { chat?: ChatFn; isEnabled?: () => boolean; model?: string } = {},
): ClaimModel {
  const send = options.chat ?? chat;
  const enabled = options.isEnabled ?? (() => isDevelopmentEnvironment());
  const model = options.model ?? CLAIM_MODEL_ID;
  return {
    get configured() {
      return enabled();
    },
    label: 'Atlassian-hosted Claude Haiku 5.5 (Forge LLMs, development only)',
    async complete(request: ClaimModelRequest): Promise<ClaimModelResponse> {
      if (!enabled()) return { state: 'unavailable', reason: 'not-configured' };
      let response: ChatResponse;
      try {
        response = await send({
          model,
          max_completion_tokens: request.maxOutputTokens,
          messages: [
            { role: 'system', content: request.system },
            { role: 'user', content: request.user },
          ],
        });
      } catch (error) {
        return { state: 'unavailable', reason: failureOf(error) };
      }
      const tokens = response?.usage?.output_tokens;
      const usage =
        Number.isSafeInteger(tokens) && (tokens as number) >= 0
          ? { outputTokens: tokens as number }
          : {};
      const choice = Array.isArray(response?.choices) ? response.choices[0] : undefined;
      if (!choice) return { state: 'completed', text: '', finish: 'other', ...usage };
      return {
        state: 'completed',
        text: textOf(choice.message?.content),
        finish: finishOf(choice.finish_reason),
        ...usage,
      };
    },
  };
}
