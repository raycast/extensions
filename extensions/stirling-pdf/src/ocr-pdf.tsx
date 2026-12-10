import { Form } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { ocr } from "./lib/tools";

const LANGUAGES = [
  ["fra", "French"],
  ["eng", "English"],
  ["deu", "German"],
  ["spa", "Spanish"],
  ["ita", "Italian"],
  ["por", "Portuguese"],
  ["nld", "Dutch"],
  ["pol", "Polish"],
  ["rus", "Russian"],
  ["ukr", "Ukrainian"],
  ["ara", "Arabic"],
  ["chi_sim", "Chinese (Simplified)"],
  ["jpn", "Japanese"],
  ["kor", "Korean"],
];

interface Values extends ToolValues {
  languages: string[];
  ocrType: string;
  deskew: boolean;
  rotatePages: boolean;
}

export default function Command() {
  return (
    <ToolForm<Values>
      submitTitle="Run OCR"
      progressTitle="Running OCR"
      initialValues={{ languages: ["fra", "eng"], ocrType: "skip-text", deskew: false, rotatePages: false }}
      validate={({ languages }) => ({ languages: languages?.length ? undefined : "Choose a language" })}
      buildRequests={({ files, languages, ocrType, deskew, rotatePages }) =>
        files.map((file) => ocr(file, { languages, ocrType, deskew, rotatePages }))
      }
    >
      {({ item }) => (
        <>
          <Form.TagPicker
            title="Languages"
            placeholder="Choose languages"
            info="Languages that are not installed on the server are ignored."
            {...item("languages")}
          >
            {LANGUAGES.map(([value, title]) => (
              <Form.TagPicker.Item key={value} value={value} title={title} />
            ))}
          </Form.TagPicker>
          <Form.Dropdown title="Pages" {...item("ocrType")}>
            <Form.Dropdown.Item value="skip-text" title="Only Pages without Text" />
            <Form.Dropdown.Item value="force-ocr" title="Every Page" />
          </Form.Dropdown>
          <Form.Checkbox label="Straighten pages" {...item("deskew")} />
          <Form.Checkbox label="Correct page orientation" {...item("rotatePages")} />
        </>
      )}
    </ToolForm>
  );
}
