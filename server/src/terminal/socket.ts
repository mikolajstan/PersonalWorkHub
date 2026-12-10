import type { IncomingMessage, Server } from "node:http";
import type { Duplex } from "node:stream";
import { WebSocketServer } from "ws";
import type { TerminalManager } from "./manager";

// The WebSocket at /api/terminal, which the terminal window in the app opens.
//
// A terminal runs anything you type on this computer, so the server only opens it for this app's
// own page, loaded on this computer:
//   - the connection must come from this computer (a loopback address), whatever HOST says;
//   - the Host header must be this computer's name, against DNS rebinding (http/host-check.ts);
//   - the Origin header must be this app's own address. Browsers always send it on WebSockets and
//     pages can't change it, so another web site open in your browser can't connect.

export const TERMINAL_PATH = "/api/terminal";

export interface TerminalSocketOptions {
  manager: TerminalManager;
  /** Whether the terminal module is switched on (Settings). */
  isEnabled: () => boolean;
  /** The ports this app's pages load from: the server's, and Vite's under npm run dev. */
  ports: number[];
}

export function attachTerminalSocket(server: Server, options: TerminalSocketOptions): void {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
  server.on("upgrade", (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (url.pathname !== TERMINAL_PATH) return refuse(socket, 404, "Not found");
    const refusal = checkTerminalRequest(req, options);
    if (refusal) return refuse(socket, 403, refusal);
    sockets.handleUpgrade(req, socket, head, (client) => void options.manager.attach(client));
  });
}

/** Why a request may not open the terminal, or null when it may. */
export function checkTerminalRequest(
  req: IncomingMessage,
  { isEnabled, ports }: Pick<TerminalSocketOptions, "isEnabled" | "ports">,
): string | null {
  if (!isEnabled()) return "The terminal is switched off in Settings.";
  if (!isLoopback(req.socket.remoteAddress)) {
    return "The terminal only opens on the computer the app runs on.";
  }
  if (!LOCAL_NAMES.has(hostName(req.headers.host ?? ""))) {
    return "The terminal only opens at localhost.";
  }
  let origin: URL;
  try {
    origin = new URL(req.headers.origin ?? "");
  } catch {
    return "The terminal only opens from the app's own page.";
  }
  const port = Number(origin.port || (origin.protocol === "https:" ? 443 : 80));
  const ownPage =
    origin.protocol === "http:" && LOCAL_NAMES.has(origin.hostname) && ports.includes(port);
  return ownPage ? null : "The terminal only opens from the app's own page.";
}

const LOCAL_NAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** "localhost:4310" -> "localhost", "[::1]:4310" -> "[::1]" */
const hostName = (host: string) => host.toLowerCase().replace(/:\d+$/, "");

function isLoopback(address: string | undefined): boolean {
  if (!address) return false;
  const ip = address.startsWith("::ffff:") ? address.slice(7) : address;
  return ip === "::1" || /^127\.\d+\.\d+\.\d+$/.test(ip);
}

function refuse(socket: Duplex, status: number, message: string): void {
  const reason = status === 404 ? "Not Found" : "Forbidden";
  socket.end(
    `HTTP/1.1 ${status} ${reason}\r\nConnection: close\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`,
  );
}
