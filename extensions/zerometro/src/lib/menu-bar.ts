import { LaunchType, launchCommand } from "@raycast/api";

/** Atualiza o timer da barra de menus agora, sem esperar o próximo minuto. */
export async function refreshMenuBar(): Promise<void> {
  try {
    await launchCommand({ name: "current-session", type: LaunchType.Background });
  } catch {
    // Comando desativado pela pessoa: nada a atualizar.
  }
}
