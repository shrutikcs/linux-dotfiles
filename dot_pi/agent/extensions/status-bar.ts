import { existsSync, readdirSync, statSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

function skillNames(cwd: string): string[] {
  const roots = new Set<string>();
  const home = process.env.HOME;
  if (home) roots.add(join(home, ".pi/agent/skills"));
  if (home) roots.add(join(home, ".agents/skills"));
  if (home) roots.add(join(home, ".pi/agent/npm/node_modules"));
  for (let dir = resolve(cwd); ; dir = dirname(dir)) {
    roots.add(join(dir, ".pi/skills"));
    roots.add(join(dir, ".agents/skills"));
    const parent = dirname(dir);
    if (parent === dir) break;
  }

  const names = new Set<string>();
  const visit = (dir: string, depth: number) => {
    if (depth < 0 || !existsSync(dir)) return;
    try {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (entry === "SKILL.md" && statSync(path).isFile()) names.add(basename(dir));
        else if (statSync(path).isDirectory()) visit(path, depth - 1);
      }
    } catch {}
  };
  for (const root of roots) visit(root, root.endsWith("node_modules") ? 4 : 2);
  return [...names].sort();
}

function isOlympus(cwd: string): boolean {
  return cwd.toLowerCase().includes("olympus");
}

function toolText(toolName: string, args: unknown): string {
  return `${toolName} ${JSON.stringify(args)}`.toLowerCase();
}

function toolMessages(toolName: string, args: unknown): string[] | undefined {
  const text = toolText(toolName, args);
  if (/rg|grep/.test(text)) return ["chat, pulling receipts...", "checking the allegations...", "receipts loading...", "investigating..."];
  if (/test|pytest|vitest|jest/.test(text)) return ["praying for a W...", "please be normal...", "manifesting green checks...", "no throwing pls...", "CI, be cool..."];
  if (/read|cat/.test(text)) return ["lore unlocked...", "checking the canon...", "reading the patch notes...", "deep in the lore..."];
  if (/edit|write|patch/.test(text)) return ["let him cook...", "we're so back...", "aura +100...", "making history...", "patching the timeline..."];
  if (/find|fd|search/.test(text)) return ["chat, where is it...", "the hunt begins...", "looking for the sauce..."];
  return undefined;
}

function activeSkillLabel(ctx: any, names: string[]): string | undefined {
  const entries = ctx.sessionManager.getBranch();
  const last = [...entries].reverse().find((entry: any) => entry.type === "message" && entry.message.role === "user");
  const text = typeof last?.message.content === "string"
    ? last.message.content
    : last?.message.content?.map((part: any) => part.text || "").join(" ") || "";
  const active = names.filter((name) => new RegExp(`(?:^|[\\s/])${name.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&")}(?:$|[\\s])`, "i").test(text));
  return active.length ? active.slice(0, 1).join(", ") : undefined;
}

