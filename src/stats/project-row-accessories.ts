import type { Color, Image } from "@raycast/api";
import { Icon } from "@raycast/api";
import type { ProjectRow } from "./project-rows";

/** Fits both `List.Item.Accessory` and `Widget.Accessory`. */
export interface ProjectRowAccessory {
  icon: Image.ImageLike;
  text?: string;
  tooltip: string;
}

/** A warning when the row is stale, then its stars and downloads, as Manage Projects and the widget show them. */
export function projectRowAccessories(row: ProjectRow, warningTint: Color.ColorLike): ProjectRowAccessory[] {
  const accessories: ProjectRowAccessory[] = [];
  if (row.staleNote) {
    accessories.push({ icon: { source: Icon.Warning, tintColor: warningTint }, tooltip: row.staleNote });
  }
  if (row.stars) {
    accessories.push({ icon: Icon.Star, text: row.stars.text, tooltip: row.stars.tooltip });
  }
  if (row.downloads) {
    accessories.push({ icon: Icon.Download, text: row.downloads.text, tooltip: row.downloads.tooltip });
  }
  return accessories;
}
