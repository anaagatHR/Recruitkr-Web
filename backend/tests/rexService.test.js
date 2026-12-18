/**
 * Rex chatbot: Claude turn with a scripted fake client.
 * Run with: npm test
 */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

process.env.MONGODB_URI ||= 'mongodb://localhost/test';
process.env.JWT_ACCESS_SECRET ||= 'a'.repeat(40);
process.env.JWT_REFRESH_SECRET ||= 'b'.repeat(40);
process.env.IMAGEKIT_PUBLIC_KEY ||= 'public_test_key';
process.env.IMAGEKIT_PRIVATE_KEY ||= 'private_test_key';
process.env.IMAGEKIT_URL_ENDPOINT ||= 'https://ik.imagekit.io/test';
process.env.BCRYPT_OR_ARGON2_PEPPER ||= 'pepper'.repeat(4);

const { runRexTurn, REX_FALLBACK_REPLY } = await import('../src/services/rex.service.js');

const usage = { input_tokens: 10, output_tokens: 5 };
const text = (t) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: t }], usage });
const toolUse = (name, input, id = 'tu_1') => ({
  stop_reason: 'tool_use',
  content: [{ type: 'tool_use', id, name, input }],
  usage,
});
const nulls = { name: null, mobile: null, city: null, jobType: null, experience: null, qualification: null, currentSalary: null, expectedSalary: null, noticePeriod: null, preferredLocation: null, notes: null };

const fake = (scripted) => {
  const reqs = [];
  return {
    reqs,
    client: {
      beta: {
        messages: {
          create: async (req) => {
            reqs.push(structuredClone(req));
            const next = scripted.shift();
            if (next instanceof Error) throw next;
            return next;
          },
        },
      },
    },
  };
};

const lead = (messages = []) => ({ kind: 'unknown', fields: {}, resume: {}, consentShownAt: null, messages });

