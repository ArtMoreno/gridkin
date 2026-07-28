import { invoke } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import type { ImportPayload } from "../types/integration";

export async function chooseHealthImportFile(): Promise<string | null> {
  const result = await open({
    multiple: false,
    directory: false,
    filters: [
      {
        name: "Health data",
        extensions: ["zip", "xml", "csv", "json"],
      },
    ],
  });
  return typeof result === "string" ? result : null;
}

export async function parseHealthImport(path: string): Promise<ImportPayload> {
  return invoke<ImportPayload>("parse_health_import", { path });
}

export async function connectStrava(input: {
  clientId: string;
  clientSecret: string;
}): Promise<{ athleteLabel: string }> {
  return invoke("connect_strava", input);
}

export async function syncStrava(input: {
  from: string;
  to: string;
}): Promise<ImportPayload> {
  return invoke("sync_strava", input);
}

export async function hasStravaConnection(): Promise<boolean> {
  return invoke<boolean>("has_strava_connection");
}

export async function disconnectStravaCredential(): Promise<void> {
  await invoke("disconnect_strava");
}
