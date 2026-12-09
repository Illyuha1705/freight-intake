export interface StructuredRequest {
  schemaName: string;
  schema: Record<string, unknown>;
  promptFile: URL;
  input: string;
  emailId?: string;
}

export abstract class LlmClient {
  abstract generate(request: StructuredRequest): Promise<unknown>;
}
