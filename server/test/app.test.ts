import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import { createTestApp } from "./helpers";

let close: (() => void) | undefined;
afterEach(() => close?.());

function setup(env?: NodeJS.ProcessEnv) {
  const test = createTestApp(env);
  close = () => test.sqlite.close();
  return test;
}

describe("GET /api/health", () => {
  it("reports that the API and database work", async () => {
    const { app, config } = setup();
    const res = await request(app).get("/api/health").expect(200);

    expect(res.body).toMatchObject({ status: "ok", version: config.version, database: "live" });
    expect(new Date(res.body.time).toString()).not.toBe("Invalid Date");
  });
});

describe("web app", () => {
  it("sends pages to the Vite dev server during npm run dev", async () => {
    const { app } = setup({ npm_lifecycle_event: "dev" });
    const res = await request(app).get("/tasks?task=3").expect(302);

    expect(res.headers.location).toBe("http://127.0.0.1:5310/tasks?task=3");
    await request(app).get("/api/health").expect(200);
  });
});

describe("errors", () => {
  it("answers unknown API routes with a JSON 404", async () => {
    const { app } = setup();
    const res = await request(app).get("/api/nope").expect(404);

    expect(res.body).toEqual({
      error: { code: "not_found", message: "No API route for GET /api/nope" },
    });
  });
});

describe("host check", () => {
  it("rejects requests addressed to an unexpected host name", async () => {
    const { app } = setup();
    const res = await request(app).get("/api/health").set("Host", "evil.example:4310").expect(403);

    expect(res.body.error.code).toBe("host_not_allowed");
  });

  it("accepts localhost and hosts listed in ALLOWED_HOSTS", async () => {
    const { app } = setup({ ALLOWED_HOSTS: "my-laptop.local" });

    await request(app).get("/api/health").set("Host", "localhost:4310").expect(200);
    await request(app).get("/api/health").set("Host", "[::1]:4310").expect(200);
    await request(app).get("/api/health").set("Host", "my-laptop.local:4310").expect(200);
  });
});

describe("API description", () => {
  it("serves an OpenAPI 3.1 document listing the routes", async () => {
    const { app } = setup();
    const res = await request(app).get("/api/openapi.json").expect(200);

    expect(res.body.openapi).toBe("3.1.0");
    expect(res.body.paths["/health"].get.summary).toBeTruthy();
    expect(res.body.components.schemas.Health).toBeDefined();
  });

  it("serves the interactive docs page", async () => {
    const { app } = setup();
    const res = await request(app).get("/api/docs/").expect(200);

    expect(res.text).toContain("swagger");
  });
});
