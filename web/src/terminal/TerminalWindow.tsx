import "@xterm/xterm/css/xterm.css";
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Paper,
  Popover,
  Portal,
  ScrollArea,
  Skeleton,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import {
  IconExternalLink,
  IconLayoutSidebar,
  IconMinus,
  IconPictureInPictureOff,
  IconPlus,
  IconTerminal2,
  IconX,
} from "@tabler/icons-react";
import type { TerminalChat, TerminalSessionInfo, TerminalStatus } from "@workhub/shared";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { useHealth } from "../api/health";
import { useTerminalChats } from "../api/terminal";
import { fromNow } from "../lib/format";
import { rememberFolders } from "./folders";
import { NewChat } from "./NewChat";
import { openPopout } from "./popout";
import classes from "./terminal.module.css";
import type { TerminalRequest } from "./terminalRequest";
import { useTerminals } from "./useTerminals";
import { FormActions } from "../components/Buttons";

interface Props {
  opened: boolean;
  /**
   * In the app: hide the window. In its own window (`popout`): put the terminal back into the app.
   */
  onHide: () => void;
  /** The terminal is the whole page: /terminal, open in a window of its own (popout.ts). */
  popout?: boolean;
  /** In the app: the terminal opened in a window of its own, so this one can go. */
  onPoppedOut?: () => void;
  status: TerminalStatus;
  /** How many terminals run, for the dot on the top bar's button. */
  onRunningChange: (running: number) => void;
  /** Something to open once the terminal is connected, e.g. a task sent to an agent. */
  request?: TerminalRequest | null;
  /** The request was passed on to the server: it needn't be kept. */
  onRequestHandled?: () => void;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the window was last, kept in this browser. */
const RECT_KEY = "workhub.terminalWindow";

/**
 * The terminal window: a floating window over the app, so you can watch tasks change while claude
 * works. On the left, the open terminals and the earlier claude chats in the folder; pick one to
 * switch to it or resume it. A new chat starts from a panel that asks where (NewChat), which is
 * also what the window shows when no terminal is open. Hiding the window keeps everything running.
 * It can also go into a window of its own, outside the browser tab (`popout`), where it fills the
 * whole page.
 */
export default function TerminalWindow({
  opened,
  onHide,
  popout = false,
  onPoppedOut,
  status,
  onRunningChange,
  request = null,
  onRequestHandled,
}: Props) {
  const phone = useMediaQuery("(max-width: 47.99em)") ?? false;
  // Filling the page, on a phone or in its own window: it can't be moved or resized in the page.
  const fixed = phone || popout;
  const [popoutBlocked, setPopoutBlocked] = useState(false);
  const [rect, setRect] = useState<Rect>(initialRect);
  const [sidebar, setSidebar] = useState(() => window.innerWidth >= 768);
  // The element itself, not a ref: the portal draws it only after the first render, and the
  // terminals that watch its size have to start again once it's there.
  const [screenElement, setScreenElement] = useState<HTMLDivElement | null>(null);
  const [starting, setStarting] = useState(false);
  const terminals = useTerminals(screenElement, { visible: opened });
  const activeSession = terminals.sessions.find((session) => session.id === terminals.activeId);
  const folder = activeSession?.folder ?? status.folder;
  const chats = useTerminalChats(opened && status.chats, folder);
  const dev = useHealth().data?.database === "dev";
  const running = terminals.sessions.filter((session) => session.running).length;
  const noTerminal = terminals.connection === "open" && terminals.sessions.length === 0;

  // A request from elsewhere in the app (a task sent to an agent): opened once, as soon as the
  // terminal is connected, and the new chat panel isn't needed.
  const handled = useRef<string | null>(null);
  const { connection, open: openTerminal } = terminals;
  useEffect(() => {
    if (!request || connection !== "open" || handled.current === request.id) return;
    handled.current = request.id;
    setStarting(false);
    openTerminal(request.options);
    onRequestHandled?.();
  }, [request, connection, openTerminal, onRequestHandled]);

  // A terminal opened (or you switched to another): the new chat panel has done its job. The
  // terminal opens when the server says so, over the socket, hence an effect.
  // oxlint-disable-next-line react/set-state-in-effect
  useEffect(() => setStarting(false), [terminals.activeId]);

  // The folders of the open terminals become suggestions for the next new chat.
  useEffect(() => {
    const folders = terminals.sessions.flatMap((session) => [session.folder, ...session.addDirs]);
    if (folders.length > 0) rememberFolders(folders.reverse(), status.folder);
  }, [terminals.sessions, status.folder]);

  useEffect(() => onRunningChange(running), [running, onRunningChange]);

  // The latest place, for saving it when a drag or resize ends.
  const rectRef = useRef(rect);
  // oxlint-disable-next-line react/refs -- read only by the drag handlers, never while rendering
  rectRef.current = rect;

  // Resizing from an edge or a corner (the handles along the window's border).
  const resizing = useRef<{ edge: Edge; x: number; y: number; start: Rect } | null>(null);
  function startResize(edge: Edge, event: PointerEvent<HTMLDivElement>) {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizing.current = { edge, x: event.clientX, y: event.clientY, start: rect };
  }
  function moveResize(event: PointerEvent<HTMLDivElement>) {
    if (!resizing.current) return;
    const { edge, x, y, start } = resizing.current;
    setRect(resizeRect(start, edge, event.clientX - x, event.clientY - y));
  }
  function endResize() {
    if (!resizing.current) return;
    resizing.current = null;
    saveRect(rectRef.current);
  }

  const drag = useRef<{ dx: number; dy: number } | null>(null);
  function startDrag(event: PointerEvent<HTMLDivElement>) {
    if (fixed || (event.target as HTMLElement).closest("button")) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { dx: event.clientX - rect.x, dy: event.clientY - rect.y };
  }
  function moveDrag(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    const { dx, dy } = drag.current;
    setRect((current) => clamp({ ...current, x: event.clientX - dx, y: event.clientY - dy }));
  }
  function endDrag() {
    if (!drag.current) return;
    drag.current = null;
    saveRect(rectRef.current);
  }

  const titles = new Map((chats.data?.items ?? []).map((chat) => [chat.id, chat.title]));
  const titleOf = (session: TerminalSessionInfo, index: number) =>
    session.chatId ? (titles.get(session.chatId) ?? "New chat") : `Terminal ${index + 1}`;
  const openChatIds = new Set(terminals.sessions.map((session) => session.chatId));
  const earlier = (chats.data?.items ?? []).filter((chat) => !openChatIds.has(chat.id));
  const pick = (action: () => void) => {
    action();
    setStarting(false);
    if (phone) setSidebar(false);
  };
  const popOut = () => {
    if (!openPopout(rect)) return setPopoutBlocked(true);
    setPopoutBlocked(false);
    onPoppedOut?.();
  };
  const newChat = () => {
    setStarting(true);
    if (phone) setSidebar(false);
  };

  return (
    <Portal>
      <Paper
        className={[classes.window, phone && classes.phone, popout && classes.popout]
          .filter(Boolean)
          .join(" ")}
        style={{
          display: opened ? "flex" : "none",
          ...(fixed ? {} : { left: rect.x, top: rect.y, width: rect.w, height: rect.h }),
        }}
        shadow={popout ? undefined : "xl"}
        withBorder={!popout}
        // Keys typed in the terminal (Esc above all) are claude's, not the app's shortcuts.
        onKeyDown={(event) => event.stopPropagation()}
        role="dialog"
        aria-label="Terminal"
      >
        {!fixed &&
          EDGES.map((edge) => (
            <div
              key={edge}
              className={classes.edge}
              data-edge={edge}
              onPointerDown={(event) => startResize(edge, event)}
              onPointerMove={moveResize}
              onPointerUp={endResize}
              onPointerCancel={endResize}
              aria-hidden
            />
          ))}
        <div
          className={classes.header}
          onPointerDown={startDrag}
          onPointerMove={moveDrag}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <Tooltip label={sidebar ? "Hide the list" : "Show the list"}>
            <ActionIcon
              variant="subtle"
              color="gray"
              onClick={() => setSidebar((shown) => !shown)}
              aria-label={sidebar ? "Hide the list of chats" : "Show the list of chats"}
            >
              <IconLayoutSidebar size={18} />
            </ActionIcon>
          </Tooltip>
          <IconTerminal2 size={18} />
          <Text fw={600} size="sm">
            Terminal
          </Text>
          <Tooltip label={folder}>
            <Text size="xs" c="dimmed" truncate style={{ minWidth: 0 }}>
              {folderName(folder)}
            </Text>
          </Tooltip>
          {dev && (
            <Tooltip
              multiline
              w={260}
              label="The app runs on the dev database, so claude's changes through the API go there too."
            >
              <Badge color="yellow" variant="filled" size="sm">
                Dev data
              </Badge>
            </Tooltip>
          )}
          <Box style={{ flex: 1 }} />
          {popout ? (
            <Tooltip label="Put it back into the app. The terminals keep running.">
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={onHide}
                aria-label="Put the terminal back into the app"
              >
                <IconPictureInPictureOff size={18} />
              </ActionIcon>
            </Tooltip>
          ) : (
            <>
              {!phone && (
                <Tooltip label="Open in a window of its own, to put anywhere">
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    onClick={popOut}
                    aria-label="Open the terminal in a window of its own"
                  >
                    <IconExternalLink size={18} />
                  </ActionIcon>
                </Tooltip>
              )}
              <Tooltip label="Hide. The terminals keep running.">
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  onClick={onHide}
                  aria-label="Hide the terminal"
                >
                  {phone ? <IconX size={18} /> : <IconMinus size={18} />}
                </ActionIcon>
              </Tooltip>
            </>
          )}
        </div>

        <div className={classes.body}>
          {sidebar && (
            <div className={classes.sidebar}>
              <Box p="xs">
                <Button
                  fullWidth
                  size="xs"
                  variant="light"
                  leftSection={<IconPlus size={16} />}
                  onClick={newChat}
                >
                  {status.chats ? "New chat" : "New terminal"}
                </Button>
              </Box>
              <ScrollArea style={{ flex: 1 }} px={6} pb="xs">
                {terminals.sessions.length > 0 && (
                  <SectionLabel>{status.chats ? "Open chats" : "Open terminals"}</SectionLabel>
                )}
                {terminals.sessions
                  .map((session, index) => ({ session, title: titleOf(session, index) }))
                  .reverse()
                  .map(({ session, title }) => (
                    <OpenItem
                      key={session.id}
                      session={session}
                      title={title}
                      folder={session.folder === status.folder ? null : folderName(session.folder)}
                      active={session.id === terminals.activeId}
                      onSelect={() => pick(() => terminals.show(session.id))}
                      onClose={() => terminals.close(session.id)}
                    />
                  ))}
                {status.chats && (
                  <>
                    <SectionLabel>
                      {folder === status.folder
                        ? "Earlier chats"
                        : `Earlier chats in ${folderName(folder)}`}
                    </SectionLabel>
                    {chats.isPending ? (
                      <Stack gap={6} px={4}>
                        <Skeleton h={34} />
                        <Skeleton h={34} />
                      </Stack>
                    ) : earlier.length === 0 ? (
                      <Text size="xs" c="dimmed" px={10}>
                        No earlier claude chats in this folder.
                      </Text>
                    ) : (
                      earlier.map((chat) => (
                        <ChatItem
                          key={chat.id}
                          chat={chat}
                          onSelect={() => pick(() => terminals.open({ resume: chat.id, folder }))}
                        />
                      ))
                    )}
                  </>
                )}
              </ScrollArea>
            </div>
          )}

          <div className={classes.screen}>
            <div ref={setScreenElement} className={classes.views} />
            {(starting || noTerminal) && (
              <NewChat
                status={status}
                openChatIds={openChatIds}
                onOpen={terminals.open}
                onCancel={noTerminal ? undefined : () => setStarting(false)}
              />
            )}
            {terminals.connection !== "open" && (
              <Group className={classes.notice} justify="center">
                <Loader size="xs" color="gray" />
                <Text size="sm" c="gray.4">
                  {terminals.connection === "connecting" ? "Connecting…" : "Reconnecting…"}
                </Text>
              </Group>
            )}
            {popoutBlocked && (
              <Alert
                className={classes.notice}
                color="yellow"
                variant="filled"
                withCloseButton
                onClose={() => setPopoutBlocked(false)}
              >
                The browser blocked the new window. Allow pop-ups for this page, then try again.
              </Alert>
            )}
            {terminals.error && (
              <Alert
                className={classes.notice}
                color="red"
                variant="filled"
                withCloseButton
                onClose={() => terminals.setError(null)}
              >
                {terminals.error}
              </Alert>
            )}
            {!terminals.error && !starting && activeSession && !activeSession.running && (
              <Paper className={classes.notice} p="xs" withBorder>
                <Group justify="space-between" gap="xs">
                  <Text size="sm">
                    This terminal ended
                    {activeSession.exitCode ? ` (exit code ${activeSession.exitCode})` : ""}.
                  </Text>
                  <Group gap="xs">
                    <Button
                      size="xs"
                      variant="default"
                      onClick={() => terminals.close(activeSession.id)}
                    >
                      Close
                    </Button>
                    <Button
                      size="xs"
                      variant="light"
                      onClick={() =>
                        terminals.open({
                          resume: activeSession.chatId ?? undefined,
                          folder: activeSession.folder,
                        })
                      }
                    >
                      {activeSession.chatId ? "Resume this chat" : "Open a new one"}
                    </Button>
                  </Group>
                </Group>
              </Paper>
            )}
          </div>
        </div>
      </Paper>
    </Portal>
  );
}

function SectionLabel({ children }: { children: string }) {
  return (
    <Text size="xs" fw={600} c="dimmed" tt="uppercase" px={10} mt="sm" mb={4}>
      {children}
    </Text>
  );
}

function OpenItem({
  session,
  title,
  folder,
  active,
  onSelect,
  onClose,
}: {
  session: TerminalSessionInfo;
  title: string;
  /** The folder's name, when it isn't the terminal's usual one. */
  folder: string | null;
  active: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  return (
    <Group gap={0} wrap="nowrap" align="flex-start">
      <button
        type="button"
        className={`${classes.item} ${classes.openItem}`}
        data-active={active || undefined}
        onClick={onSelect}
        title={title}
      >
        <Text size="sm" lineClamp={2}>
          {title}
        </Text>
        <Group gap={6}>
          <Box
            w={7}
            h={7}
            style={{
              borderRadius: "50%",
              background: `var(--mantine-color-${session.running ? "green" : "gray"}-6)`,
            }}
          />
          <Text size="xs" c="dimmed" truncate style={{ minWidth: 0 }}>
            {session.running ? "Running" : "Ended"}
            {folder ? ` · ${folder}` : ""}
          </Text>
        </Group>
      </button>
      <CloseButton running={session.running} onClose={onClose} />
    </Group>
  );
}

/** Closing a running terminal ends what runs in it, so it asks first. */
function CloseButton({ running, onClose }: { running: boolean; onClose: () => void }) {
  const [asking, setAsking] = useState(false);
  const button = (
    <ActionIcon
      variant="subtle"
      color="gray"
      size="sm"
      mt={6}
      style={{ flexShrink: 0 }}
      onClick={() => (running ? setAsking((open) => !open) : onClose())}
      aria-label="Close this terminal"
    >
      <IconX size={14} />
    </ActionIcon>
  );
  if (!running) return button;
  return (
    <Popover opened={asking} onChange={setAsking} position="right" withArrow shadow="md">
      <Popover.Target>{button}</Popover.Target>
      <Popover.Dropdown>
        <Text size="sm" mb="md" maw={220}>
          Close this terminal? What runs in it stops. A claude chat can be resumed later.
        </Text>
        <FormActions>
          <Button size="xs" variant="default" onClick={() => setAsking(false)}>
            Keep it
          </Button>
          <Button
            size="xs"
            color="red"
            onClick={() => {
              setAsking(false);
              onClose();
            }}
          >
            Close
          </Button>
        </FormActions>
      </Popover.Dropdown>
    </Popover>
  );
}

function ChatItem({ chat, onSelect }: { chat: TerminalChat; onSelect: () => void }) {
  return (
    <button type="button" className={classes.item} onClick={onSelect} title={chat.title}>
      <Text size="sm" lineClamp={2}>
        {chat.title}
      </Text>
      <Text size="xs" c="dimmed">
        {fromNow(chat.updatedAt)}
      </Text>
    </button>
  );
}

const folderName = (folder: string) => folder.split(/[\\/]/).filter(Boolean).at(-1) ?? folder;

function initialRect(): Rect {
  const w = Math.min(980, window.innerWidth - 32);
  const h = Math.min(580, window.innerHeight - 96);
  const fallback = { w, h, x: window.innerWidth - w - 16, y: 64 };
  try {
    const saved = JSON.parse(localStorage.getItem(RECT_KEY) ?? "null") as Rect | null;
    if (saved && [saved.x, saved.y, saved.w, saved.h].every(Number.isFinite)) {
      return clamp({
        ...saved,
        w: Math.min(saved.w, window.innerWidth),
        h: Math.min(saved.h, window.innerHeight),
      });
    }
  } catch {
    // No saved place, or the browser keeps no storage here.
  }
  return fallback;
}

/** The window's edges and corners, by compass point: each can be dragged to resize it. */
const EDGES = ["n", "e", "s", "w", "ne", "se", "sw", "nw"] as const;
type Edge = (typeof EDGES)[number];

/** The smallest the window gets, as in terminal.module.css. */
const MIN_W = 360;
const MIN_H = 240;

/**
 * The window's place after dragging an edge or corner by dx, dy from `start`. The opposite edge
 * stays where it was. It stays at least MIN_W × MIN_H, at most the browser window's size, and
 * its top never goes above the top of the page, where its bar couldn't be reached.
 */
function resizeRect(start: Rect, edge: Edge, dx: number, dy: number): Rect {
  const between = (value: number, min: number, max: number) =>
    Math.min(Math.max(value, min), Math.max(min, max));
  let { x, y, w, h } = start;
  if (edge.includes("e")) w = between(start.w + dx, MIN_W, window.innerWidth);
  if (edge.includes("w")) {
    w = between(start.w - dx, MIN_W, window.innerWidth);
    x = start.x + start.w - w;
  }
  if (edge.includes("s")) h = between(start.h + dy, MIN_H, window.innerHeight);
  if (edge.includes("n")) {
    h = between(start.h - dy, MIN_H, Math.min(window.innerHeight, start.y + start.h));
    y = start.y + start.h - h;
  }
  return { x, y, w, h };
}

/** Keeps the window's top bar on screen, so it can always be dragged back. */
function clamp(rect: Rect): Rect {
  return {
    ...rect,
    x: Math.min(Math.max(rect.x, 120 - rect.w), window.innerWidth - 120),
    y: Math.min(Math.max(rect.y, 0), window.innerHeight - 48),
  };
}

function saveRect(rect: Rect): void {
  try {
    localStorage.setItem(RECT_KEY, JSON.stringify(rect));
  } catch {
    // Not kept, which only means the window opens in its usual place next time.
  }
}
