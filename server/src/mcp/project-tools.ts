import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import {
  type PassportField,
  PassportFieldSchema,
  ProjectCreateSchema,
  ProjectUpdateSchema,
} from "@workhub/shared";
import { logProjectAdded, logProjectUpdate } from "../services/change-log";
import { badRequest } from "../services/errors";
import {
  createProject,
  getProject,
  requireActiveProject,
  updateProject,
} from "../services/projects";
import { id } from "./common";
import { addTool, type McpDeps } from "./tool-runner";
import { passportOf } from "./views";

// The tools that create a project and change it, with its passport: what an agent needs to set up
// a project it planned with the user (Initialize project), and to write down later what it learns,
// such as the repository's address. Like the other tools, they delete nothing.

const create = ProjectCreateSchema.shape;
const update = ProjectUpdateSchema.shape;
/** The most lines a passport holds, as in the API. */
const MAX_LINES = 100;

export function registerProjectTools(server: McpServer, deps: McpDeps, headers: Headers): void {
  const { db } = deps;

  // The passport, described once for both tools.
  const passport = {
    domain: update.domain.describe("Its website, e.g. example.com."),
    workFolder: update.workFolder.describe(
      "The folder on this computer where agents start on its tasks, absolute or starting with ~. It has to exist by then.",
    ),
    guidelines: update.guidelines.describe(
      "Markdown: the goal, known limitations, gaps, decisions and how to work on it. Agents get it with each task.",
    ),
  };
  const line = z.strictObject({
    label: PassportFieldSchema.shape.label.describe('E.g. "Repository".'),
    value: PassportFieldSchema.shape.value.describe(
      "A short fact on one line. Never a password or key: say where it's kept.",
    ),
  });

  addTool(
    server,
    deps,
    headers,
    {
      name: "create_project",
      title: "Create a project",
      description:
        "Add a project to a client, with its passport. Look with get_client first: a second one with the same name isn't refused.",
      input: z.strictObject({
        clientId: id.describe("The client's id (list_clients)."),
        name: create.name.describe("The project's name."),
        ...passport,
        passport: z.array(line).max(MAX_LINES).optional().describe("Its other details."),
      }),
      writes: { idempotent: false },
    },
    ({ passport: lines, ...input }) => {
      const project = createProject(db, { ...input, passportFields: lines });
      logProjectAdded(project);
      return { id: project.id, name: project.name, clientId: project.clientId };
    },
  );

  addTool(
    server,
    deps,
    headers,
    {
      name: "update_project",
      title: "Update a project",
      description:
        "Change a project's name or passport. Only what you send changes; null clears a field. Answers its passport, without the guidelines.",
      input: z.strictObject({
        id: id.describe("The project's id (list_clients)."),
        name: update.name.describe("A new name."),
        ...passport,
        guidelines: update.guidelines.describe(
          "Markdown, the whole text: it replaces what's there, so read that first (get_client).",
        ),
        passport: z
          .array(line)
          .max(MAX_LINES)
          .optional()
          .describe("Details to add, or to change by their label. The others stay."),
      }),
      writes: { idempotent: true },
    },
    ({ id: projectId, passport: lines, ...input }) => {
      if (!lines?.length && Object.values(input).every((value) => value === undefined)) {
        badRequest("nothing_to_change", "Send at least one field to change, besides id.");
      }
      requireActiveProject(db, projectId);
      const before = getProject(db, projectId);
      const project = updateProject(db, projectId, {
        ...input,
        passportFields: lines && mergeLines(before.passportFields, lines),
      });
      logProjectUpdate(before, project);
      return {
        id: project.id,
        name: project.name,
        ...passportOf({ ...project, guidelines: null }),
      };
    },
  );
}

/**
 * A passport with these lines added, or changed where the label is there already, whatever the
 * letter case. Labels can repeat in the app, and then it isn't clear which line is meant.
 */
function mergeLines(current: PassportField[], sent: PassportField[]): PassportField[] {
  const same = (a: PassportField, b: PassportField) =>
    a.label.trim().toLowerCase() === b.label.trim().toLowerCase();
  const merged = [...current];
  for (const line of sent) {
    if (sent.filter((each) => same(each, line)).length > 1) {
      badRequest(
        "label_repeated",
        `"${line.label}" is there more than once. Send each label once.`,
      );
    }
    const places = merged.flatMap((each, index) => (same(each, line) ? [index] : []));
    if (places.length > 1) {
      badRequest(
        "label_repeated",
        `The passport has ${places.length} lines labelled "${line.label}", so it isn't clear which one to change. Ask the user to tell them apart on the project's page.`,
      );
    }
    if (places.length === 1) merged[places[0]!] = { ...merged[places[0]!]!, value: line.value };
    else merged.push(line);
  }
  if (merged.length > MAX_LINES) {
    badRequest("too_many_lines", `A passport holds at most ${MAX_LINES} details.`);
  }
  return merged;
}
