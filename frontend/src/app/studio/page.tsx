import React, { Suspense } from "react";
import AuthGuard from "@/components/AuthGuard";
import StudioWorkspace from "@/components/StudioWorkspace";

export default function StudioPage() {
  return (
    <AuthGuard>
      <Suspense
        fallback={
          <div className="p-12 text-center text-sm font-semibold text-slate-500">
            Loading DocModify Studio...
          </div>
        }
      >
        <StudioWorkspace />
      </Suspense>
    </AuthGuard>
  );
}
