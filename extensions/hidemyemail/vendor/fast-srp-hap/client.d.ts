import type { SrpParams } from "fast-srp-hap";

export declare class SrpClient {
  constructor(params: SrpParams, salt: Buffer, identity: Buffer, password: Buffer, secret: Buffer);
  computeA(): Buffer;
  setB(serverPublicKey: Buffer): void;
  computeM1(): Buffer;
  computeM2(): Buffer;
}
