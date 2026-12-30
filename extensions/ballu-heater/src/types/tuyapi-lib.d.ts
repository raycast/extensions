// tuyapi ships types for its main entry only. These cover the two internal modules discovery uses.

declare module "tuyapi/lib/config" {
  /** md5("yGAdlopoPVldABfn"): the fixed key Tuya devices use for UDP discovery traffic. */
  export const UDP_KEY: Buffer;
}

declare module "tuyapi/lib/message-parser" {
  export interface Packet {
    payload: unknown;
    leftover: Buffer | false;
    commandByte: number;
    sequenceN: number;
    version: string;
  }

  export class MessageParser {
    constructor(options: { key: Buffer | string; version: string });
    parse(buffer: Buffer): Packet[];
    encode(options: { data: unknown; commandByte: number; sequenceN?: number; encrypted?: boolean }): Buffer;
  }

  export const CommandType: Record<string, number>;
}
