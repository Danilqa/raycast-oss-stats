import { Widget } from "@raycast/api";

export default function ProjectStats() {
  return (
    <Widget.List layout="rows" isLoading={false}>
      <Widget.EmptyState title="No Projects" subtitle="Add one with Add Project" />
    </Widget.List>
  );
}
