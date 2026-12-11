export interface LightReport {
  node: string;
  mode: "on" | "off";
}

export interface AMSTray {
  id: string | number;
  tray_type?: string;
  tray_color?: string;
  remain?: number;
}

export interface AMSUnit {
  id?: string | number;
  tray?: AMSTray[];
}

export interface AMSReport {
  ams?: AMSUnit[];
}

export interface PrinterStatus {
  msg?: number;
  gcode_state?: string;
  mc_percent?: number;
  mc_remaining_time?: number;
  layer_num?: number;
  total_layer_num?: number;
  subtask_name?: string;
  nozzle_temper?: number;
  bed_temper?: number;
  lights_report?: number | string | LightReport[];
  ams?: AMSReport | null;
}

export interface SDFile {
  name: string;
  size: number;
  date: Date;
}

export interface PrinterConnection {
  ipAddress: string;
  accessCode: string;
  serialNumber: string;
}

export interface PrinterSettings extends PrinterConnection {
  name: string;
  useAmsDefault: boolean;
}

export interface Printer extends PrinterSettings {
  id: string;
}
