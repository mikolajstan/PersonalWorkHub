// Everything the server and the web app both need to agree on lives in this package:
// the allowed values (statuses, priorities...) and the shapes of API requests and responses.
// The schemas are written with Zod, so the same definition gives us:
//   - TypeScript types (z.infer) for the server and the web app,
//   - runtime validation of incoming requests on the server,
//   - the OpenAPI description of the API (see server/src/openapi.ts).
export * from "./domain";
export * from "./colors";
export * from "./common";
export * from "./api";
export * from "./groups";
export * from "./clients";
export * from "./tags";
export * from "./task-statuses";
export * from "./tasks";
export * from "./time-tracking";
export * from "./my-day";
export * from "./review";
export * from "./task-history";
export * from "./task-sections";
export * from "./task-order";
export * from "./settings";
export * from "./backups";
export * from "./dashboard";
export * from "./notifications";
export * from "./terminal";
export * from "./mcp";
