import { Suspense } from "react";
import { ExplorarProximosView } from "@/components/dashboard-explorador/ExplorarProximosView";
import Carregamento from "@/components/carregamento/Carregamento";

export default function ProcurarClinicasExploradorPage() {
  return (
    <Suspense fallback={<Carregamento titulo="Carregando clínicas" descricao="Buscando clínicas parceiras na sua região..." />}>
      <ExplorarProximosView abaPadrao="clinicas" />
    </Suspense>
  );
}
