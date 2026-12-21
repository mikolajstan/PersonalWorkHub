import { Select } from "@mantine/core";
import { AGENT_MODELS, type AgentModel } from "@workhub/shared";

const DEFAULT = "default";

const DATA = [
  { value: DEFAULT, label: "Default (claude's own choice)" },
  ...AGENT_MODELS.map((model) => ({
    value: model,
    label: model[0]!.toUpperCase() + model.slice(1),
  })),
];

/**
 * The model a new claude chat starts with: Opus, Sonnet or Haiku, or claude's own default. A
 * smaller model is enough for a small task. `undefined` is the default.
 */
export function AgentModelSelect({
  value,
  onChange,
  description,
}: {
  value: AgentModel | undefined;
  onChange: (model: AgentModel | undefined) => void;
  description?: string;
}) {
  return (
    <Select
      label="Model"
      description={
        description ?? "Which model the agent runs on. Haiku or Sonnet is enough for a small task."
      }
      data={DATA}
      value={value ?? DEFAULT}
      onChange={(next) => onChange(AGENT_MODELS.find((model) => model === next))}
      allowDeselect={false}
      comboboxProps={{ withinPortal: true }}
    />
  );
}
