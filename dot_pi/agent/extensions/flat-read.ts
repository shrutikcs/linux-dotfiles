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
import { Text, truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";

const flatTools = ["read", "bash", "write", "grep", "find", "ls"] as const;

class SingleLine implements Component {
  private value = "";
  setText(value: string) { this.value = value; }
  render(width: number) { return [truncateToWidth(this.value, width, "…")]; }
}

type FlatName = (typeof flatTools)[number];

function summary(name: FlatName, args: any): string {
  const value = name === "bash"
    ? args.command
    : name === "grep"
      ? `${args.pattern} ${args.path || "."}`
      : name === "find"
        ? `${args.pattern || "*"} ${args.path || "."}`
        : `${args.path || "."}`;
  const home = process.env.HOME;
  return `${name} ${home ? value.split(home).join("~") : value}`;
}

function colorFor(name: FlatName): string {
  return { read: "mdLink", bash: "bashMode", write: "mdCode", grep: "thinkingHigh", find: "mdHeading", ls: "toolTitle" }[name];
}

function gap(label: string): string {
  return " ".repeat(Math.max(2, 42 - visibleWidth(label)));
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
        const text = (context.lastComponent as SingleLine | undefined) ?? new SingleLine();
        const label = summary(name, args);
        const command = label.slice(name.length + 1);
        text.setText(`${theme.fg("muted", "│")} ${theme.fg(colorFor(name), "•")} ${theme.fg(colorFor(name), name)} ${colorCommand(command, theme)}${gap(label)}${theme.fg("warning", "running")}`);
        return text;
      },
      renderResult(result, { expanded, isPartial, isError }, theme, context) {
        const state = context.state as any;
        const failed = isError || (result.details && (result.details as any).error);
        const duration = state.startedAt ? ` · ${((Date.now() - state.startedAt) / 1000).toFixed(1)}s` : "";
        const prefix = theme.fg("muted", "│");
        const icon = isPartial ? "…" : failed ? "×" : "✓";
        const label = `${icon} ${name}`;
        const status = failed ? "failed" : isPartial ? "working" : `passed${duration}`;
        const output = result.content
          ?.map((part: any) => part.type === "text" ? part.text : `[${part.type}]`)
          .join("\n") || "";
        const header = `${prefix} ${theme.fg(colorFor(name), label)}${gap(label)}${theme.fg(failed ? "error" : "success", status)}`;
        if (!expanded) {
          const text = new SingleLine();
          text.setText(header);
          return text;
        }
        const indented = output ? output.split("\n").map((line: string) => `${prefix} ${line}`).join("\n") : "";
        return new Text(`${header}${indented ? `\n${theme.fg("toolOutput", indented)}` : ""}`, 0, 0);
      },
    });
  }
}
