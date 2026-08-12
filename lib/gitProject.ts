import { execFile } from "node:child_process";
import { stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

async function git(projectPath: string, args: string[]) {
  const wslPath = projectPath.match(/^\\\\wsl(?:\.localhost|\$)\\([^\\]+)\\(.+)$/i);
  const linuxPathInWindows = process.platform === "win32" && /^\/(?!\/)/.test(projectPath);
  const executable = wslPath || linuxPathInWindows ? "wsl.exe" : "git";
  const commandArgs = wslPath
    ? ["-d", wslPath[1], "--", "git", "-C", `/${wslPath[2].replace(/\\/g, "/")}`, ...args]
    : linuxPathInWindows
      ? ["--", "git", "-C", projectPath, ...args]
      : ["-c", `safe.directory=${projectPath}`, "-C", projectPath, ...args];
  return execFileAsync(executable, commandArgs, {
    windowsHide: true,
    timeout: 60_000,
    maxBuffer: 1024 * 1024
  });
}

async function getProjectPath() {
  const configuredPath = process.env.GIT_PROJECT_PATH?.trim();
  if (!configuredPath) throw new Error("Configure GIT_PROJECT_PATH no arquivo .env e reinicie a aplicação.");
  const wslUncPath = configuredPath.match(/^\\\\wsl(?:\.localhost|\$)\\[^\\]+\\(.+)$/i);
  const linuxPathInWindows = process.platform === "win32" && /^\/(?!\/)/.test(configuredPath);
  const projectPath = linuxPathInWindows
    ? configuredPath.replace(/\/$/, "")
    : process.platform !== "win32" && wslUncPath
      ? `/${wslUncPath[1].replace(/\\/g, "/")}`
      : path.resolve(configuredPath);
  try {
    if (!linuxPathInWindows && !(await stat(projectPath)).isDirectory()) throw new Error();
    await git(projectPath, ["rev-parse", "--is-inside-work-tree"]);
  } catch (error: any) {
    const detail = String(error?.stderr || error?.message || "").trim();
    throw new Error(`GIT_PROJECT_PATH não aponta para um repositório Git válido ou acessível: ${projectPath}${detail ? ` (${detail})` : ""}`);
  }
  return projectPath;
}

export async function activateProjectBranch(branchName: string) {
  if (!branchName || branchName.startsWith("-") || /[\u0000-\u001f\u007f]/.test(branchName)) {
    throw new Error("Nome de branch inválido.");
  }
  const projectPath = await getProjectPath();

  const current = (await git(projectPath, ["branch", "--show-current"])).stdout.trim();
  if (current === branchName) return { branch: branchName, previousBranch: current, changed: false };

  try {
    await git(projectPath, ["switch", branchName]);
  } catch (localError) {
    try {
      await git(projectPath, ["fetch", "--prune", "origin"]);
      await git(projectPath, ["switch", "--track", `origin/${branchName}`]);
    } catch (remoteError: any) {
      const detail = String(remoteError?.stderr || (localError instanceof Error ? localError.message : "")).trim();
      throw new Error(detail || `Não foi possível ativar a branch ${branchName}.`);
    }
  }

  const activeBranch = (await git(projectPath, ["branch", "--show-current"])).stdout.trim();
  if (activeBranch !== branchName) throw new Error(`O Git permaneceu na branch ${activeBranch || "desconhecida"}.`);
  return { branch: activeBranch, previousBranch: current, changed: true };
}

export async function getActiveProjectBranch() {
  const projectPath = await getProjectPath();
  return (await git(projectPath, ["branch", "--show-current"])).stdout.trim();
}

export async function createProjectHotfixBranch(branchName: string) {
  if (!/^hotfix\/[A-Z][A-Z0-9]*-\d+-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(branchName) || branchName.length > 240) {
    throw new Error("O nome proposto para a branch hotfix é inválido.");
  }
  const projectPath = await getProjectPath();
  const changes = (await git(projectPath, ["status", "--porcelain"])).stdout.trim();
  if (changes) throw new Error("O projeto possui alterações locais. Salve ou descarte essas alterações antes de criar a branch.");

  const previousBranch = (await git(projectPath, ["branch", "--show-current"])).stdout.trim();
  try {
    await git(projectPath, ["fetch", "origin", "master"]);
    await git(projectPath, ["switch", "master"]);
    await git(projectPath, ["pull", "--ff-only", "origin", "master"]);
    await git(projectPath, ["switch", "-c", branchName]);
  } catch (error: any) {
    throw new Error(String(error?.stderr || error?.message || "Não foi possível atualizar a master e criar a branch.").trim());
  }
  return { branch: branchName, previousBranch, baseBranch: "master" };
}
