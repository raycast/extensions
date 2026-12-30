const LINE_SEPARATOR = "\u2028";
const WRITING_SPACE = LINE_SEPARATOR.repeat(12);

export interface ReplyText {
  field: string;
  body: string;
}

export function openReplyText(body: string): ReplyText {
  return { field: body + WRITING_SPACE, body };
}

export function changeReplyText(previous: ReplyText, field: string): ReplyText {
  if (!field.includes(LINE_SEPARATOR)) return { field, body: field };

  const keptBody = field.startsWith(previous.body);
  const start = keptBody ? previous.body.length : 0;
  let left = start;
  let right = field.length;
  let remaining = WRITING_SPACE.length;
  while (remaining && right > start && field[right - 1] === LINE_SEPARATOR) {
    right--;
    remaining--;
  }
  if (keptBody) {
    while (remaining && left < right && field[left] === LINE_SEPARATOR) {
      left++;
      remaining--;
    }
  }
  const body = field.slice(0, start) + field.slice(left, right);
  return { field: left === start ? field : body, body };
}
