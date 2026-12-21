import type { CivilDate } from "./roman-calendar";

// Statuts attestés, par numéro de jour usuel. Un tiret indique une donnée non reprise.
const statusRows = [
  "F F C - F F C C NP EN NP - NP EN NP C C C C C C C C C C C C C C - -",
  "N N N N N N N N N N N N - N - EN - C C C - C NP N C EN NP C - - -",
  "NP F C C C - F F C C C C EN - NP F NP C NP C C N NP - C C C C C C C",
  "F F C - N N N N N N N - NP N NP N N N NP N NP N F C NP C C C C C -",
  "F F C C C - F F - C - C - - NP F C C C C NP N NP - C C C C C C C",
  "N F C C N N - - - N - N - - - - - - - - - - - - - - - - - C -",
  "N N N N NP N N - N C C C C C NP F C - NP C NP C NP N NP C C C C C C",
  "- - - - - - - - - - - - - - C C NP C F C NP EN NP - NP C NP C C C C",
  "F F C - F F C C C C C - NP - N C C N C C C C C C C C C C C C -",
  "N F C C - - F F C C NP C NP - NP F C C - C C C C C C C C C C C C",
  "F F C - F F C C C C C - NP - C C C C C C C C C C C C C C C - -",
  "N N N - F F C C C C NP - NP F NP C NP C NP C NP C NP C C C C C C C C",
].map((row) => row.split(" "));

export function fasti({ month, day }: CivilDate, language: "fr" | "en" = "fr") {
  const t = (en: string, fr: string) => (language === "en" ? en : fr);
  const meanings: Record<string, string> = {
    F: t("fastus · judicial proceedings allowed", "faste · activité judiciaire permise"),
    N: t("nefastus · judicial proceedings prohibited", "néfaste · activité judiciaire interdite"),
    C: t("comitialis · assemblies allowed", "comitial · assemblées possibles"),
    NP: t("religious day · exact meaning of NP debated", "jour religieux · sens précis de NP discuté"),
    EN: t(
      "day divided into permitted and prohibited periods for judicial proceedings",
      "jour partagé entre périodes fastes et néfastes",
    ),
  };
  const memories: Record<number, string> = {
    101: t("Consuls take office from 153 BCE onward", "Entrée en charge des consuls à partir de 153 av. J.-C."),
    109: "Agonalia",
    111: "Carmentalia",
    115: "Carmentalia",
    215: t("Lupercalia · purification rites", "Lupercalia · rites de purification"),
    221: t("Feralia · honoring the dead", "Feralia · hommage aux morts"),
    223: t("Terminalia · festival of boundary stones", "Terminalia · fête des bornes"),
    301: "Matronalia",
    315: t("Assassination of Caesar in 44 BCE", "Assassinat de César en 44 av. J.-C."),
    317: "Liberalia",
    319: "Quinquatrus",
    412: t("Start of the games of Ceres", "Début des jeux de Cérès"),
    419: "Cerialia",
    421: t(
      "Parilia · legendary founding of Rome in 753 BCE",
      "Parilia · fondation légendaire de Rome en 753 av. J.-C.",
    ),
    425: "Robigalia",
    509: "Lemuria",
    511: "Lemuria",
    513: "Lemuria",
    609: "Vestalia",
    611: "Matralia",
    723: "Neptunalia",
    821: "Consualia",
    823: "Volcanalia",
    902: t("Battle of Actium in 31 BCE", "Bataille d’Actium en 31 av. J.-C."),
    1015: t("October Horse", "Cheval d’octobre"),
    1019: "Armilustrium",
    1113: t("Banquet of Jupiter", "Banquet de Jupiter"),
    1217: t("Saturnalia · opening day", "Saturnalia · début des Saturnales"),
    1219: "Opalia",
    1221: "Divalia",
    1223: "Larentalia",
  };

  const offset = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][month - 1];
  const code = statusRows[month - 1][day - 1];
  const letter = "ABCDEFGH"[(offset + day - 1) % 8];
  return {
    event: memories[month * 100 + day],
    status: meanings[code] ? code + " · " + meanings[code] : t("Status unknown", "Statut non renseigné"),
    cycle:
      month === 2 && day === 29
        ? t("Intercalary day", "Jour intercalaire")
        : t("Nundinal letter ", "Lettre nundinale ") + letter,
  };
}
