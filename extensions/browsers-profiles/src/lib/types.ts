export type BrowserProfile = {
  type: string;
  browser: string;
  app: string;
  path: string;
  name: string;
  label: string;
  icon: string;
  iconPath?: string;
  uid: string;
};

export type Browser = {
  type: string;
  app: string;
  path: string;
  icon: string;
  title: string;
};
