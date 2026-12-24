import type { ReactNode } from "react";
import { requireUser } from "@/lib/require-auth";

export default async function WorkspaceLayout({ children }: { children: ReactNode }) {
  await requireUser();
  return children;
}
