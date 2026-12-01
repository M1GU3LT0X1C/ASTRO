import { Suspense } from "react";
import { ExplorarProximosView } from "@/components/dashboard-explorador/ExplorarProximosView";

export default function ExplorarProximosPage() {
  return (
    <Suspense fallback={<p>Carregando Astros e clínicas próximos...</p>}>
      <ExplorarProximosView />
    </Suspense>
  );
}
