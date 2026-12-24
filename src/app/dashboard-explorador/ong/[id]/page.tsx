import { OngDetalheView } from "@/components/adocao-detalhes/OngDetalheView";

export default async function OngExploradorPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OngDetalheView id={id} modo="explorador" />;
}
