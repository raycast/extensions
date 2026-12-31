import { Icon } from "@raycast/api";

/* Severity Metadata shared by the widgets */
interface SeverityMeta {
  /* Zabbix Severity Value (0-5) */
  value: number;
  /* Full Name, used as counter tile subtitle */
  name: string;
  /* Color shared with the Problems list accessories */
  color: string;
  /* Severity Icon */
  icon: Icon;
}

/* Severity Metadata ordered by severity value */
const SeverityMetas: SeverityMeta[] = [
  {
    value: 0,
    name: "Not Classified",
    color: "#97AAB3",
    icon: Icon.Info,
  },
  {
    value: 1,
    name: "Information",
    color: "#7499FF",
    icon: Icon.Info,
  },
  {
    value: 2,
    name: "Warning",
    color: "#FFC859",
    icon: Icon.Warning,
  },
  {
    value: 3,
    name: "Average",
    color: "#FFA059",
    icon: Icon.Warning,
  },
  {
    value: 4,
    name: "High",
    color: "#E9765A",
    icon: Icon.XMarkCircle,
  },
  {
    value: 5,
    name: "Disaster",
    color: "#E45959",
    icon: Icon.XMarkCircle,
  },
];

/* Get Severity Metadata by severity value */
export function GetSeverityMeta(severity: number): SeverityMeta {
  return SeverityMetas.at(severity) ?? SeverityMetas[0]!;
}
