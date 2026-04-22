import { Command } from "commander";
import type { ShellProfile } from "../config/schema.js";
import { initConfig, loadConfig, providerKeyStatus } from "../config/load.js";
import { describeShellProfile, listProfiles } from "../config/profiles.js";
import { NodePtySession } from "../pty/session.js";
import { createLogger, type Logger } from "../utils/logger.js";
import { abbreviateHome, detectShell, getOsInfo } from "../utils/os.js";

interface GlobalOptions {
  debug?: boolean;
}

export function createCli(): Command {
  const program = new Command();

  program
    .name("aiterm")
    .description("Multi-provider AI terminal with persistent shell context")
    .version("1.0.0")
    .option("--debug", "emit structured debug logs");

  program
    .command("start")
    .description("start an AI terminal session")
    .action(async () => {
      const logger = loggerFrom(program);
      const { config } = loadConfig();
      await startShellSession(config.shellProfile, logger);
    });

  program
    .command("doctor")
    .description("print environment and configuration diagnostics")
    .action(() => {
      const logger = loggerFrom(program);
      const loaded = loadConfig();
      const osInfo = getOsInfo();
      const shell = detectShell();
      const keyStatus = providerKeyStatus();

      logger.info("AiTerm doctor");
      logger.info(`OS: ${osInfo.platform} ${osInfo.release} (${osInfo.arch})`);
      logger.info(`Node: ${osInfo.nodeVersion}`);
      logger.info(`Detected shell: ${shell.shell ?? "unknown"} (${shell.source})`);
      logger.info(`Home config: ${abbreviateHome(loaded.paths.homeConfigPath)}`);
      logger.info(`Workspace config: ${loaded.paths.workspaceConfigPath}`);
      logger.info(`Loaded config files: ${loaded.loadedFiles.length > 0 ? loaded.loadedFiles.map(abbreviateHome).join(", ") : "none"}`);
      logger.info(`Default provider: ${loaded.config.defaultProvider}`);
      logger.info(`Default model: ${loaded.config.defaultModel}`);
      logger.info(`Approval mode: ${loaded.config.approvalMode}`);
      logger.info(`Shell profile: ${loaded.config.shellProfile}`);
      logger.info(`OpenAI key configured: ${keyStatus.openai ? "yes" : "no"}`);
      logger.info(`Anthropic key configured: ${keyStatus.anthropic ? "yes" : "no"}`);
    });

  const config = program.command("config").description("manage AiTerm configuration");

  config
    .command("init")
    .description("create ~/.aiterm/config.json if it does not exist")
    .action(async () => {
      const logger = loggerFrom(program);
      const filePath = await initConfig(process.cwd(), process.env.AITERM_HOME);
      logger.info(`Config ready at ${abbreviateHome(filePath)}`);
    });

  const profiles = program.command("profiles").description("inspect runtime profiles");

  profiles
    .command("list")
    .description("list configured provider/shell profiles")
    .action(() => {
      const logger = loggerFrom(program);
      const { config: appConfig } = loadConfig();
      const rows = listProfiles(appConfig);

      for (const [index, profile] of rows.entries()) {
        logger.info(`${index + 1}. provider=${profile.provider} model=${profile.model} shell=${profile.shellProfile}`);
        logger.info(`   ${describeShellProfile(profile.shellProfile)}`);
      }
    });

  return program;
}

function loggerFrom(program: Command) {
  const options = program.opts<GlobalOptions>();
  return createLogger({ debug: Boolean(options.debug) });
}

async function startShellSession(shellProfile: ShellProfile, logger: Logger): Promise<void> {
  const session = new NodePtySession({
    profile: shellProfile,
    cwd: process.cwd(),
    env: process.env,
  });

  await session.start();

  const metadata = session.metadata;
  logger.info("AiTerm shell session started.");
  logger.info(`Shell: ${metadata?.shellExecutable ?? "unknown"} ${(metadata?.args ?? []).join(" ")}`.trim());
  logger.info("You are in live shell mode. Type `exit` or press Ctrl-D to quit.");
  logger.info("");

  const outputSubscription = session.onOutput((event) => {
    process.stdout.write(event.data);
  });

  const previousRawMode = process.stdin.isRaw;

  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
  }

  process.stdin.resume();
  const onInput = (chunk: Buffer | string): void => {
    session.write(chunk.toString());
  };
  const onInputEnd = (): void => {
    session.write("exit\n");
  };
  process.stdin.on("data", onInput);
  process.stdin.on("end", onInputEnd);

  const resize = (): void => {
    session.resize(process.stdout.columns ?? 120, process.stdout.rows ?? 30);
  };

  if (process.stdout.isTTY) {
    process.stdout.on("resize", resize);
  }

  await new Promise<void>((resolve) => {
    session.onExit(() => resolve());
  });

  outputSubscription();
  process.stdin.off("data", onInput);
  process.stdin.off("end", onInputEnd);
  process.stdout.off("resize", resize);

  if (process.stdin.isTTY) {
    process.stdin.setRawMode(previousRawMode);
  }

  process.stdin.pause();
  logger.info("\nAiTerm shell session ended.");
}
