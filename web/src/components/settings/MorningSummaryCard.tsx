import { Button, Card, Group, Switch, Text, Title } from "@mantine/core";
import { useState } from "react";
import {
  isMorningSummaryOn,
  setMorningSummaryOn,
  useShowMorningSummary,
} from "../../alerts/MorningSummary";
import { showApiError } from "../../api/mutation";

/** Settings > App: the once-a-day summary pop-up. Kept in this browser, like the look. */
export function MorningSummaryCard() {
  const [on, setOn] = useState(isMorningSummaryOn);
  const [loading, setLoading] = useState(false);
  const show = useShowMorningSummary();

  const preview = () => {
    setLoading(true);
    show(true)
      .catch(showApiError)
      .finally(() => setLoading(false));
  };

  return (
    <Card withBorder padding="md">
      <Title order={4}>Morning summary</Title>
      <Text size="sm" c="dimmed" mt={4} mb="sm">
        Once a day, the first time you open the app: tasks due today, overdue and stuck, and timers
        still running from an earlier day. This browser only; another computer keeps its own choice.
      </Text>
      <Group gap="md">
        <Switch
          label="Show the summary"
          checked={on}
          onChange={(event) => {
            setOn(event.currentTarget.checked);
            setMorningSummaryOn(event.currentTarget.checked);
          }}
        />
        <Button size="xs" variant="default" loading={loading} onClick={preview}>
          Show it now
        </Button>
      </Group>
    </Card>
  );
}
