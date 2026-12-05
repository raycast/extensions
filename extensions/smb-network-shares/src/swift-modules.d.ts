declare module "swift:../swift" {
  export function mountSMB(urlString: string, username: string): Promise<string>;
}
