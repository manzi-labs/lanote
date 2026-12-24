import test from "node:test";
import assert from "node:assert/strict";
import { defaults, destination, remap, parseSettings, suggest, compareEntries } from "../src/notes/files.ts";

test("explicit destinations override note defaults, including the vault root", () => {
  const current = { ...defaults, location: "current" };
  assert.equal(destination(current, "Work/One.md"), "Work");
  assert.equal(destination(current, "Work/One.md", ""), "");
  assert.equal(destination(current, ""), "");
  assert.equal(destination({ ...defaults, location: "specific", folder: "Ideas" }, ""), "Ideas");
  assert.equal(remap("Work/One.md", "Work", "New"), "New/One.md");
  assert.equal(remap("Working/One.md", "Work", "New"), "Working/One.md");
});
test("suggestions, preferences and folder-first sorting", () => {
  const entries = [
    { path: "Untitled.md", folder: false },
    { path: "Untitled 1.md", folder: false },
    { path: "Z", folder: true },
  ];
  assert.equal(suggest(entries, "", "Untitled", false), "Untitled 2");
  assert.equal(suggest(entries, "Other", "Untitled", false), "Untitled");
  assert.equal(entries.sort(compareEntries({ ...defaults, descending: true }))[0].path, "Z");
  assert.deepEqual(parseSettings({ auto: "no", delay: 0, sort: "invalid", location: null }), defaults);
});
test("inline creation, shared tabs, in-flight edits, rename and conflict recovery", async () => {
  const disk = new Map();
  const data = new Map();
  const calls = [];
  let blocked = false;
  const registry = { last: "v", vaults: [{ id: "v", path: "/notes" }], restore: true, reopen: true };
  let release;
  let started;
  const saving = new Promise((resolve) => {
    started = resolve;
  });
  globalThis.isTauri = true;
  globalThis.localStorage = {
    getItem() {
      return null;
    },
    setItem() {},
  };
  globalThis.window = {
    setTimeout,
    clearTimeout,
    __TAURI_INTERNALS__: {
      transformCallback: () => 0,
      async invoke(command, { request }) {
        if (command === "sync_devices") return { name: "Test", devices: [] };
        if (command !== "vault") return;
        const { op, action: a } = request;
        if (op === "state") {
          if (request.data === undefined) return data.get(request.key) ?? null;
          data.set(request.key, request.data);
          return;
        }
        if (op === "list") return registry;
        if (op === "renameVault") {
          assert.equal(request.id, "v");
          if (request.name === "Taken") throw Error("Name taken");
          return { ...registry, vaults: [{ id: "v", path: "/" + request.name }] };
        }
        assert.equal(op, "files");
        calls.push(a.kind);
        switch (a.kind) {
          case "tree":
            return Array.from(disk.keys(), (path) => ({ path, folder: false }));
          case "settings":
            return { auto: false };
          case "new":
            if (disk.has(a.path)) throw Error("duplicate");
            disk.set(a.path, "");
            return;
          case "import":
            if (disk.has(a.path)) throw Error("duplicate");
            disk.set(a.path, a.content);
            return;
          case "move": {
            const target = [a.directory, a.path.split("/").pop()].filter(Boolean).join("/");
            if (disk.has(target)) throw Error("duplicate");
            disk.set(target, disk.get(a.path));
            disk.delete(a.path);
            return;
          }
          case "read":
            return disk.get(a.path);
          case "rename":
            disk.set(a.name, disk.get(a.path));
            disk.delete(a.path);
            return;
          case "save":
            if (blocked) throw Error("read-only");
            if (a.previous !== disk.get(a.path)) throw Error("conflict");
            if (!release) {
              started();
              await new Promise((resolve) => {
                release = resolve;
              });
            }
            disk.set(a.path, a.content);
            return;
          default:
            throw Error(a.kind);
        }
      },
    },
  };
  const { start, actions: a, snapshot: s, flushNotes } = await import("../src/notes/useNotes.ts");
  start();
  await flushNotes();
  a.newNote();
  assert.equal(s().draft.name, "Untitled");
  assert.equal(disk.size, 0);
  a.patch({ draft: undefined });
  assert.equal(disk.size, 0);
  a.newNote();
  a.commit("One.md");
  await flushNotes();
  const id = s().activeId;
  assert.equal(disk.get("One.md"), "");
  a.newNote();
  a.commit("One");
  await flushNotes();
  assert.match(s().draft.error, /duplicate/);
  a.patch({ draft: undefined });
  a.open("One.md", true);
  await flushNotes();
  a.updateDoc(id, "first");
  a.save();
  await saving;
  a.updateDoc(id, "second");
  release();
  await flushNotes();
  assert.equal(disk.get("One.md"), "second");
  assert.ok(s().tabs.every((t) => t.saved === "second"));
  a.begin(false, undefined, "One.md");
  a.commit("Two");
  await flushNotes();
  assert.equal(s().tabs.length, 2);
  assert.ok(s().tabs.every((t) => t.path === "Two.md"));
  // Edits made here and in another program at the same time are merged.
  disk.set("Two.md", "second, external");
  a.updateDoc(id, "local second");
  await flushNotes();
  assert.equal(s().tabs[0].doc, "local second, external");
  assert.equal(disk.get("Two.md"), "local second, external");
  // A file that can't be written keeps its tab and edits until the user decides.
  blocked = true;
  a.updateDoc(id, "unsaved");
  a.close(id);
  await assert.rejects(flushNotes(), /read-only/);
  assert.equal(s().tabs.length, 2);
  assert.equal(s().tabs[0].doc, "unsaved");
  assert.match(s().tabs[0].failure, /read-only/);
  blocked = false;
  a.reload("Two.md");
  await flushNotes();
  assert.equal(s().tabs[0].doc, "local second, external");
  a.importNotes("Work", [
    new File(["\uFEFF# Test\r\n"], "Draft.md"),
    new File(["duplicate"], "Draft.md"),
    new File(["other"], "Attachment.png"),
    new File([new Uint8Array([255])], "Invalid.md"),
    new File(["extra"], "More.MD"),
  ]);
  await flushNotes();
  assert.match(s().error, /duplicate/);
  assert.match(s().error, /Attachment.png/);
  assert.match(s().error, /Invalid.md/);
  assert.equal(disk.get("Work/Draft.md"), "\uFEFF# Test\r\n");
  assert.equal(disk.get("Work/More.MD"), "extra");
  assert.ok(s().expanded.includes("Work"));
  const active = s().activeId;
  a.updateDoc(active, "before move");
  a.moveNote("Two.md", "Work");
  await flushNotes();
  assert.equal(s().activeId, active);
  assert.ok(s().tabs.every((t) => t.path === "Work/Two.md"));
  assert.equal(disk.get("Work/Two.md"), "before move");
  assert.ok(!disk.has("Two.md"));
  a.moveNote("Work/Two.md", "Work");
  await flushNotes();
  assert.equal(calls.filter((k) => k === "move").length, 1);
  a.moveNote("Work/Two.md", "");
  await flushNotes();
  assert.equal(disk.get("Two.md"), "before move");
  assert.equal(calls.filter((k) => k === "new").length, 2);
  a.patch({ dialog: "manage" });
  a.updateDoc(active, "pending");
  await assert.rejects(a.renameVault("v", "Taken"), /Name taken/);
  assert.equal(s().vault.path, "/notes");
  assert.equal(disk.get("Two.md"), "pending");
  await a.renameVault("v", "Renamed");
  assert.equal(s().vault.path, "/Renamed");
  assert.equal(s().registry.vaults[0].path, "/Renamed");
  assert.equal(s().activeId, active);
  assert.equal(s().dialog, "manage");
  assert.equal(s().error, undefined);
});
