import { EmptyState, List, Paper, Stack, Text, Title } from "@mantine/core";
import type { ReactNode } from "react";

interface ComingSoonProps {
  title: string;
  step: string;
  icon: ReactNode;
  features: string[];
}

/** Placeholder for pages that are planned but not built yet. */
export function ComingSoon({ title, step, icon, features }: ComingSoonProps) {
  return (
    <Stack maw={640}>
      <Title order={2}>{title}</Title>
      <Paper withBorder p="lg">
        <EmptyState icon={icon} title={`Coming in ${step}`} align="left">
          <Text size="sm" c="dimmed" mb="xs">
            What this page will do:
          </Text>
          <List size="sm" spacing={4}>
            {features.map((feature) => (
              <List.Item key={feature}>{feature}</List.Item>
            ))}
          </List>
        </EmptyState>
      </Paper>
    </Stack>
  );
}
