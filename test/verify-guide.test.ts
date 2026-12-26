import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

const guide = readFileSync(".agents/skills/verify/SKILL.md", "utf8");

const [identity, launch, doctor, cleanup] = Array.from(
  guide.matchAll(/```sh\n([\s\S]*?)```/g),
  (block) => block[1],
);

const mac = it.runIf(process.platform === "darwin");

function exercise(fault: string, port = 0) {
  const root = mkdtempSync(join(tmpdir(), "agents-guide-"));

  try {
    const result = spawnSync(
      "zsh",
      [
        "-fc",
        `
      mktemp() { command mktemp -d "$HOME/tmp.XXXXXXXX"; }
      mkdir repo && cd repo && git init -q && echo source > input || exit 2
      ${identity}
      ${launch.split("\nagents_launch &&")[0]}
      agents_iso() {
        if [[ "$*" == *export* ]]; then
          mkdir -p "$RUN/site/_expo/static/js/web" &&
          echo html > "$RUN/site/index.html" &&
          echo bundle > "$RUN/site/_expo/static/js/web/app.js" &&
          echo image > "$RUN/site/icon.png"
        elif [[ "$*" == *vitest* ]]; then
          echo browser
        fi
      }
      kill() { echo signal; return 1; }
      rm() { echo delete; }
      agents_launch || exit 2
      ${doctor.trimEnd().slice(0, doctor.trimEnd().lastIndexOf("\nagents_doctor"))}
      agents_doctor || exit 2
      echo ready
      ${fault}
    `,
      ],
      {
        cwd: root,
        env: {
          NODE_ENV: "test",
          PATH: process.env.PATH,
          HOME: root,
          TMPDIR: root,
          BUSY: String(port),
        },
        encoding: "utf8",
      },
    );

    expect(result.stdout, result.stderr).toContain("browser\nready");

    return result;
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

mac.each(["echo change >>", "unlink", "cp input"])(
  "Doctor refuses an asset change (%s)",
  (edit) => {
    const asset = edit === "cp input" ? "extra" : "icon";

    const result = exercise(`${edit} "$RUN/site/${asset}.png" || exit 2
    agents_drive tabs`);

    expect(result.status).toBe(1);
    expect(result.stdout.split("ready\n").at(-1)).not.toContain("browser");
  },
);

mac("Doctor rejects even a complete listing if Git reports failure", () => {
  const result = exercise('git() { command git "$@"; return 42; }; agents_drive composer');
  expect(result.status).toBe(42);
  expect(result.stdout.split("ready\n").at(-1)).not.toContain("browser");
});

mac.each([
  'mv "$RUN/.agents-run" saved && ln -s "$PWD/saved" "$RUN/.agents-run"',
  'ln -s "$RUN" alias && RUN=$PWD/alias',
  "EVIDENCE=$(mktemp -d)",
  'mv "$EVIDENCE" saved && mkdir "$EVIDENCE"',
  'mv "$EVIDENCE" saved && ln -s "$PWD/saved" "$EVIDENCE"',
])("cleanup preserves scratch and proof after substitution (%s)", (change) => {
  const result = exercise(`${change} || exit 2\n${cleanup}`);
  expect(result.status).toBe(1);
  expect(result.stdout).not.toMatch(/signal|delete/);
});

mac("cleanup refuses an occupied port even without lsof", async () => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  try {
    const address = server.address();

    if (!(address instanceof Object)) throw new Error("Missing port");

    const result = exercise(
      `lsof() { return 42; }
      printf '{"pid":2147483647,"started":"past","root":"%s","port":%s}\\n' "$RUN" "$BUSY" >> "$RUN/ports"
      ${cleanup}`,
      address.port,
    );

    expect(result.stderr).toContain("EADDRINUSE");
    expect(result.status).toBe(1);
    expect(result.stdout).not.toMatch(/signal|delete/);
  } finally {
    server.close();
  }
});

mac("cleanup refuses a live worker omitted by a successful process listing", () => {
  const result = exercise(`ps() { return 0; }
    printf '{"pid":%s,"started":"past","root":"%s","port":0}\\n' "$$" "$RUN" >> "$RUN/ports"
    ${cleanup}`);

  expect(result.stderr).toContain("Worker PID in use");
  expect(result.status).toBe(1);
  expect(result.stdout).not.toMatch(/signal|delete/);
});

mac("cleanup accepts an interrupted worker after exit and preserves evidence", () => {
  const result =
    exercise(`printf '{"pid":2147483647,"started":"past","root":"%s","port":0}\\n' "$RUN" >> "$RUN/ports"
    unfunction rm
    ${cleanup}
    [[ ! -e $RUN && -f $EVIDENCE/build.log ]]`);

  expect(result.status).toBe(0);
  expect(result.stdout).not.toContain("signal");
});
