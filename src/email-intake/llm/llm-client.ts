export interface StructuredRequest<T> {
  schemaName: string;
  schema: Record<string, unknown>;
  instructions: string;
  input: string;
  parseOutput: (value: unknown) => T;
}

export abstract class LlmClient {
  abstract generate<T>(request: StructuredRequest<T>): Promise<T>;
}
