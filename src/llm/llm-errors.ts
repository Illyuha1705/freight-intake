import { APICallError, ToolChoiceViolationError } from 'ai';

export class LlmRefusalError extends Error {
  override readonly name = 'LlmRefusalError';
}

export function permanentLlmFailure(error: unknown) {
  // With required tools the SDK reports a filtered response as a missing tool call.
  if (error instanceof LlmRefusalError
    || (ToolChoiceViolationError.isInstance(error) && error.finishReason === 'content-filter')) {
    return 'model_refusal';
  }
  if (APICallError.isInstance(error) && !error.isRetryable) {
    return 'provider_error';
  }
}
