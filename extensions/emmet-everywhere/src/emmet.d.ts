// emmet ships types but does not reference them in its package.json "exports".
declare module "emmet" {
  interface Options {
    "output.indent"?: string;
    "output.field"?: (index: number, placeholder: string) => string;
  }
  export default function expand(abbreviation: string, config?: { options?: Options; maxRepeat?: number }): string;
}
