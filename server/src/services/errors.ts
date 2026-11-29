import { HttpError } from "../http/errors";

// Small helpers so services can say what went wrong in one line.
// They throw HttpError, which the error handler turns into the JSON error response.

/** A record named in the URL doesn't exist: 404. */
export function notFound(what: string, id: number): never {
  throw new HttpError(404, `${what}_not_found`, `${capitalize(what)} ${id} does not exist`);
}

/** The request can't be done as asked: 400. */
export function badRequest(code: string, message: string): never {
  throw new HttpError(400, code, message);
}

/** The request clashes with existing data, e.g. a duplicate name: 409. */
export function conflict(code: string, message: string): never {
  throw new HttpError(409, code, message);
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1).replaceAll("_", " ");
}
