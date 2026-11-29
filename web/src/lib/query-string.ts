/**
 * Builds "?a=1&b=2" from an object, skipping empty values. Arrays become repeated
 * parameters (?status=todo&status=done), which is how the API reads lists.
 */
export function queryString(params: object): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    for (const item of Array.isArray(value) ? value : [value]) search.append(key, String(item));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}
