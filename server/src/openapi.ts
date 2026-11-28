import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";

export function createRegistry(): OpenAPIRegistry {
  return new OpenAPIRegistry();
}

/**
 * Builds the OpenAPI document: a machine-readable description of every route, its inputs
 * and its responses. Tools read it to generate API clients, test requests (the /api/docs
 * page), or expose the API to an AI assistant through an MCP server.
 */
export function buildOpenApiDocument(registry: OpenAPIRegistry, version: string) {
  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: {
      title: "Personal Work Hub API",
      version,
      description:
        "JSON API behind the Personal Work Hub web app. Everything the web app does goes through it, so integrations can do the same.",
    },
    servers: [{ url: "/api" }],
  });
}
