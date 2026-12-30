import { useEffect, useState, useRef } from "react";
import mqtt, { IClientOptions, MqttClient } from "mqtt";
import { PrinterConnection, PrinterStatus } from "./types";
import { mqttHost } from "./cloud";
import { MQTT_CONFIG, SEQUENCE_IDS } from "./constants";

function connectPrinter(
  printer: PrinterConnection,
  options: Pick<IClientOptions, "reconnectPeriod" | "connectTimeout"> = {},
) {
  if (printer.connection === "cloud") {
    if (!printer.cloud) throw new Error("Sign in to Bambu Cloud to reach this printer.");
    return mqtt.connect(`mqtts://${mqttHost(printer.cloud.region)}:${MQTT_CONFIG.PORT}`, {
      ...options,
      username: printer.cloud.username,
      password: printer.cloud.token,
    });
  }
  return mqtt.connect(`mqtts://${printer.ipAddress}:${MQTT_CONFIG.PORT}`, {
    ...options,
    username: MQTT_CONFIG.USERNAME,
    password: printer.accessCode,
    // Bambu Lab printers use self-signed certificates on the local network.
    rejectUnauthorized: false,
  });
}

export async function withPrinterConnection(printer: PrinterConnection, run: (client: MqttClient) => Promise<void>) {
  const client = connectPrinter(printer, { reconnectPeriod: 0, connectTimeout: MQTT_CONFIG.CONNECTION_TIMEOUT_MS });
  try {
    await new Promise<void>((resolve, reject) => {
      client.once("connect", () => resolve());
      client.on("error", reject);
      client.once("close", () => reject(new Error("Printer disconnected")));
    });
    await run(client);
  } finally {
    await client.endAsync(!client.connected);
  }
}

export function requestFullStatus(client: MqttClient, serialNumber: string) {
  client.publish(
    `device/${serialNumber}/request`,
    JSON.stringify({
      pushing: { sequence_id: SEQUENCE_IDS.PUSH_ALL, command: "pushall", version: 1, push_target: 1 },
    }),
  );
}

export function parsePrinterStatus(message: Buffer): PrinterStatus | undefined {
  try {
    return JSON.parse(message.toString())?.print;
  } catch {
    return undefined;
  }
}

export interface ReadPrinterStatusOptions {
  waitForFullReport?: boolean;
}

export async function readPrinterStatus(
  printer: PrinterConnection,
  { waitForFullReport = false }: ReadPrinterStatusOptions = {},
): Promise<PrinterStatus | undefined> {
  let client: MqttClient;
  try {
    client = connectPrinter(printer, { reconnectPeriod: 0 });
  } catch {
    return undefined;
  }

  return new Promise((resolve) => {
    const reportTopic = `device/${printer.serialNumber}/report`;
    let finished = false;
    let lastDelta: PrinterStatus | undefined;
    const timeout = setTimeout(() => finish(), MQTT_CONFIG.CONNECTION_TIMEOUT_MS);

    function finish(status = lastDelta) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      client.end(true);
      resolve(status);
    }

    client.on("error", () => finish());
    client.once("close", () => finish());
    client.on("message", (topic, message) => {
      if (topic !== reportTopic) return;
      const status = parsePrinterStatus(message);
      if (typeof status?.gcode_state !== "string") return;
      if (waitForFullReport && status.msg === 1) {
        lastDelta = status;
        return;
      }
      finish(status);
    });
    client.once("connect", () => {
      client.subscribe(reportTopic, (error) => {
        if (error) finish();
        else if (!finished) requestFullStatus(client, printer.serialNumber);
      });
    });
  });
}

export interface UseMQTTOptions {
  onConnect?: (client: MqttClient) => void;
  onMessage?: (topic: string, message: Buffer) => void;
  subscribeToReports?: boolean;
  pushAllOnConnect?: boolean;
}

export function useMQTT(printer: PrinterConnection, options: UseMQTTOptions = {}) {
  const { onConnect, onMessage, subscribeToReports = true, pushAllOnConnect = false } = options;

  const [client, setClient] = useState<MqttClient | null>(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const clientRef = useRef<MqttClient | null>(null);
  const onConnectRef = useRef(onConnect);
  const onMessageRef = useRef(onMessage);

  // Keep callbacks refs up to date
  useEffect(() => {
    onConnectRef.current = onConnect;
    onMessageRef.current = onMessage;
  }, [onConnect, onMessage]);

  useEffect(() => {
    setIsConnecting(true);

    let mqttClient: MqttClient;
    try {
      mqttClient = connectPrinter(printer);
    } catch {
      setIsConnecting(false);
      return;
    }

    mqttClient.on("connect", () => {
      setIsConnected(true);
      setIsConnecting(false);

      if (subscribeToReports) {
        mqttClient.subscribe(`device/${printer.serialNumber}/report`, (error) => {
          if (!error && pushAllOnConnect && mqttClient.connected) requestFullStatus(mqttClient, printer.serialNumber);
        });
      } else if (pushAllOnConnect) {
        requestFullStatus(mqttClient, printer.serialNumber);
      }

      onConnectRef.current?.(mqttClient);
    });

    mqttClient.on("error", () => {
      mqttClient.end();
      setIsConnected(false);
      setIsConnecting(false);
    });

    if (onMessageRef.current) {
      mqttClient.on("message", (topic, message) => {
        onMessageRef.current?.(topic, message);
      });
    }

    setClient(mqttClient);
    clientRef.current = mqttClient;

    return () => {
      if (mqttClient) {
        mqttClient.end();
      }
    };
  }, [
    printer.ipAddress,
    printer.accessCode,
    printer.serialNumber,
    printer.cloud?.token,
    subscribeToReports,
    pushAllOnConnect,
  ]);

  const waitForConnection = async (): Promise<boolean> => {
    if (isConnected && clientRef.current?.connected) return true;
    let attempts = 0;
    while (attempts < MQTT_CONFIG.MAX_CONNECTION_ATTEMPTS) {
      await new Promise((resolve) => setTimeout(resolve, MQTT_CONFIG.CONNECTION_CHECK_INTERVAL_MS));
      attempts++;
      if (clientRef.current?.connected) {
        setIsConnected(true);
        return true;
      }
    }
    return false;
  };

  return {
    client,
    isConnected,
    isConnecting,
    waitForConnection,
  };
}
