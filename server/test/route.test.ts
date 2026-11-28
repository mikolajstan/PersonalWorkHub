import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { errorHandler, HttpError } from "../src/http/errors";
import { defineRoute } from "../src/http/route";
import { buildOpenApiDocument, createRegistry } from "../src/openapi";

// A tiny app with one made-up route, to check what defineRoute does on its own.
function makeApp() {
  const api = { router: express.Router(), registry: createRegistry() };
  api.router.use(express.json());

  defineRoute(
    api,
    {
      method: "post",
      path: "/things/:id",
      tag: "Test",
      summary: "Update a thing",
      params: z.object({ id: z.coerce.number().int().positive() }),
      body: z.object({ name: z.string().min(1) }),
      response: z.object({ id: z.number(), name: z.string() }),
      errors: { 404: "No such thing." },
    },
    ({ params, body }) => {
      if (params.id === 404) throw new HttpError(404, "thing_not_found", "No such thing");
      // The extra field is not in the response schema, so it must not reach the client.
      return { id: params.id, name: body.name, secret: "hidden" } as { id: number; name: string };
    },
  );

  const app = express();
  app.use(api.router);
  app.use(errorHandler);
  return { app, registry: api.registry };
}

describe("defineRoute", () => {
  it("passes validated, converted input to the handler", async () => {
    const res = await request(makeApp().app).post("/things/7").send({ name: "Lamp" }).expect(200);

    expect(res.body).toEqual({ id: 7, name: "Lamp" }); // id became a number, secret was stripped
  });

  it("answers invalid input with 400 and the list of problems", async () => {
    const res = await request(makeApp().app).post("/things/abc").send({ name: "" }).expect(400);

    expect(res.body.error.code).toBe("validation_failed");
    expect(res.body.error.details[0].path).toBe("id");
  });

  it("turns a thrown HttpError into its status and code", async () => {
    const res = await request(makeApp().app).post("/things/404").send({ name: "x" }).expect(404);

    expect(res.body.error.code).toBe("thing_not_found");
  });

  it("answers malformed JSON with 400 invalid_json", async () => {
    const res = await request(makeApp().app)
      .post("/things/1")
      .set("Content-Type", "application/json")
      .send("{not json")
      .expect(400);

    expect(res.body.error.code).toBe("invalid_json");
  });

  it("documents the route in OpenAPI with its path parameter, body and errors", () => {
    const doc = buildOpenApiDocument(makeApp().registry, "test");
    const operation = doc.paths?.["/things/{id}"]?.post;

    expect(operation?.parameters).toEqual([
      expect.objectContaining({ name: "id", in: "path", required: true }),
    ]);
    expect(operation?.requestBody).toBeDefined();
    expect(Object.keys(operation?.responses ?? {})).toEqual(["200", "400", "404"]);
  });
});
