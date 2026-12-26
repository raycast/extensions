/* The Ollama client. Yomli talks to nothing else, and the sentence stays on this Mac. */

export interface PolishRequest {
  arabic: string;
  typed: string;
  dialect: Preferences['dialect'];
  model: string;
}

const OLLAMA = 'http://127.0.0.1:11434/api';
/** A model may have to load first. */
const TIME_LIMIT = 120_000;
const UNUSABLE = 'The model gave no usable answer.';
const CLOUD = 'Cloud models are not offline. Choose a local model.';

const DIALECTS = {
  egyptian: 'Egyptian Arabic',
  msa: 'Modern Standard Arabic',
  both: 'Egyptian or Modern Standard Arabic, whichever the draft is in',
};

/** Ollama ignores `think: false` for qwen3-vl; an empty thought as the answer's start does it. */
const NO_THOUGHT = { role: 'assistant', content: '<think>\n\n</think>\n\n' };

const FORMAT = {
  type: 'object',
  properties: { variants: { type: 'array', items: { type: 'string' } } },
  required: ['variants'],
};

function messages({ arabic, typed, dialect, model }: PolishRequest) {
  const instructions = [
    `You correct a sentence in ${DIALECTS[dialect]}.`,
    'It was typed in Latin letters and turned into Arabic word by word.',
    'Fix wrong words and spelling. Keep the meaning, dialect and tone.',
    'Do not translate, and do not answer the sentence.',
    'Give one to three corrected versions, the best first.',
  ];
  return [
    { role: 'system', content: instructions.join(' ') },
    { role: 'user', content: `Arabic draft: ${arabic}\nTyped in Latin letters: ${typed}` },
    ...(/qwen3-vl/i.test(model) ? [NO_THOUGHT] : []),
  ];
}

/** The versions in an answer of Ollama; throws if it holds none. */
function versions(body: unknown): string[] {
  const { error, message } = body as { error?: unknown; message: { content: string } };
  const { variants } = JSON.parse(message.content) as { variants: unknown };
  if (error || !Array.isArray(variants) || !variants.every((v) => typeof v === 'string')) {
    throw new Error(UNUSABLE);
  }
  const clean = new Set(variants.map((variant) => variant.trim()).filter(Boolean));
  if (!clean.size) throw new Error(UNUSABLE);
  return [...clean].slice(0, 3);
}

/** Throws unless Ollama's description of a model says that it runs here. */
function checkLocal(body: unknown): void {
  if (typeof body !== 'object' || !body || Array.isArray(body) || 'error' in body) {
    throw new Error(UNUSABLE);
  }
  const { remote_host, remote_model } = body as { remote_host?: unknown; remote_model?: unknown };
  if (remote_host || remote_model) throw new Error(CLOUD);
}

async function post(path: string, body: { model: string }, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`${OLLAMA}/${path}`, {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    signal,
    body: JSON.stringify(body),
  });
  if (response.status === 404) {
    const { model } = body;
    throw new Error(`Ollama has no model called “${model}”. Run: ollama pull ${model}`);
  }
  if (!response.ok) throw new Error(UNUSABLE);
  return response.json();
}

/** One to three versions of the sentence. Throws an Error whose message can be shown. */
export async function polish(request: PolishRequest, signal: AbortSignal): Promise<string[]> {
  const model = request.model.trim();
  // Such a model runs on Ollama's servers. The name ends in `cloud`, before a tag if it has one.
  if (/cloud(:|$)/i.test(model)) throw new Error(CLOUD);

  const limit = new AbortController();
  const timer = setTimeout(() => limit.abort(), TIME_LIMIT);
  const either = AbortSignal.any([signal, limit.signal]);
  try {
    // Another name can hide a remote model, so Ollama is asked before it gets the sentence.
    checkLocal(await post('show', { model }, either));
    const chat = {
      model,
      messages: messages(request),
      stream: false,
      think: false,
      format: FORMAT,
      options: { temperature: 0.3 },
    };
    return versions(await post('chat', chat, either));
  } catch (error) {
    if (limit.signal.aborted) throw new Error('The model took too long.', { cause: error });
    const { cause } = error as { cause?: { code?: string } };
    if (cause?.code === 'ECONNREFUSED') {
      throw new Error('Ollama is not running. Open it and try again.', { cause: error });
    }
    // Broken JSON, or an answer of another shape.
    if (error instanceof SyntaxError || error instanceof TypeError) {
      throw new Error(UNUSABLE, { cause: error });
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
