import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import type { Component } from "@earendil-works/pi-tui";
import {
  createBashToolDefinition,
  createFindToolDefinition,
  createGrepToolDefinition,
  createLsToolDefinition,
  createReadToolDefinition,
  createWriteToolDefinition,
} from "@earendil-works/pi-coding-agent";
import { visibleWidth, wrapTextWithAnsi } from "@earendil-works/pi-tui";

const flatTools = ["read", "bash", "write", "grep", "find", "ls"] as const;

class TreeLines implements Component {
  private lines: string[] = [];
  setLines(lines: string[]) { this.lines = lines; }
  render(width: number) {
    const continuation = width > 2 ? "│ " : "";
    return this.lines.flatMap((line) => {
      const wrapped = wrapTextWithAnsi(line, Math.max(1, width - visibleWidth(continuation)));
      return wrapped.map((part, index) => index === 0 ? part : continuation + part);
    });
  }
}

type FlatName = (typeof flatTools)[number];

function summary(name: FlatName, rawArgs: any): string {
  const args = typeof rawArgs === "string"
    ? (() => { try { return JSON.parse(rawArgs); } catch { return {}; } })()
    : rawArgs?.args ?? rawArgs?.arguments ?? rawArgs ?? {};
  const pattern = args.pattern ?? args.query ?? args.search ?? args.regex ?? args.glob ?? "";
  const path = args.path ?? args.file_path ?? args.file ?? args.filePath ?? args.directory ?? args.dir ?? ".";
  const value = name === "bash"
    ? args.command ?? args.cmd ?? args.command_line ?? args.commandLine ?? args.script ?? ""
    : name === "grep"
      ? `${pattern} ${path}`
      : name === "find"
        ? `${pattern || "*"} ${path}`
        : path;
  const text = String(value || ".");
  const home = process.env.HOME;
  return `${name} ${(home ? text.split(home).join("~") : text).replace(/\s+/g, " ").trim()}`;
}

function colorFor(name: FlatName): string {
  return { read: "mdLink", bash: "bashMode", write: "mdCode", grep: "thinkingHigh", find: "mdHeading", ls: "toolTitle" }[name];
}

function gap(_label: string): string {
  return " · ";
}

function colorCommand(command: string, theme: any): string {
  return command.split(/(\s+)/).map((token, index) => {
    if (!token.trim()) return token;
    if (index === 0) return theme.fg("bashMode", token);
    if (token.startsWith("-") || token.startsWith("--")) return theme.fg("mdHeading", token);
    if (token.startsWith("~") || token.includes("/")) return theme.fg("mdLink", token);
    if (/^[\"'`].*[\"'`]$/.test(token)) return theme.fg("mdCode", token);
    return theme.fg("text", token);
  }).join("");
}

export default function (pi: ExtensionAPI) {
  let chatToolCount = 0;
  pi.on("agent_start", () => { chatToolCount = 0; });
  const cwd = process.cwd();
  const builtins = {
    read: createReadToolDefinition(cwd),
    bash: createBashToolDefinition(cwd),
    write: createWriteToolDefinition(cwd),
    grep: createGrepToolDefinition(cwd),
    find: createFindToolDefinition(cwd),
    ls: createLsToolDefinition(cwd),
  };

  for (const name of flatTools) {
    const tool = builtins[name];
    pi.registerTool({
      ...tool,
      renderShell: "self",
      renderCall(args, theme, context) {
        const state = context.state as any;
        state.startedAt ??= Date.now();
        state.first ??= chatToolCount++ === 0;
        if (!state.finished) {
          const callArgs = args && typeof args === "object" && Object.keys(args).length ? args : context.args;
          state.label = summary(name, callArgs);
          state.command = state.label.slice(name.length + 1);
        }
        const text = (context.lastComponent as TreeLines | undefined) ?? new TreeLines();
        const icon = state.finished ? state.failed ? "×" : "✓" : "•";
        const status = state.finished ? `${state.duration.toFixed(1)}s` : "running";
        const statusColor = state.finished ? state.failed ? "error" : "success" : "warning";
        const row = `${theme.fg("muted", "├─")} ${theme.fg(colorFor(name), icon)} ${theme.fg(colorFor(name), name)} ${colorCommand(state.command, theme)}${gap(state.label)}${theme.fg(statusColor, status)}`;
        text.setLines([...(state.first ? [theme.fg("accent", "○ Tools")] : []), row]);
        state.callComponent = text;
        return text;
      },
      renderResult(result, { expanded, isPartial, isError }, theme, context) {
        const state = context.state as any;
        if (!isPartial && !state.finished) {
          state.finished = true;
          state.failed = isError || Boolean((result.details as any)?.error);
          state.duration = state.startedAt ? (Date.now() - state.startedAt) / 1000 : 0;
          context.invalidate();
        }
        if (!expanded) return new TreeLines();
        const output = result.content
          ?.map((part: any) => part.type === "text" ? part.text : `[${part.type}]`)
          .join("\n") || "";
        const text = new TreeLines();
        text.setLines(output ? output.split("\n").map((line: string) => `${theme.fg("muted", "│ ")} ${theme.fg("toolOutput", line)}`) : []);
        return text;
      },
    });
  }
}
