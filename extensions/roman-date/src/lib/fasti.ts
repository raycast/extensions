import type { CivilDate } from "./roman-calendar";

// Attested day statuses, by usual day number. A dash marks a day with no recorded status.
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

export function fasti({ month, day }: CivilDate) {
  const meanings: Record<string, string> = {
    F: "fastus · judicial proceedings allowed",
    N: "nefastus · judicial proceedings prohibited",
    C: "comitialis · assemblies allowed",
    NP: "religious day · exact meaning of NP debated",
    EN: "day divided into permitted and prohibited periods for judicial proceedings",
  };
  const memories: Record<number, string> = {
    101: "Consuls take office from 153 BCE onward",
    109: "Agonalia",
    111: "Carmentalia",
    115: "Carmentalia",
    215: "Lupercalia · purification rites",
    221: "Feralia · honoring the dead",
    223: "Terminalia · festival of boundary stones",
    301: "Matronalia",
    315: "Assassination of Caesar in 44 BCE",
    317: "Liberalia",
    319: "Quinquatrus",
    412: "Start of the games of Ceres",
    419: "Cerialia",
    421: "Parilia · legendary founding of Rome in 753 BCE",
    425: "Robigalia",
    509: "Lemuria",
    511: "Lemuria",
    513: "Lemuria",
    609: "Vestalia",
    611: "Matralia",
    723: "Neptunalia",
    821: "Consualia",
    823: "Volcanalia",
    902: "Battle of Actium in 31 BCE",
    1015: "October Horse",
    1019: "Armilustrium",
    1113: "Banquet of Jupiter",
    1217: "Saturnalia · opening day",
    1219: "Opalia",
    1221: "Divalia",
    1223: "Larentalia",
  };

  const offset = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][month - 1];
  const code = statusRows[month - 1][day - 1];
  const letter = "ABCDEFGH"[(offset + day - 1) % 8];
  return {
    event: memories[month * 100 + day],
    status: meanings[code] ? code + " · " + meanings[code] : "Status unknown",
    cycle: month === 2 && day === 29 ? "Intercalary day" : "Nundinal letter " + letter,
  };
}
