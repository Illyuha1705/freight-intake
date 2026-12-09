export interface StructuredRequest {
  schemaName: string;
  schema: Record<string, unknown>;
  promptFile: URL;
  input: string;
}

export interface ParsedStructuredRequest<T> extends StructuredRequest {
  parseOutput: (value: unknown) => T;
}

export abstract class LlmClient {
  abstract generate<T>(request: ParsedStructuredRequest<T>): Promise<T>;
  abstract generate(request: StructuredRequest): Promise<unknown>;
}
