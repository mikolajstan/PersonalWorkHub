import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTestApp } from "./helpers";

let test: ReturnType<typeof createTestApp>;
beforeEach(() => {
  test = createTestApp();
});
afterEach(() => test.sqlite.close());

const api = () => request(test.app);

describe("groups", () => {
  it("lists the default groups in order", async () => {
    const res = await api().get("/api/groups").expect(200);
    expect(res.body.items.map((g: { name: string }) => g.name)).toEqual([
      "Netivo",
      "My clients",
      "Internal",
    ]);
    expect(res.body.total).toBe(3);
  });

  it("starts with Internal in orange, so gray stays free for tasks without a group", async () => {
    const res = await api().get("/api/groups").expect(200);
    expect(res.body.items.map((g: { color: string }) => g.color)).toEqual([
      "blue",
      "teal",
      "orange",
    ]);
  });

  it("gives a new group the first colour from the order that no group has yet", async () => {
    const first = await api().post("/api/groups").send({ name: "Agency X" }).expect(201);
    expect(first.body.color).toBe("grape");
    // A deleted group's colour is free again.
    await api().delete(`/api/groups/${first.body.id}`).expect(200);
    const second = await api().post("/api/groups").send({ name: "Agency Y" }).expect(201);
    expect(second.body.color).toBe("grape");
    // A colour picked by hand is kept.
    const third = await api().post("/api/groups").send({ name: "Agency Z", color: "red" });
    expect(third.body.color).toBe("red");
  });

  it("takes any colour as hex, and keeps it in lowercase", async () => {
    const group = await api().post("/api/groups").send({ name: "Agency X", color: "#3A7BD5" });
    expect(group.status).toBe(201);
    expect(group.body.color).toBe("#3a7bd5");
    const tag = await api().post("/api/tags").send({ name: "SEO", color: "#FF8800" }).expect(201);
    expect(tag.body.color).toBe("#ff8800");
    await api().patch(`/api/tags/${tag.body.id}`).send({ color: "teal" }).expect(200);

    for (const color of ["#3a7bd", "3a7bd5", "#3a7bd5ff", "purple", "#ggggggg"]) {
      const res = await api().patch(`/api/groups/${group.body.id}`).send({ color });
      expect(res.status, color).toBe(400);
    }
  });

  it("refuses a second group with the same name, whatever the letter case", async () => {
    const res = await api().post("/api/groups").send({ name: "NETIVO" }).expect(409);
    expect(res.body.error.code).toBe("group_exists");
  });

  it("marks a group as deleted, hides it, and restores it", async () => {
    const created = await api().post("/api/groups").send({ name: "Agency X", color: "grape" });
    expect(created.status).toBe(201);
    expect(created.body).toMatchObject({ name: "Agency X", color: "grape", position: 4 });
    const id = created.body.id;

    const deleted = await api().delete(`/api/groups/${id}`).expect(200);
    expect(deleted.body.deletedAt).not.toBeNull();
    const visible = await api().get("/api/groups");
    expect(visible.body.items.map((g: { id: number }) => g.id)).not.toContain(id);
    const all = await api().get("/api/groups?includeDeleted=true");
    expect(all.body.items.map((g: { id: number }) => g.id)).toContain(id);

    // Creating it again brings the same group back instead of making a duplicate.
    const again = await api().post("/api/groups").send({ name: "agency x" }).expect(201);
    expect(again.body).toMatchObject({ id, name: "agency x", deletedAt: null });
  });
});

