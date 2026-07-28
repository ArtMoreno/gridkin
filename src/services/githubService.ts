import { invoke } from "@tauri-apps/api/core";
import type { GithubSyncPayload } from "../types/github";

export async function saveGithubToken(token: string): Promise<void> {
  await invoke("save_github_token", { token });
}

export async function hasGithubToken(): Promise<boolean> {
  return invoke<boolean>("has_github_token");
}

export async function deleteGithubToken(): Promise<void> {
  await invoke("delete_github_token");
}

export async function syncGithubContributions(input: {
  login: string;
  from: string;
  to: string;
}): Promise<GithubSyncPayload> {
  return invoke<GithubSyncPayload>("sync_github_contributions", input);
}
