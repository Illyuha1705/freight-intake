import type { QueryRunner } from 'typeorm';

const demoEmails = [
  {
    messageId: 'freight-demo-quote@example.test',
    subject: 'Air freight quote',
    body: [
      'Please quote air freight from JFK to FRA.',
      'Total weight is 120 kg and the package is 80 x 60 x 50 cm.',
    ],
  },
  {
    messageId: 'freight-demo-meeting@example.test',
    subject: "Tomorrow's meeting",
    body: ["Can we move tomorrow's meeting to 10?"],
  },
];

const threadEmails = [
  {
    messageId: 'request@example.test',
    subject: 'Air quote JFK to FRA',
    body: ['Please quote air freight from JFK to FRA. One crate, 80 x 60 x 50 cm.'],
  },
  {
    messageId: 'weight@example.test',
    subject: 'Re: Air quote JFK to FRA',
    body: ["Sure, it's 500 kg."],
  },
];

const scenarios = {
  default: {
    inbox: 'quotes@example.test', sender: 'lotvin.2002@gmail.com', threadId: null, emails: demoEmails,
  },
  thread: {
    inbox: 'thread-demo@example.test', sender: 'customer@example.test', threadId: 'thread-123', emails: threadEmails,
  },
};

export async function seedDemoEmail(queryRunner: QueryRunner, scenario: keyof typeof scenarios = 'default'): Promise<void> {
  const { inbox, sender, threadId, emails } = scenarios[scenario];
  const [mailbox]: { id: string }[] = await queryRunner.query(`
    INSERT INTO mailboxes (email)
    VALUES ($1)
    ON CONFLICT (email) DO NOTHING
    RETURNING id
  `, [inbox]);

  if (!mailbox) {
    return;
  }

  for (const email of emails) {
    const source = Buffer.from([
      `From: ${sender}`,
      `To: ${inbox}`,
      `Subject: ${email.subject}`,
      `Message-ID: <${email.messageId}>`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      '',
      ...email.body,
      '',
    ].join('\r\n'), 'utf8');

    await queryRunner.query(`
      INSERT INTO inbound_emails (mailbox_id, thread_id, source)
      VALUES ($1, $2, $3)
    `, [mailbox.id, threadId, source]);
  }
}
