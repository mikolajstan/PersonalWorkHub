import { Button, Modal, Select, Stack, TextInput } from "@mantine/core";
import { useState } from "react";
import { useNavigate } from "react-router";
import { useCreateClient } from "../../api/clients";
import { useGroups } from "../../api/groups";
import { NewGroupModal } from "./NewGroupModal";
import { FormActions } from "../Buttons";

/** The last option of the group dropdown, which opens the New group form. */
const NEW_GROUP = "new-group";

/** Asks for the essentials (name and group) and opens the new client's page. */
export function NewClientModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const groups = useGroups();
  const createClient = useCreateClient();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [groupId, setGroupId] = useState<string | null>(null);
  const [creatingGroup, setCreatingGroup] = useState(false);

  function submit() {
    if (!name.trim()) return;
    createClient.mutate(
      { name: name.trim(), groupId: groupId ? Number(groupId) : null },
      {
        onSuccess: (client) => {
          setName("");
          setGroupId(null);
          onClose();
          navigate(`/clients/${client.id}`);
        },
      },
    );
  }

  return (
    // The New group form opens on top of this one. The stack keeps only the top one active:
    // Escape and clicks outside close the New group form first.
    <Modal.Stack>
      <Modal opened={opened} onClose={onClose} title="New client" stackId="new-client">
        <form
          onSubmit={(event) => {
            event.preventDefault(); // stay on the page; the app sends the data itself
            submit();
          }}
        >
          <Stack>
            <TextInput
              label="Name"
              placeholder="Acme"
              value={name}
              onChange={(event) => setName(event.currentTarget.value)}
              data-autofocus
              required
            />
            <Select
              label="Group"
              description="Where the work comes from."
              placeholder="No group"
              data={[
                ...(groups.data ?? []).map((g) => ({ value: String(g.id), label: g.name })),
                { value: NEW_GROUP, label: "+ New group" },
              ]}
              value={groupId}
              onChange={(value) => {
                if (value === NEW_GROUP) setCreatingGroup(true);
                else setGroupId(value);
              }}
              clearable
            />
            <FormActions>
              <Button variant="default" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" loading={createClient.isPending} disabled={!name.trim()}>
                Create client
              </Button>
            </FormActions>
          </Stack>
        </form>
      </Modal>
      <NewGroupModal
        stackId="new-group"
        opened={creatingGroup}
        onClose={() => setCreatingGroup(false)}
        onCreated={(group) => setGroupId(String(group.id))}
      />
    </Modal.Stack>
  );
}
