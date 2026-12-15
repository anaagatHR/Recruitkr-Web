import Anthropic from '@anthropic-ai/sdk';

import { env } from '../config/env.js';
import { isIndianMobile, normalizeIndianMobile } from '../utils/mobile.js';

import { REX_SYSTEM_PROMPT, REX_TOOLS } from './rex.prompt.js';
import { CANDIDATE_FIELDS, EMPLOYER_FIELDS, costUsd, mergeFields } from './rexLead.js';

export const REX_FALLBACK_REPLY =
  'Abhi main reply nahi de pa raha. Please recruitkr.com/candidates par sign up karein ya recruitkr.com/contact par humse sampark karein, team aapse jaldi baat karegi.';

const MAX_TOOL_ROUNDS = 3;
// Whole turn, all rounds and retries: answer before the 30 s Next rewrite proxy (and the 60 s browser timeout) gives up.
const TURN_DEADLINE_MS = 25_000;
const BAD_MOBILE = 'mobile not saved: not a valid 10-digit Indian mobile, ask again';

let cachedClient;
const defaultClient = () => (cachedClient ??= new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, timeout: 20_000, maxRetries: 1 }));

const pickFilled = (input, keys) => {
  const out = {};
  for (const key of keys) {
    const value = typeof input?.[key] === 'string' ? input[key].trim() : '';
    if (value) out[key] = value;
  }
  return out;
};

const buildMessages = (lead, userText, resumeUploadAvailable) => {
  const history = (lead.messages || []).map((m) => ({ role: m.role, content: m.text }));
  while (history[0]?.role === 'assistant') history.shift();
  const saved = {
    kind: lead.kind,
    fields: lead.fields || {},
    employer: lead.employer || {},
    hasResume: Boolean(lead.resume?.driveFileId),
    consentShown: Boolean(lead.consentShownAt),
    resumeUploadAvailable,
  };
  return [
    ...history,
    {
      role: 'user',
      content: [
        { type: 'text', text: `<saved_details>${JSON.stringify(saved)}</saved_details>` },
        { type: 'text', text: userText },
      ],
    },
  ];
};

/** One visitor turn. Never throws; does not touch the database. */
export async function runRexTurn({
  lead,
  userText,
  client,
  deadlineMs = TURN_DEADLINE_MS,
  resumeUploadAvailable = true,
}) {
  const result = {
    reply: REX_FALLBACK_REPLY,
    patch: {},
    employer: null,
    completed: false,
    consentShown: false,
    usage: { inputTokens: 0, outputTokens: 0, costUsd: 0 },
    failed: true,
  };
  const fields = {};
  const texts = [];

  // Picks the filled keys; a mobile is normalised, or dropped with a note asking Rex to ask again.
  const pickDetails = (input, keys) => {
    const picked = pickFilled(input, keys);
    let note = 'saved';
    if (picked.mobile) {
      if (isIndianMobile(picked.mobile)) picked.mobile = normalizeIndianMobile(picked.mobile);
      else {
        delete picked.mobile;
        note = BAD_MOBILE;
      }
    }
    return { picked, note };
  };

  const runTool = (block) => {
    const { name, input } = block;
    if (name === 'save_candidate_details') {
      const { picked, note } = pickDetails(input, CANDIDATE_FIELDS);
      Object.assign(fields, mergeFields(fields, picked));
      result.patch.kind = 'candidate';
      return note;
    }
    if (name === 'save_employer_enquiry') {
      const { picked, note } = pickDetails(input, EMPLOYER_FIELDS);
      result.employer = mergeFields(result.employer, picked, EMPLOYER_FIELDS);
      result.patch.kind = 'employer';
      return note;
    }
    if (name === 'mark_consent_shown') {
      result.consentShown = true;
      return 'saved';
    }
    if (name === 'mark_complete') {
      result.completed = true;
      return 'saved';
    }
    return 'unknown tool';
  };

  try {
    const api = client || defaultClient();
    const messages = buildMessages(lead, userText, resumeUploadAvailable);
    const signal = AbortSignal.timeout(deadlineMs);
    let refused = false;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round += 1) {
      const response = await api.beta.messages.create({
        model: env.REX_MODEL,
        max_tokens: 2000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low' },
        system: [{ type: 'text', text: REX_SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        tools: REX_TOOLS,
        messages,
      }, { signal });
      result.usage.inputTokens += response.usage?.input_tokens || 0;
      result.usage.outputTokens += response.usage?.output_tokens || 0;
      result.usage.costUsd += costUsd(response.usage, response.model);

      if (response.stop_reason === 'refusal') {
        refused = true;
        break;
      }
      const roundText = response.content
        .filter((b) => b.type === 'text')
        .map((b) => b.text.trim())
        .filter(Boolean);
      texts.push(...roundText);
      if (response.stop_reason !== 'tool_use') break;
      messages.push({ role: 'assistant', content: response.content });
      messages.push({
        role: 'user',
        content: response.content
          .filter((b) => b.type === 'tool_use')
          .map((b) => ({ type: 'tool_result', tool_use_id: b.id, content: runTool(b) })),
      });
    }
    // Text already written still answers the visitor if the last tool round runs out.
    if (!refused && texts.length) {
      result.reply = texts.join('\n\n');
      result.failed = false;
    }
  } catch (err) {
    console.warn('[rex] Claude call failed', { status: err?.status, message: err?.message });
    result.failed = true;
  }

  result.patch.fields = fields;
  // Text before a tool call can come back as an empty thinking block, so trust only what the visitor sees.
  if (!result.reply.includes('/privacy-policy')) result.consentShown = false;
  if (result.failed) {
    result.reply = REX_FALLBACK_REPLY;
    result.consentShown = false;
    result.completed = false;
  }
  return result;
}
