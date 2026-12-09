import type { QueryRunner } from 'typeorm';

const inbox = 'quotes@example.test';
const sender = 'lotvin.2002@gmail.com';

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

export async function seedDemoEmail(queryRunner: QueryRunner): Promise<void> {
  const [mailbox]: { id: string }[] = await queryRunner.query(`
    INSERT INTO mailboxes (email)
    VALUES ($1)
    ON CONFLICT (email) DO NOTHING
    RETURNING id
  `, [inbox]);

  if (!mailbox) {
    return;
  }

  for (const email of demoEmails) {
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
      INSERT INTO inbound_emails (mailbox_id, source)
      VALUES ($1, $2)
    `, [mailbox.id, source]);
  }
}
