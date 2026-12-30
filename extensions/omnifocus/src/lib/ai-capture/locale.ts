let chinese = false;
export function setLanguage(language = "auto") {
  chinese =
    language === "zh" || (language === "auto" && Intl.DateTimeFormat().resolvedOptions().locale.startsWith("zh"));
}
export function tr(en: string, zh: string) {
  return chinese ? zh : en;
}