describe('runRexTurn', () => {
  it('plain text reply', async () => {
    const { client } = fake([text('Namaste!')]);
    const r = await runRexTurn({ lead: lead(), userText: 'hi', client });
    assert.equal(r.reply, 'Namaste!');
    assert.equal(r.failed, false);
    assert.equal(r.usage.inputTokens, 10);
  });

  it('saves candidate fields through the tool', async () => {
    const { client, reqs } = fake([
      toolUse('save_candidate_details', { ...nulls, city: 'Patna', mobile: '+91 98765 43210' }),
      text('Thanks'),
    ]);
    const r = await runRexTurn({ lead: lead(), userText: 'Patna, 98765 43210', client });
    assert.deepEqual(r.patch.fields, { city: 'Patna', mobile: '9876543210' });
    assert.equal(r.patch.kind, 'candidate');
    const last = reqs[1].messages.at(-1);
    assert.equal(last.content[0].type, 'tool_result');
    assert.equal(last.content[0].content, 'saved');
  });

  it('invalid mobile is not saved', async () => {
    const { client, reqs } = fake([
      toolUse('save_candidate_details', { ...nulls, mobile: '98765' }),
      text('Please share a 10-digit number'),
    ]);
    const r = await runRexTurn({ lead: lead(), userText: '98765', client });
    assert.equal(r.patch.fields.mobile, undefined);
    assert.ok(reqs[1].messages.at(-1).content[0].content.startsWith('mobile not saved'));
  });

  it('employer enquiry is returned, not filed', async () => {
    const { client } = fake([
      toolUse('save_employer_enquiry', { name: 'Ravi', company: 'Acme', email: 'hr@acme.in', mobile: null, requirement: '5 drivers' }),
      text('Team will reach out'),
    ]);
    const r = await runRexTurn({ lead: lead(), userText: 'hiring', client });
    assert.equal(r.employer.email, 'hr@acme.in');
    assert.equal(r.patch.kind, 'employer');
  });

  it('employer mobile is normalised, an invalid one is not saved', async () => {
    const emp = { name: null, company: 'Acme', email: null, mobile: '+91 98765 43210', requirement: null };
    let { client } = fake([toolUse('save_employer_enquiry', emp), text('ok')]);
    let r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.deepEqual(r.employer, { company: 'Acme', mobile: '9876543210' });

    let reqs;
    ({ client, reqs } = fake([toolUse('save_employer_enquiry', { ...emp, mobile: '98765' }), text('ok')]));
    r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.deepEqual(r.employer, { company: 'Acme' });
    assert.ok(reqs[1].messages.at(-1).content[0].content.startsWith('mobile not saved'));
  });

  it('consent and complete tools set flags', async () => {
    const { client } = fake([
      { stop_reason: 'tool_use', usage, content: [
        { type: 'tool_use', id: 'a', name: 'mark_consent_shown', input: {} },
        { type: 'tool_use', id: 'b', name: 'mark_complete', input: {} },
      ] },
      text('Details RecruitKr recruiters ke saath share honge, /privacy-policy. Mobile number?'),
    ]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.consentShown, true);
    assert.equal(r.completed, true);
  });

  it('keeps text written in a tool round', async () => {
    const { client } = fake([
      { stop_reason: 'tool_use', usage, content: [
        { type: 'text', text: 'Details go to recruiters, see /privacy-policy' },
        { type: 'tool_use', id: 'a', name: 'mark_consent_shown', input: {} },
      ] },
      { stop_reason: 'end_turn', content: [], usage },
    ]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.failed, false);
    assert.ok(r.reply.includes('/privacy-policy'));
    assert.equal(r.consentShown, true);
  });

  it('consent counts only when the reply the visitor sees links the policy', async () => {
    // On Opus 5.5 longer text before a tool call comes back as an empty thinking block.
    const { client } = fake([
      { stop_reason: 'tool_use', usage, content: [
        { type: 'thinking', thinking: '', signature: 's' },
        { type: 'tool_use', id: 'a', name: 'mark_consent_shown', input: {} },
      ] },
      text('Mobile number bataiye?'),
    ]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.failed, false);
    assert.equal(r.consentShown, false);
  });

  it('keeps notes from every tool round of one turn', async () => {
    const { client } = fake([
      toolUse('save_candidate_details', { ...nulls, notes: 'night shift ok' }, 'a'),
      toolUse('save_candidate_details', { ...nulls, notes: 'has bike' }, 'b'),
      text('ok'),
    ]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.patch.fields.notes, 'night shift ok; has bike');
  });

  it('answers with text already written when the last tool round runs out', async () => {
    const round = (id) => ({ stop_reason: 'tool_use', usage, content: [
      { type: 'text', text: 'Theek hai.' },
      { type: 'tool_use', id, name: 'mark_complete', input: {} },
    ] });
    const { client } = fake([round('a'), round('b'), round('c')]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.failed, false);
    assert.ok(r.reply.startsWith('Theek hai.'));
  });

  it('failed turn clears consent and complete flags', async () => {
    const { client } = fake([toolUse('mark_consent_shown', {}), new Error('boom')]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.failed, true);
    assert.equal(r.consentShown, false);
    assert.equal(r.completed, false);
  });

  it('refusal falls back', async () => {
    const { client } = fake([{ stop_reason: 'refusal', content: [], usage }]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.failed, true);
    assert.equal(r.reply, REX_FALLBACK_REPLY);
  });

  it('API error falls back', async () => {
    const { client } = fake([new Error('boom')]);
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(r.failed, true);
    assert.equal(r.reply, REX_FALLBACK_REPLY);
  });

  it('gives up at the turn deadline when Claude hangs', async () => {
    // Never answers; only the abort signal ends the call, the way the SDK behaves.
    const create = (_req, opts) =>
      new Promise((_, reject) => opts?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
    const client = { beta: { messages: { create } } };
    const started = Date.now();
    const r = await runRexTurn({ lead: lead(), userText: 'x', client, deadlineMs: 50 });
    assert.ok(Date.now() - started < 1000);
    assert.equal(r.failed, true);
    assert.equal(r.reply, REX_FALLBACK_REPLY);
  });

  it('stops after 3 tool rounds', async () => {
    const { client, reqs } = fake([1, 2, 3, 4].map((i) => toolUse('mark_complete', {}, `t${i}`)));
    const r = await runRexTurn({ lead: lead(), userText: 'x', client });
    assert.equal(reqs.length, 3);
    assert.equal(r.failed, true);
    assert.equal(r.usage.inputTokens, 30);
  });

  it('tells Rex to say it is RecruitKr\'s Rex, not Claude', async () => {
    const { REX_SYSTEM_PROMPT } = await import('../src/services/rex.prompt.js');
    assert.match(REX_SYSTEM_PROMPT, /RecruitKr's AI assistant/);
    assert.match(REX_SYSTEM_PROMPT, /Never say you are Claude/);
  });

  it('tells Rex whether resume upload is available', async () => {
    const { client, reqs } = fake([text('hi')]);
    await runRexTurn({ lead: lead(), userText: 'x', client, resumeUploadAvailable: false });
    assert.match(reqs[0].messages.at(-1).content[0].text, /"resumeUploadAvailable":false/);
  });

  it('request shape', async () => {
    const { client, reqs } = fake([text('hi')]);
    const l = lead([
      { role: 'assistant', text: 'Greeting' },
      { role: 'user', text: 'Haan' },
      { role: 'assistant', text: 'City?' },
    ]);
    await runRexTurn({ lead: l, userText: 'Patna', client });
    const req = reqs[0];
    assert.equal(req.model, 'claude-haiku-5-5');
    // Haiku 5.5 has no server-side fallback: a list of fallbacks is a 400.
    assert.equal(req.fallbacks, undefined);
    assert.equal(req.output_config.effort, 'low');
    assert.ok(req.tools.every((t) => t.strict === true && t.input_schema.additionalProperties === false));
    assert.equal(req.tool_choice, undefined);
    assert.equal(req.system[0].cache_control.type, 'ephemeral');
    assert.equal(req.messages[0].role, 'user');
    assert.ok(!JSON.stringify(req.messages).includes('Greeting'));
    assert.equal(req.messages.at(-1).content[1].text, 'Patna');
  });
});
