import ModelList from "./model-list";

export default function SelectFileModel() {
  return (
    <ModelList
      prefKey="fileTranscriptionVoiceModelID"
      pickerURL="spokenly://tab/transcribe"
      pickerTitle="Open Transcribe File in Spokenly"
    />
  );
}
