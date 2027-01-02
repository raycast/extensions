import { getCardById, listFolders, listTags } from "./api";
import { teakAtom, teakAtomFamily } from "./atoms";

export const foldersAtom = teakAtom(listFolders);

export const tagsAtom = teakAtom(listTags);

export const cardAtom = teakAtomFamily((cardId: string) => getCardById(cardId));
