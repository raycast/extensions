import {
  isDeliveryStatus,
  type Agent,
  type Delivery,
  type MessageReceipt,
  type PendingApproval,
  type PendingBrowserTakeover,
  type PendingPrompt,
  type PendingQuestion,
  type PendingSnapshot,
  type Routine,
} from "./types";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function asNullableString(value: unknown): string | null | undefined {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  return undefined;
}

function parseRoutine(value: unknown): Routine | null {
  const record = asRecord(value);
  if (!record) return null;
  const id = asString(record.id);
  const name = asString(record.name);
  if (!id || !name || typeof record.active !== "boolean") return null;
  return { id, name, active: record.active };
}

export function parseAgents(value: unknown): Agent[] | null {
  if (!Array.isArray(value)) return null;
  const agents: Agent[] = [];
  for (const item of value) {
    const record = asRecord(item);
    if (!record || !Array.isArray(record.routines)) return null;
    const id = asString(record.id);
    const name = asString(record.name);
    if (!id || !name) return null;
    const routines: Routine[] = [];
    for (const routineValue of record.routines) {
      const routine = parseRoutine(routineValue);
      if (!routine) return null;
      routines.push(routine);
    }
    agents.push({ id, name, routines });
  }
  return agents;
}

export function parseReceipt(value: unknown): MessageReceipt | null {
  const record = asRecord(value);
  if (!record || !Array.isArray(record.deliveries)) return null;
  const messageId = asString(record.messageId);
  if (!messageId) return null;
  const deliveries: MessageReceipt["deliveries"] = [];
  for (const item of record.deliveries) {
    const delivery = asRecord(item);
    if (!delivery) return null;
    const id = asString(delivery.id);
    const recipientAgentId = asString(delivery.recipientAgentId);
    const status = asString(delivery.status);
    if (!id || !recipientAgentId || !status) return null;
    const position = delivery.position === null || delivery.position === undefined ? null : delivery.position;
    if (position !== null && typeof position !== "number") return null;
    deliveries.push({ id, recipientAgentId, status, position });
  }
  return { messageId, deliveries };
}

export function parseDelivery(value: unknown): Delivery | null {
  const record = asRecord(value);
  if (!record) return null;
  const id = asString(record.id);
  const status = asString(record.status);
  if (!id || !status || !isDeliveryStatus(status)) return null;
  const error = asNullableString(record.error);
  const answer = asNullableString(record.answer);
  if (error === undefined || answer === undefined) return null;
  return { id, status, error, answer };
}

function parseQuestion(value: unknown): PendingQuestion | null {
  const record = asRecord(value);
  if (!record) return null;
  const id = asString(record.id);
  const question = typeof record.question === "string" ? record.question : null;
  if (!id || question === null) return null;
  const header = asNullableString(record.header);
  const detail = asNullableString(record.detail);
  if (header === undefined || detail === undefined) return null;

  let options: PendingQuestion["options"] = null;
  if (Array.isArray(record.options)) {
    options = [];
    for (const optionValue of record.options) {
      const option = asRecord(optionValue);
      const label = option ? asString(option.label) : null;
      if (!option || !label) return null;
      const description = asNullableString(option.description);
      if (description === undefined) return null;
      options.push({ label, description });
    }
  }

  return { id, header, question, detail, options };
}

function parsePrompt(value: unknown): PendingPrompt | null {
  const record = asRecord(value);
  if (!record) return null;
  const requestId = asString(record.requestId);
  if (!requestId) return null;
  const questions: PendingQuestion[] = [];
  if (Array.isArray(record.questions)) {
    for (const questionValue of record.questions) {
      const question = parseQuestion(questionValue);
      if (question) questions.push(question);
    }
  }
  return { requestId, requiresOpenBot: record.requiresOpenBot === true, questions };
}

function parseApproval(value: unknown): PendingApproval | null {
  const record = asRecord(value);
  if (!record) return null;
  const requestId = asString(record.requestId);
  if (!requestId) return null;
  const kind = asNullableString(record.kind);
  const command = asNullableString(record.command);
  const cwd = asNullableString(record.cwd);
  const reason = asNullableString(record.reason);
  if (kind === undefined || command === undefined || cwd === undefined || reason === undefined) return null;
  return { requestId, kind, command, cwd, reason };
}

function parseTakeover(value: unknown): PendingBrowserTakeover | null {
  const record = asRecord(value);
  if (!record) return null;
  const requestId = asString(record.requestId);
  if (!requestId) return null;
  return { requestId, requiresOpenBot: record.requiresOpenBot === true };
}

export function parsePending(value: unknown): PendingSnapshot | null {
  const record = asRecord(value);
  if (!record) return null;
  if (!Array.isArray(record.prompts) || !Array.isArray(record.approvals) || !Array.isArray(record.browserTakeovers)) {
    return null;
  }
  return {
    prompts: record.prompts.flatMap((item) => {
      const prompt = parsePrompt(item);
      return prompt ? [prompt] : [];
    }),
    approvals: record.approvals.flatMap((item) => {
      const approval = parseApproval(item);
      return approval ? [approval] : [];
    }),
    browserTakeovers: record.browserTakeovers.flatMap((item) => {
      const takeover = parseTakeover(item);
      return takeover ? [takeover] : [];
    }),
  };
}

export function needsYou(pending: PendingSnapshot): boolean {
  return pending.prompts.length + pending.approvals.length + pending.browserTakeovers.length > 0;
}
