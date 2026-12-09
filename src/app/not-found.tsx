import { DocumentShell } from "@/components/layout/document-shell";
import { NotFoundCard } from "@/components/layout/not-found-card";

export default function NotFound() {
  return (
    <DocumentShell lang="en">
      <NotFoundCard fullViewport />
    </DocumentShell>
  );
}
