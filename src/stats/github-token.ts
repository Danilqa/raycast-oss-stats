import { getPreferenceValues } from "@raycast/api";

export function readGitHubToken(): string | undefined {
  const token = getPreferenceValues<Preferences>().githubToken?.trim();
  return token ? token : undefined;
}
