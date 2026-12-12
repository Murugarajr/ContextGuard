/**
 * Provider-neutral model boundary for semantic claim extraction. Increment 1 ships only the
 * `notConfiguredClaimModel`; a provider adapter (e.g. Forge LLMs) is added in Increment 2 after
 * separate approval of the manifest change, dependency, deploy and admin consent.
 */
export type ClaimModelRequest = {
  system: string;
  user: string;
  maxOutputTokens: number;
  timeoutMs: number;
};

export type ClaimModelResponse =
  | {
      state: 'completed';
      text: string;
      /**
       * `stop` for a normal end; `length` when the output token cap was reached; `other` for any
       * unrecognised or missing finish reason. Anything but `stop` is rejected whole. Logged as a
       * closed code only; never shown in the UI.
       */
      finish: 'stop' | 'length' | 'other';
      /** Provider-reported output token count, for logs only. Absent when not reported. */
      outputTokens?: number;
    }
  | {
      state: 'unavailable';
      reason: 'not-configured' | 'model-unavailable' | 'model-timeout' | 'model-rate-limited';
    };

export interface ClaimModel {
  /** False means no model is approved and configured: callers must not read or send any content. */
  readonly configured: boolean;
  /** Short, non-sensitive display name, e.g. "Atlassian-hosted Claude (Forge LLMs)". */
  readonly label: string;
  complete(request: ClaimModelRequest): Promise<ClaimModelResponse>;
}

/** The shipped default: fails closed and never sends anything anywhere. */
export const notConfiguredClaimModel: ClaimModel = {
  configured: false,
  label: 'Not configured',
  complete: async () => ({ state: 'unavailable', reason: 'not-configured' }),
};
