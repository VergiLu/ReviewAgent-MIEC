/** Raised when an LLM/Embedding call is required but no provider is configured. */
export class LlmUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmUnavailableError';
  }
}

/** Raised when the upstream OpenAI-compatible endpoint returns a non-2xx or malformed body. */
export class LlmRequestError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = 'LlmRequestError';
    this.status = status;
  }
}

/** Raised when LLM JSON output still fails schema validation after the single retry. */
export class LlmSchemaValidationError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'LlmSchemaValidationError';
  }
}

/** Raised when DEMO_MODE receives a prompt it has no fixture for. */
export class DemoFixtureMissingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DemoFixtureMissingError';
  }
}