describe("clients", () => {
  it("creates a client with a passport and returns it", async () => {
    const res = await api()
      .post("/api/clients")
      .send({
        name: "Acme",
        groupId: 1,
        domain: "acme.com",
        guidelines: "Always **email** Anna first.",
        passportFields: [
          { label: "Hosting", value: "OVH" },
          { label: "CMS", value: "WordPress" },
        ],
      })
      .expect(201);

    expect(res.body).toMatchObject({
      name: "Acme",
      groupId: 1,
      domain: "acme.com",
      passportFields: [
        { label: "Hosting", value: "OVH" },
        { label: "CMS", value: "WordPress" },
      ],
      projectCount: 0,
      openTaskCount: 0,
      deletedAt: null,
    });
  });

  it("updates only what was sent, and replaces passport fields as a whole", async () => {
    const { body: client } = await api()
      .post("/api/clients")
      .send({ name: "Acme", domain: "acme.com", passportFields: [{ label: "A", value: "1" }] });

    const res = await api()
      .patch(`/api/clients/${client.id}`)
      .send({ passportFields: [{ label: "B", value: "2" }], domain: "  " })
      .expect(200);

    expect(res.body).toMatchObject({
      name: "Acme",
      domain: null, // blank text is stored as "nothing"
      passportFields: [{ label: "B", value: "2" }],
    });
  });

  it("keeps a work folder for agents on a client and on a project, blank meaning none", async () => {
    const { body: client } = await api()
      .post("/api/clients")
      .send({ name: "Acme", workFolder: " ~/work/acme " })
      .expect(201);
    expect(client.workFolder).toBe("~/work/acme");
    const { body: project } = await api()
      .post("/api/projects")
      .send({ clientId: client.id, name: "Shop" })
      .expect(201);
    expect(project.workFolder).toBeNull();

    await api()
      .patch(`/api/projects/${project.id}`)
      .send({ workFolder: "~/work/shop" })
      .expect(200);
    expect((await api().get(`/api/projects/${project.id}`)).body.workFolder).toBe("~/work/shop");
    // Leaving it out keeps it; sending it blank clears it.
    await api().patch(`/api/projects/${project.id}`).send({ name: "Shop 2" }).expect(200);
    expect((await api().get(`/api/projects/${project.id}`)).body.workFolder).toBe("~/work/shop");
    await api().patch(`/api/clients/${client.id}`).send({ workFolder: "  " }).expect(200);
    expect((await api().get(`/api/clients/${client.id}`)).body.workFolder).toBeNull();
  });

  it("won't put a client in a deleted group", async () => {
    await api().delete("/api/groups/2").expect(200);
    const res = await api().post("/api/clients").send({ name: "Acme", groupId: 2 }).expect(400);
    expect(res.body.error.code).toBe("group_deleted");
  });

  it("counts projects and open tasks", async () => {
    const { body: client } = await api().post("/api/clients").send({ name: "Acme" });
    await api().post("/api/projects").send({ clientId: client.id, name: "Site" }).expect(201);
    await api().post("/api/tasks").send({ title: "One", clientId: client.id }).expect(201);
    await api().post("/api/tasks").send({ title: "Two", clientId: client.id, status: "done" });

    const res = await api().get(`/api/clients/${client.id}`).expect(200);
    expect(res.body).toMatchObject({ projectCount: 1, openTaskCount: 1 });
  });

  // With one client, its id, its project's id and its task's id are all 1, so a count that
  // compared the wrong ids would still look right. Here no ids line up.
  it("counts each client's own projects, open tasks and tags when ids don't line up", async () => {
    await api().post("/api/clients").send({ name: "A" });
    const { body: b } = await api().post("/api/clients").send({ name: "B" });
    const { body: c } = await api().post("/api/clients").send({ name: "C" });
    const { body: site } = await api().post("/api/projects").send({ clientId: c.id, name: "Site" });
    await api().post("/api/projects").send({ clientId: c.id, name: "Shop" });
    await api().post("/api/projects").send({ clientId: b.id, name: "Blog" });
    await api()
      .post("/api/tasks")
      .send({ title: "C1", projectId: site.id, tags: ["SEO"] });
    await api()
      .post("/api/tasks")
      .send({ title: "C2", clientId: c.id, tags: ["SEO"] });
    await api().post("/api/tasks").send({ title: "B1", clientId: b.id });

    const counts = (await api().get("/api/clients")).body.items
      .filter((x: { builtIn: boolean }) => !x.builtIn)
      .map((x: { name: string; projectCount: number; openTaskCount: number }) => [
        x.name,
        x.projectCount,
        x.openTaskCount,
      ]);
    expect(counts).toEqual([
      ["A", 0, 0],
      ["B", 1, 1],
      ["C", 2, 2],
    ]);

    const projects = (await api().get(`/api/projects?clientId=${c.id}`)).body.items;
    expect(
      projects.map((p: { name: string; openTaskCount: number }) => [p.name, p.openTaskCount]),
    ).toEqual([
      ["Shop", 0],
      ["Site", 1],
    ]);

    const tags = (await api().get("/api/tags")).body.items;
    expect(tags).toMatchObject([{ name: "SEO", taskCount: 2 }]);
  });

  it("hides a deleted client and its projects, and keeps everything for a restore", async () => {
    const { body: client } = await api().post("/api/clients").send({ name: "Acme" });
    await api().post("/api/projects").send({ clientId: client.id, name: "Site" });

    await api().delete(`/api/clients/${client.id}`).expect(200);
    const listed = (await api().get("/api/clients")).body.items.map((c: { id: number }) => c.id);
    expect(listed).not.toContain(client.id);
    expect((await api().get("/api/projects")).body.total).toBe(0);
    const stillThere = await api().get(`/api/clients/${client.id}`).expect(200);
    expect(stillThere.body.deletedAt).not.toBeNull();

    const projectRes = await api().post("/api/projects").send({ clientId: client.id, name: "New" });
    expect(projectRes.status).toBe(400);
    expect(projectRes.body.error.code).toBe("client_deleted");

    await api().post(`/api/clients/${client.id}/restore`).expect(200);
    expect((await api().get("/api/projects")).body.total).toBe(1);
  });

  it("answers 404 for a client that doesn't exist", async () => {
    const res = await api().get("/api/clients/999").expect(404);
    expect(res.body.error.code).toBe("client_not_found");
  });
});

