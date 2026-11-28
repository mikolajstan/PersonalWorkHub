import { Anchor, Stack, Text, Title } from "@mantine/core";
import { Link } from "react-router";

export function NotFoundPage() {
  return (
    <Stack gap="xs">
      <Title order={2}>Page not found</Title>
      <Text c="dimmed">There's nothing at this address.</Text>
      <Anchor component={Link} to="/tasks">
        Go to your tasks
      </Anchor>
    </Stack>
  );
}