export default function (pi: ExtensionAPI) {
  const brailleSpinner = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];
  const compactSpinner = ["◐", "◓", "◑", "◒"];
  const workingMessages = ["Thinking...", "Cooking...", "On it...", "Locked in...", "Say less...", "Lowkey cooking...", "Chat, we are so back..."];
  const olympusMessages = ["Climbing Olympus...", "Consulting the gods...", "The oracle is thinking...", "Forging the next trial..."];
  const completionMessages = ["✓ shipped", "W", "we cooked", "ez", "aura +100", "no diff", "common W", "we're so back", "W secured", "light work"];
  let completionMarker = false;
  let markerTimer: ReturnType<typeof setTimeout> | undefined;
  let toolTimer: ReturnType<typeof setInterval> | undefined;
  let startedAt: number | undefined;
  let lastDuration: number | undefined;

  pi.on("agent_start", (_event, ctx) => {
    if (markerTimer) clearTimeout(markerTimer);
    if (toolTimer) clearInterval(toolTimer);
    completionMarker = false;
    startedAt = Date.now();
    lastDuration = undefined;
    const messages = isOlympus(ctx.cwd) ? olympusMessages : workingMessages;
    ctx.ui.setWorkingMessage(messages[Math.floor(Math.random() * messages.length)]);
  });

  pi.on("message_end", (event) => {
    if (event.message.role !== "assistant" || !Array.isArray(event.message.content)) return;
    if (!event.message.content.some((part: any) => part.type === "text" && part.text.trim())) return;
    let inserted = false;
    const separator = "---";
    const content = event.message.content.map((part: any) => {
      if (inserted || part.type !== "text") return part;
      inserted = true;
      if (part.text.includes(separator)) return part;
      return { ...part, text: `\n\n${separator}\n\n${part.text}` };
    });
    return { message: { ...event.message, content } };
  });

  pi.on("tool_execution_start", (event, ctx) => {
    if (toolTimer) clearInterval(toolTimer);
    const messages = toolMessages(event.toolName, event.args);
    if (!messages) return;
    let index = Math.floor(Math.random() * messages.length);
    ctx.ui.setWorkingMessage(messages[index]);
    toolTimer = setInterval(() => {
      index = (index + 1) % messages.length;
      ctx.ui.setWorkingMessage(messages[index]);
    }, 1500);
  });

  pi.on("tool_execution_end", () => {
    if (toolTimer) clearInterval(toolTimer);
    toolTimer = undefined;
  });

  pi.on("session_before_compact", (_event, ctx) => {
    ctx.ui.setWorkingIndicator({ frames: compactSpinner, intervalMs: 180 });
    ctx.ui.setWorkingMessage("◐ compacting...");
  });

  pi.on("session_compact", (_event, ctx) => {
    ctx.ui.setWorkingIndicator({ frames: brailleSpinner, intervalMs: 60 });
    ctx.ui.setWorkingMessage();
  });

  pi.on("agent_end", (_event, ctx) => {
    if (toolTimer) clearInterval(toolTimer);
    toolTimer = undefined;
    if (startedAt !== undefined) lastDuration = (Date.now() - startedAt) / 1000;
    startedAt = undefined;
    completionMarker = true;
    ctx.ui.setWorkingMessage(completionMessages[Math.floor(Math.random() * completionMessages.length)]);
    markerTimer = setTimeout(() => {
      completionMarker = false;
      ctx.ui.setWorkingMessage();
    }, 1200);
  });

  pi.on("session_start", (_event, ctx) => {
    if (ctx.mode !== "tui") return;
    ctx.ui.setToolsExpanded(false);
    ctx.ui.setWorkingIndicator({ frames: brailleSpinner, intervalMs: 60 });
    ctx.ui.setHeader((_tui, theme) => ({
      invalidate() {},
      render() {
        return [`${theme.fg("accent", "π")} ${theme.fg("text", basename(resolve(ctx.cwd)))} ${theme.fg("muted", "•")} ${theme.fg("dim", ctx.model?.id || "no-model")}`];
      },
    }));
    ctx.ui.setFooter((_tui, theme, footerData) => ({
      invalidate() {},
      render(width: number) {
        const cwd = resolve(ctx.cwd);
        const usage = ctx.getContextUsage();
        const context = usage?.percent == null
          ? "?"
          : `${usage.percent.toFixed(1)}%/${Math.round(usage.contextWindow / 1000)}k`;
        const activeSkill = activeSkillLabel(ctx, skillNames(cwd));
        const duration = startedAt !== undefined
          ? `${Math.round((Date.now() - startedAt) / 1000)}s`
          : lastDuration !== undefined ? `${lastDuration.toFixed(1)}s` : undefined;
        const contextLabel = usage?.percent == null ? "?" : context;
        const contextColor = usage?.percent != null && usage.percent > 70 ? "warning" : "muted";
        const codexUsage = footerData.getExtensionStatuses().get("aa-codex-usage");
        const left = `${theme.fg("mdLink", basename(cwd))} ${theme.fg("muted", "•")} ${theme.fg(contextColor, contextLabel)}${codexUsage ? ` ${theme.fg("muted", "•")} ${codexUsage}` : ""}${activeSkill ? ` ${theme.fg("muted", "•")} ${theme.fg("thinkingHigh", activeSkill)}` : ""}${duration ? ` ${theme.fg("muted", "•")} ${theme.fg("dim", duration)}` : ""}${completionMarker ? ` ${theme.fg("muted", "•")} ${theme.fg("success", "✓")}` : ""}`;
        const model = ctx.model?.id || "no-model";
        let right = ctx.model?.reasoning
          ? `${model} • ${ctx.thinkingLevel === "off" ? "thinking off" : ctx.thinkingLevel || "off"}`
          : model;
        if (footerData.getAvailableProviderCount() > 1 && ctx.model) {
          right = `(${ctx.model.provider}) ${right}`;
          if (visibleWidth(left) + 2 + visibleWidth(right) > width) right = model;
        }
        const gap = " ".repeat(Math.max(2, width - visibleWidth(left) - visibleWidth(right)));
        return [truncateToWidth(left + gap + theme.fg("dim", right), width, "...")];
      },
    }));
  });
}