describe("built-in clients", () => {
  type ListedClient = { id: number; name: string; groupId: number | null; builtIn: boolean };
  const builtInClients = async (includeDeleted = false) =>
    (
      (await api().get(`/api/clients?includeDeleted=${includeDeleted}`)).body
        .items as ListedClient[]
    )
      .filter((client) => client.builtIn)
      .map((client) => ({ name: client.name, groupId: client.groupId }));

  it("gives each starting group its own client, named after it", async () => {
    // Sorted by name, like every client list. "Internal" already says it, so it isn't repeated.
    expect(await builtInClients()).toEqual([
      { name: "Internal", groupId: 3 },
      { name: "My clients (internal)", groupId: 2 },
      { name: "Netivo (internal)", groupId: 1 },
    ]);
  });

  it("comes with a new group, and is renamed, deleted and restored with it", async () => {
    const { body: group } = await api().post("/api/groups").send({ name: "Agency X" }).expect(201);
    expect(await builtInClients()).toContainEqual({
      name: "Agency X (internal)",
      groupId: group.id,
    });

    await api().patch(`/api/groups/${group.id}`).send({ name: "Agency Y" }).expect(200);
    expect(await builtInClients()).toContainEqual({
      name: "Agency Y (internal)",
      groupId: group.id,
    });

    await api().delete(`/api/groups/${group.id}`).expect(200);
    expect(await builtInClients()).not.toContainEqual({
      name: "Agency Y (internal)",
      groupId: group.id,
    });
    expect(await builtInClients(true)).toContainEqual({
      name: "Agency Y (internal)",
      groupId: group.id,
    });

    // Creating a group with a deleted group's name brings both back, under the new spelling.
    await api().post("/api/groups").send({ name: "AGENCY Y" }).expect(201);
    expect(await builtInClients()).toContainEqual({
      name: "AGENCY Y (internal)",
      groupId: group.id,
    });

    await api().delete(`/api/groups/${group.id}`).expect(200);
    await api().post(`/api/groups/${group.id}/restore`).expect(200);
    expect(await builtInClients()).toContainEqual({
      name: "AGENCY Y (internal)",
      groupId: group.id,
    });
  });

  it("stays deleted when you deleted it yourself, even after its group comes back", async () => {
    const netivo = (await builtInClients()).find((client) => client.groupId === 1)!;
    const { body: list } = await api().get("/api/clients");
    const id = list.items.find((c: ListedClient) => c.name === netivo.name).id;

    await api().delete(`/api/clients/${id}`).expect(200);
    await api().delete("/api/groups/1").expect(200);
    await api().post("/api/groups/1/restore").expect(200);
    expect((await api().get(`/api/clients/${id}`)).body.deletedAt).not.toBeNull();

    // It can still be restored on its own.
    await api().post(`/api/clients/${id}/restore`).expect(200);
    expect((await api().get(`/api/clients/${id}`)).body.deletedAt).toBeNull();
  });

  it("can't be renamed or moved, but takes tasks, projects and a passport", async () => {
    const { body: list } = await api().get("/api/clients");
    const netivo = list.items.find((c: ListedClient) => c.name === "Netivo (internal)");

    const renamed = await api().patch(`/api/clients/${netivo.id}`).send({ name: "Netivo HQ" });
    expect(renamed.status).toBe(400);
    expect(renamed.body.error.code).toBe("built_in_client");
    const moved = await api().patch(`/api/clients/${netivo.id}`).send({ groupId: 2 });
    expect(moved.status).toBe(400);
    expect(moved.body.error.code).toBe("built_in_client");
    const ungrouped = await api().patch(`/api/clients/${netivo.id}`).send({ groupId: null });
    expect(ungrouped.body.error.code).toBe("built_in_client");

    // Sending the name and group it already has is fine, like any other unchanged field.
    await api()
      .patch(`/api/clients/${netivo.id}`)
      .send({ name: "Netivo (internal)", groupId: 1, domain: "netivo.pl" })
      .expect(200);
    await api().post("/api/projects").send({ clientId: netivo.id, name: "Backups" }).expect(201);
    const task = await api()
      .post("/api/tasks")
      .send({ title: "Check backups", clientId: netivo.id })
      .expect(201);
    expect(task.body.clientName).toBe("Netivo (internal)");
  });

  it("can't be created by hand", async () => {
    const res = await api().post("/api/clients").send({ name: "Acme", builtIn: true }).expect(201);
    expect(res.body.builtIn).toBe(false);
  });
});

