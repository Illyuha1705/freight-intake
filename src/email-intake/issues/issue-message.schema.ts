import { z } from 'zod';

const issueMessage = z.strictObject({ message: z.string().trim().min(1) });

const { $schema: _schemaVersion, ...issueMessageSchema } = z.toJSONSchema(issueMessage);
export { issueMessageSchema };

export function parseIssueMessage(output: unknown): string {
  return issueMessage.parse(output).message;
}
