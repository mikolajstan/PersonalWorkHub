import type { OpenAPIRegistry, ResponseConfig } from "@asteasolutions/zod-to-openapi";
import type { Request, Response, Router } from "express";
import { z } from "zod";
import { ApiErrorSchema } from "@workhub/shared";
import { HttpError } from "./errors";

/** What every route module receives: where to add Express routes and where to document them. */
export interface ApiContext {
  router: Router;
  registry: OpenAPIRegistry;
}

type Method = "get" | "post" | "put" | "patch" | "delete";
type Schema = z.ZodType;

export interface RouteDefinition<
  TParams extends Schema | undefined,
  TQuery extends Schema | undefined,
  TBody extends Schema | undefined,
  TResponse extends Schema | undefined,
> {
  method: Method;
  /** Express-style path relative to /api, e.g. "/tasks/:id". */
  path: string;
  /** Section of the API docs this route appears in. */
  tag: string;
  summary: string;
  description?: string;
  /** Path parameters (the ":id" parts). */
  params?: TParams;
  /** Query string, e.g. ?status=todo */
  query?: TQuery;
  /** JSON request body. */
  body?: TBody;
  /** Successful response body. Leave it out for "204 No Content". */
  response?: TResponse;
  /** Status of a successful response. Defaults to 200, or 204 when there's no response body. */
  status?: number;
  /** Error responses worth documenting, e.g. { 404: "The task does not exist." } */
  errors?: Record<number, string>;
}

/** The validated request data a handler receives. */
export interface RouteInput<TParams, TQuery, TBody> {
  params: TParams extends Schema ? z.output<TParams> : undefined;
  query: TQuery extends Schema ? z.output<TQuery> : undefined;
  body: TBody extends Schema ? z.output<TBody> : undefined;
}

type HandlerResult<TResponse> = TResponse extends Schema ? z.input<TResponse> : void;

/**
 * Adds one API route. A single definition gives three things that can't drift apart:
 *   1. the Express route that answers requests,
 *   2. validation of params, query and body (invalid requests get a 400 with details),
 *   3. the route's entry in the OpenAPI description (served at /api/openapi.json and /api/docs).
 *
 * The handler gets already-validated, typed input and returns the response body.
 * The return value is checked against `response` too, and unknown fields are stripped,
 * so a database column can't leak into the API by accident.
 */
export function defineRoute<
  TParams extends Schema | undefined = undefined,
  TQuery extends Schema | undefined = undefined,
  TBody extends Schema | undefined = undefined,
  TResponse extends Schema | undefined = undefined,
>(
  api: ApiContext,
  route: RouteDefinition<TParams, TQuery, TBody, TResponse>,
  handler: (
    input: RouteInput<TParams, TQuery, TBody>,
    req: Request,
    res: Response,
  ) => HandlerResult<TResponse> | Promise<HandlerResult<TResponse>>,
): void {
  const status = route.status ?? (route.response ? 200 : 204);

  api.registry.registerPath({
    method: route.method,
    path: route.path.replace(/:(\w+)/g, "{$1}"), // OpenAPI writes /tasks/{id}
    tags: [route.tag],
    summary: route.summary,
    description: route.description,
    request: {
      params: route.params as z.ZodObject | undefined,
      query: route.query as z.ZodObject | undefined,
      body: route.body
        ? { required: true, content: { "application/json": { schema: route.body } } }
        : undefined,
    },
    responses: {
      [status]: route.response
        ? { description: "Success", content: { "application/json": { schema: route.response } } }
        : { description: "Success, no content" },
      ...(route.params || route.query || route.body
        ? { 400: errorResponse("The request is invalid. `details` lists each problem.") }
        : {}),
      ...Object.fromEntries(
        Object.entries(route.errors ?? {}).map(([code, text]) => [code, errorResponse(text)]),
      ),
    },
  });

  api.router[route.method](route.path, async (req, res) => {
    const input = {
      params: validate(route.params, req.params, "path parameters"),
      query: validate(route.query, req.query, "query string"),
      body: validate(route.body, req.body, "request body"),
    } as RouteInput<TParams, TQuery, TBody>;

    const result = await handler(input, req, res);

    if (route.response) {
      res.status(status).json(route.response.parse(result));
    } else {
      res.status(status).end();
    }
  });
}

function validate(schema: Schema | undefined, value: unknown, where: string): unknown {
  if (!schema) return undefined;
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new HttpError(
    400,
    "validation_failed",
    `Invalid ${where}`,
    result.error.issues.map((issue) => ({
      path: issue.path.join("."),
      message: issue.message,
    })),
  );
}

function errorResponse(description: string): ResponseConfig {
  return { description, content: { "application/json": { schema: ApiErrorSchema } } };
}
