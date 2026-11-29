import { IconUsers } from "@tabler/icons-react";
import { ComingSoon } from "../components/ComingSoon";

export function ClientsPage() {
  return (
    <ComingSoon
      title="Clients"
      step="step 2"
      icon={<IconUsers />}
      features={[
        "Clients sorted into groups: Netivo, My clients, Internal, or your own",
        "Projects under each client, for example one per website",
        "An optional passport on clients and projects: domain, guidelines and custom fields",
        "Every task for a client or project in one place",
      ]}
    />
  );
}
