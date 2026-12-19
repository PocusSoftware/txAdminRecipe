import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const root = "./resources/[pocus]/pocus_framework";
const addons =
  "carfootball crewfight crews doubles duel economy ffa friends gungame menu_clothing menu_gamemodes menu_settings menu_weaponshop music playernames prophunt quickactions sumo tron weaponshop zombies ui_modern"
    .split(" ")
    .sort();
const workspace = process.argv[2] && resolve(process.argv[2]);
const output = process.argv[3] && resolve(process.argv[3]);
const read = (file) => readFileSync(file, "utf8");
const command = (bin, args) => execFileSync(bin, args, { maxBuffer: 128 * 1024 * 1024 });

function check(mode, base) {
  const recipe = Bun.YAML.parse(read(join(import.meta.dir, mode + "-recipe.yaml")));
  assert.equal(recipe.$engine, 3);
  assert.equal(recipe.$onesync, "on");
  assert.equal(recipe.$minFxVersion, 27417);
  const full = mode === "full";
  const expected = new Map([["PocusSoftware/framework", root]]);
  if (full)
    for (const name of addons)
      expected.set("PocusSoftware/addon-" + name.replaceAll("_", "-"), root + "/addons/" + name);
  const seen = new Set();
  let moves = 0;
  let replacements = 0;
  let rendered = 0;
  const resource = join(base, root);
  const config = join(base, "server.cfg");
  const manifest = join(resource, "fxmanifest.lua");
  const vars = {
    serverName: "Pocus",
    recipeDescription: recipe.description,
    svLicense: "REPLACE_WITH_SERVER_LICENSE",
    serverEndpoints: 'endpoint_add_tcp "0.0.0.0:30120"\nendpoint_add_udp "0.0.0.0:30120"',
    maxClients: 48,
  };
  assert.equal(recipe.tasks[0].action, "download_github");
  assert.equal(recipe.tasks[0].src, "PocusSoftware/framework");
  for (const t of recipe.tasks) {
    switch (t.action) {
      case "download_github": {
        assert(expected.has(t.src) && !seen.has(t.src), "Unexpected or repeated source " + t.src);
        assert.equal(t.dest, expected.get(t.src));
        assert.equal(typeof t.ref, "string");
        assert.match(t.ref, /^[a-f0-9]{40}$/);
        assert.equal(t.subpath, undefined);
        seen.add(t.src);
        if (!workspace) break;
        const repo =
          t.dest === root
            ? workspace
            : join(workspace, "..", "pocus_addons", t.dest.split("/").at(-1));
        const git = (...args) => command("git", ["-C", repo, ...args]);
        assert.equal(
          git("remote", "get-url", "origin")
            .toString()
            .trim()
            .replace(/\.git$/, "")
            .split(/github.com[:/]/)
            .at(-1),
          t.src,
        );
        assert.doesNotMatch(git("ls-tree", "-r", t.ref).toString(), /^(120000|160000) /m);
        assert.equal(git("cat-file", "-t", t.ref).toString().trim(), "commit", t.src);
        const files = git("ls-tree", "-r", "--name-only", "-z", t.ref).toString().split("\0");
        for (const file of files) {
          assert(!/(^|\/)tests?_[^/]+$/.test(file) && file !== "tools/workspace.lua", t.src + " includes local file " + file);
        }
        const dest = join(base, t.dest);
        mkdirSync(dest, { recursive: true });
        execFileSync("tar", ["-xf", "-", "-C", dest], { input: git("archive", t.ref) });
        break;
      }
      case "ensure_dir":
        assert.equal(t.path, root + "/addons");
        mkdirSync(join(base, t.path), { recursive: true });
        break;
      case "remove_path":
        assert.equal(t.path, root + "/.github");
        rmSync(join(base, t.path), { force: true, recursive: true });
        break;
      case "move_path":
        moves++;
        assert(full);
        assert.equal(t.src, root + "/addons/carfootball/stream_enhanced");
        assert.equal(t.dest, root + "/stream_enhanced/carfootball");
        if (workspace) {
          mkdirSync(dirname(join(base, t.dest)), { recursive: true });
          renameSync(join(base, t.src), join(base, t.dest));
        }
        break;
      case "write_file":
        assert.equal(t.file, "./server.cfg");
        assert(!existsSync(config));
        writeFileSync(config, t.data);
        break;
      case "replace_string":
        if (t.mode === "all_vars") {
          rendered++;
          assert.equal(t.file, "./server.cfg");
          writeFileSync(
            config,
            read(config).replace(/{{(\w+)}}/g, (key, name) => vars[name] ?? key),
          );
        } else {
          assert(full);
          assert.equal(t.file, root + "/fxmanifest.lua");
          assert.equal(t.mode, "literal");
          assert.equal(typeof t.search, "string");
          assert.equal(typeof t.replace, "string");
          assert(t.search.length > 0);
          replacements++;
          const pattern = new RegExp(t.search, "g");
          if (workspace) {
            const text = read(manifest);
            assert.equal(text.match(pattern)?.length, 1, t.search);
            writeFileSync(manifest, text.replace(pattern, t.replace));
          }
        }
        break;
      default:
        throw Error("Unexpected action " + t.action);
    }
  }
  assert.equal(rendered, 1);
  assert.equal(moves, full ? 1 : 0);
  assert.equal(replacements, full ? 2 : 0);
  assert.equal(seen.size, expected.size);
  const cfg = read(config);
  assert.doesNotMatch(cfg, /{{|ui_native|pocus:ui "native"/);
  for (const line of [
    'sv_licenseKey "REPLACE_WITH_SERVER_LICENSE"',
    vars.serverEndpoints,
    "sv_maxclients 48",
    "ensure pocus_framework",
  ])
    assert(cfg.includes(line), line);
  assert.equal(/setr pocus:ui "modern"\s+ensure pocus_framework/.test(cfg), full);
  if (workspace) {
    const installed = readdirSync(join(resource, "addons"))
      .filter((x) => !x.startsWith("."))
      .sort();
    assert.deepEqual(installed, full ? addons : []);
    for (const name of installed) {
      const dir = join(resource, "addons", name);
      assert(read(join(dir, "addon.lua")).includes("name = '" + name + "'"), name);
      assert.equal(read(join(dir, "LICENSE")), read(join(resource, "LICENSE")), name);
    }
    const text = read(manifest);
    assert.equal(text.includes("ui_page 'addons/ui_modern/dist/index.html'"), full);
    assert.equal(text.includes("'addons/ui_modern/dist/*'"), full);
    assert.equal(text.includes("AUDIO_WAVEPACK"), full);
    assert.equal(text.includes("'addons/prophunt/audio/dlc_pocusph'"), full);
    assert.equal(text.includes("'addons/prophunt/audio/pocusph_sounds.dat'"), full);
    assert.equal(text.includes("AUDIO_SOUNDDATA"), full);
    if (full) {
      const dist = join(resource, "addons/ui_modern/dist");
      for (const file of ["index.html", "ui.js", "hud.js", "ui.css", "mono.woff2", "text.woff2"])
        assert(existsSync(join(dist, file)), file);
      assert(existsSync(join(resource, "stream_enhanced/carfootball/pocus_carfootball.ytyp")));
      assert(existsSync(join(resource, "addons/prophunt/audio/pocusph_sounds.dat54.rel")));
      assert(
        readdirSync(join(resource, "addons/prophunt/audio/dlc_pocusph")).some((f) =>
          f.endsWith(".awc"),
        ),
      );
    }
  }
  return recipe.tasks[0].ref;
}

function report(mode) {
  console.log(
    mode,
    mode === "full" ? addons.length + 1 : 1,
    "pinned repositories",
    workspace ? "installation verified" : "structure verified",
  );
}

const temp = mkdtempSync(join(tmpdir(), "pocus-recipes-"));
try {
  const refs = new Set();
  for (const mode of ["full", "minimal"]) {
    const base = join(temp, mode);
    mkdirSync(base);
    refs.add(check(mode, base));
  }
  assert.equal(refs.size, 1, "Full and Minimal must pin the same framework commit");
  if (output) {
    mkdirSync(output);
    for (const mode of ["full", "minimal"]) renameSync(join(temp, mode), join(output, mode));
  }
  for (const mode of ["full", "minimal"]) report(mode);
} finally {
  rmSync(temp, { recursive: true, force: true });
}
