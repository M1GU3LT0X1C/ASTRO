import { PetDetalheView } from "@/components/adocao-detalhes/PetDetalheView";

export default async function PetExploradorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <PetDetalheView id={id} modo="explorador" />;
}