describe("projects", () => {
  it("creates projects with their own passport and lists them per client", async () => {
    const { body: acme } = await api().post("/api/clients").send({ name: "Acme" });
    const { body: other } = await api().post("/api/clients").send({ name: "Other" });
    await api()
      .post("/api/projects")
      .send({ clientId: acme.id, name: "Shop", domain: "shop.acme.com" })
      .expect(201);
    await api().post("/api/projects").send({ clientId: other.id, name: "Blog" }).expect(201);

    const res = await api().get(`/api/projects?clientId=${acme.id}`).expect(200);
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0]).toMatchObject({
      name: "Shop",
      domain: "shop.acme.com",
      passportFields: [],
    });
  });
});

describe("deleting a client permanently (#91)", () => {
  const cancel = (id: number) =>
    api().patch(`/api/tasks/${id}`).send({ status: "cancelled" }).expect(200);

  it("only removes a deleted client, with its projects and its cancelled tasks", async () => {
    const client = (await api().post("/api/clients").send({ name: "Test client" }).expect(201))
      .body;
    const project = (
      await api().post("/api/projects").send({ name: "Site", clientId: client.id }).expect(201)
    ).body;
    const own = (
      await api().post("/api/tasks").send({ title: "Own", clientId: client.id }).expect(201)
    ).body;
    const inProject = (
      await api()
        .post("/api/tasks")
        .send({ title: "In project", projectId: project.id })
        .expect(201)
    ).body;
    const subtask = (
      await api().post("/api/tasks").send({ title: "Subtask", parentId: own.id }).expect(201)
    ).body;
    const other = (await api().post("/api/tasks").send({ title: "Someone else's" }).expect(201))
      .body;

    const notDeleted = await api().delete(`/api/clients/${client.id}/permanently`).expect(400);
    expect(notDeleted.body.error.code).toBe("client_not_deleted");

    await api().delete(`/api/clients/${client.id}`).expect(200);
    await cancel(own.id);
    const open = await api().delete(`/api/clients/${client.id}/permanently`).expect(400);
    expect(open.body.error.code).toBe("tasks_not_cancelled");
    expect(open.body.error.message).toContain(`#${inProject.id}, #${subtask.id}`);
    // Nothing was removed.
    await api().get(`/api/clients/${client.id}`).expect(200);

    await cancel(inProject.id);
    await cancel(subtask.id);
    await api().delete(`/api/clients/${client.id}/permanently`).expect(204);
    await api().get(`/api/clients/${client.id}`).expect(404);
    await api().get(`/api/projects/${project.id}`).expect(404);
    for (const task of [own, inProject, subtask])
      await api().get(`/api/tasks/${task.id}`).expect(404);
    await api().get(`/api/tasks/${other.id}`).expect(200);

    // The bell stops offering to restore it.
    const bell = (await api().get("/api/notifications")).body.items;
    const deleted = bell.find(
      (n: { undoPath: string | null }) => n.undoPath === `/api/clients/${client.id}/restore`,
    );
    expect(deleted.purgedAt).not.toBeNull();

    await api().delete(`/api/clients/${client.id}/permanently`).expect(404);
  });

  it("leaves a line in the history of a parent that stays", async () => {
    const client = (await api().post("/api/clients").send({ name: "Test client" })).body;
    const parent = (await api().post("/api/tasks").send({ title: "Launch" }).expect(201)).body;
    const subtask = (
      await api()
        .post("/api/tasks")
        .send({ title: "For the client", parentId: parent.id, clientId: client.id })
        .expect(201)
    ).body;
    await cancel(subtask.id);
    await api().delete(`/api/clients/${client.id}`).expect(200);
    await api().delete(`/api/clients/${client.id}/permanently`).expect(204);

    const detail = (await api().get(`/api/tasks/${parent.id}`)).body;
    expect(detail.subtasks).toEqual([]);
    expect(detail.events.at(-1)).toMatchObject({
      type: "subtask_deleted",
      fromValue: "For the client",
    });
  });

  it("refuses a group's own client", async () => {
    const clients = (await api().get("/api/clients")).body.items;
    const builtIn = clients.find((c: { builtIn: boolean }) => c.builtIn);
    await api().delete(`/api/clients/${builtIn.id}`).expect(200);
    const res = await api().delete(`/api/clients/${builtIn.id}/permanently`).expect(400);
    expect(res.body.error.code).toBe("built_in_client");
  });
});
