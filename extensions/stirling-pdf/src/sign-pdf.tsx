import { Form, getPreferenceValues } from "@raycast/api";
import { ToolForm, type ToolValues } from "./components/ToolForm";
import { filterFiles } from "./lib/finder";
import { sign, type Certificate } from "./lib/tools";
import { isPositiveInteger } from "./lib/validation";

interface Values extends ToolValues {
  certType: string;
  keystore: string[];
  certificate: string[];
  privateKey: string[];
  password: string;
  visible: boolean;
  page: string;
  reason: string;
  location: string;
}

const KEYSTORE_TYPES = [".p12", ".pfx"];
const PEM_TYPES = [".pem", ".crt", ".cer", ".key"];

function oneFile(files: string[] | undefined, extensions: string[]): boolean {
  return filterFiles(files ?? [], extensions).length === 1;
}

function certificateOf(values: Values): Certificate {
  if (values.certType === "PKCS12") {
    return { type: "PKCS12", keystore: values.keystore[0], password: values.password };
  }
  if (values.certType === "PEM") {
    return {
      type: "PEM",
      certificate: values.certificate[0],
      privateKey: values.privateKey[0],
      password: values.password,
    };
  }
  return { type: "SERVER" };
}

export default function Command() {
  const isCloud = getPreferenceValues<Preferences>().backend === "cloud";

  return (
    <ToolForm<Values>
      submitTitle="Sign PDF"
      progressTitle="Signing PDF"
      initialValues={{
        certType: "PKCS12",
        keystore: [],
        certificate: [],
        privateKey: [],
        password: "",
        visible: true,
        page: "1",
        reason: "",
        location: "",
      }}
      validate={(values) => ({
        keystore:
          values.certType === "PKCS12" && !oneFile(values.keystore, KEYSTORE_TYPES)
            ? "Choose a .p12 or .pfx"
            : undefined,
        certificate:
          values.certType === "PEM" && !oneFile(values.certificate, PEM_TYPES) ? "Choose a .pem or .crt" : undefined,
        privateKey:
          values.certType === "PEM" && !oneFile(values.privateKey, PEM_TYPES) ? "Choose a .pem or .key" : undefined,
        page: values.visible && !isPositiveInteger(values.page) ? "Whole number" : undefined,
      })}
      buildRequests={(values) =>
        values.files.map((file) =>
          sign(file, certificateOf(values), {
            visible: values.visible,
            page: Number(values.page),
            reason: values.reason,
            location: values.location,
          }),
        )
      }
    >
      {({ values, item }) => (
        <>
          <Form.Dropdown title="Certificate" {...item("certType")}>
            <Form.Dropdown.Item value="PKCS12" title="My Certificate (.p12 / .pfx)" />
            <Form.Dropdown.Item value="PEM" title="My Certificate and Key (.pem)" />
            <Form.Dropdown.Item value="SERVER" title="Server Certificate" />
          </Form.Dropdown>
          {values.certType === "PKCS12" && (
            <Form.FilePicker
              title="Certificate File"
              allowMultipleSelection={false}
              canChooseDirectories={false}
              {...item("keystore")}
            />
          )}
          {values.certType === "PEM" && (
            <>
              <Form.FilePicker
                title="Certificate"
                allowMultipleSelection={false}
                canChooseDirectories={false}
                {...item("certificate")}
              />
              <Form.FilePicker
                title="Private Key"
                allowMultipleSelection={false}
                canChooseDirectories={false}
                {...item("privateKey")}
              />
            </>
          )}
          {values.certType === "SERVER" ? (
            <Form.Description text="Signs with the server's own certificate: the signer shown is the server's organization, not you." />
          ) : (
            <Form.PasswordField title="Certificate Password" placeholder="Leave empty if none" {...item("password")} />
          )}
          <Form.Checkbox title="Signature" label="Show a signature box" {...item("visible")} />
          {values.visible && <Form.TextField title="Page" placeholder="1" {...item("page")} />}
          <Form.TextField title="Reason" placeholder="Optional" {...item("reason")} />
          <Form.TextField title="Location" placeholder="Optional" {...item("location")} />
          <Form.Description
            text={
              isCloud && values.certType !== "SERVER"
                ? "Sign last: later changes invalidate the signature. With Stirling Cloud, your certificate and its password are sent to Stirling."
                : "Sign last: later changes invalidate the signature."
            }
          />
        </>
      )}
    </ToolForm>
  );
}
