export interface StructuredRequest {
  schemaName: string;
  schema: Record<string, unknown>;
  instructions: string;
  input: string;
}

export abstract class LlmClient {
  abstract generate(request: StructuredRequest): Promise<unknown>;
}
